// Headless smoke test for THE ROOK game logic.
// Stubs only the DOM bits the engine touches, then drives ~90 seconds of real
// simulated frames across menu -> play -> boss waves -> game over.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

mkdirSync('.tmp', { recursive: true });

// esbuild plugin: redirect the `three` bare specifier to a shim that patches
// WebGLRenderer only, leaving every other export (and subpath) untouched.
const threeShim = {
  name: 'three-shim',
  setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: 'three-shim', namespace: 'shim' }));
    b.onLoad({ filter: /.*/, namespace: 'shim' }, () => ({
      contents: `import * as T from '/home/user/Dakshj/node_modules/three/build/three.module.js';
        class StubRenderer { constructor(){ this.domElement = { style:{}, addEventListener(){}, removeEventListener(){}, getBoundingClientRect:()=>({left:0,top:0,width:1280,height:720}), width:1280, height:720, clientWidth:1280, clientHeight:720, remove(){} }; this.shadowMap={enabled:false,type:0}; this.capabilities={getMaxAnisotropy:()=>1}; this.outputColorSpace=''; this.toneMapping=0; this.toneMappingExposure=1; this.info={render:{},memory:{}}; } setSize(){} setPixelRatio(){} setClearColor(){} render(){} dispose(){} compile(){} getContext(){return {}} }
        export const WebGLRenderer = StubRenderer;
        export * from '/home/user/Dakshj/node_modules/three/build/three.module.js';`,
      resolveDir: '.',
    }));
  },
};
const res = await build({
  entryPoints: ['src/game/engine.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false,
  plugins: [threeShim],
  logLevel: 'silent',
});
const code = res.outputFiles[0].text;
writeFileSync('.tmp/engine.bundle.mjs', code);

// ---- minimal DOM / three stubs -------------------------------------------------
class FakeEl {
  constructor(tag = 'div') {
    this.tag = tag;
    this.style = { setProperty() {}, removeProperty() {} };
    this.children = [];
    this.classList = { add() {}, remove() {}, toggle() {} };
    this.width = 1280;
    this.height = 720;
    this.clientWidth = 1280;
    this.clientHeight = 720;
  }
  appendChild(c) { this.children.push(c); return c; }
  append(c) { this.children.push(c); return c; }
  set className(v) { this._cn = v; }
  get className() { return this._cn || ''; }
  querySelector() { return new FakeEl(); }
  querySelectorAll() { return []; }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); }
  remove() {}
  setAttribute() {}
  addEventListener() {}
  removeEventListener() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; }
  getContext() {
    // inert 2D context: every drawing call is a no-op
    const g = new Proxy(
      { canvas: this },
      {
        get: (t, k) => {
          if (k in t) return t[k];
          if (k === 'measureText') return () => ({ width: 10 });
          if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
          if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
          if (k === 'createImageData') return () => ({ data: new Uint8ClampedArray(4) });
          return () => {};
        },
        set: (t, k, v) => {
          t[k] = v;
          return true;
        },
      },
    );
    return g;
  }
  set innerHTML(v) { this._html = v; }
  get innerHTML() { return this._html || ''; }
}
globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  devicePixelRatio: 1,
  addEventListener() {},
  removeEventListener() {},
  location: { href: 'http://localhost/' },
};
globalThis.document = {
  createElement: (t) => new FakeEl(t),
  body: new FakeEl('body'),
  addEventListener() {},
  removeEventListener() {},
  hidden: false,
};
globalThis.performance = globalThis.performance || { now: () => Date.now() };
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
try { Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: undefined }, configurable: true }); } catch { /* node 22 has a getter */ }

const mod = await import('../.tmp/engine.bundle.mjs');
console.log('exports:', Object.keys(mod).join(', '));

// Fake mic + sfx
class FakeMic {
  ok = true;
  speechOk = true;
  level = 0;
  gatedLevel = 0;
  rookActive = false;
  loudNoRook = false;
  calibrating = 0;
  lastHeard = '';
  sensitivity = 1;
  queue = 0;
  micState = 'on';
  speechState = 'listening';
  lastRookWord = '';
  acousticOnly = false;
  detectMethod = '';
  acoustic = { cfg: { sensitivity: 1 }, push: () => null, last: null };
  brightness() { return 0.3; }
  acceptRook(m) { this.detectMethod = m; this.pendingRooks += 1; this.rookActive = true; }
  update() {
    this.level = this.queue > 0 ? 1 : 0;
    this.rookActive = this.queue > 0;
  }
  consumeRooks() { const n = this.queue; this.queue = 0; return n; }
  consumeDirs() { return []; }
  recalibrate() {}
  start() { return Promise.resolve(true); }
}
const fakeSfx = new Proxy({}, { get: () => () => {} });

let t = 0;
const step = (game, frames, onFrame) => {
  for (let i = 0; i < frames; i++) {
    t += 1000 / 60;
    if (onFrame) onFrame(i);
    game.tick(t);
  }
};

const hudFrames = [];
try {
  const game = new mod.Game({
    container: new FakeEl(),
    mic: new FakeMic(),
    sfx: fakeSfx,
    onHud: (h) => hudFrames.push(h),
  });
  console.log('constructed OK');
  step(game, 60);
  console.log('menu frames OK');
  game.start();
  console.log('started, status =', game.status);
  game.mic.queue = 1; // pretend the player yelled ROOK
  step(game, 900, (i) => { if (i % 90 === 0) game.mic.queue = 1; });
  console.log('15s of play OK: wave', game.wave, 'enemies', game.enemies.length, 'score', Math.floor(game.score));
  // fast-forward the whole run: teleport the wave counter to force a boss wave
  game.wave = 4;
  game.phase = 'between';
  game.phaseT = 0;
  step(game, 600, (i) => { if (i % 40 === 0) game.mic.queue = 1; });
  console.log('boss wave OK: wave', game.wave, 'boss?', game.enemies.some((e) => e.boss));
  // high wave content: variants / obstacles / wells / events
  game.wave = 9;
  game.phase = 'between';
  game.phaseT = 0;
  step(game, 2400, (i) => { if (i % 30 === 0) game.mic.queue = 1; });
  console.log('late game OK: wave', game.wave, 'obstacles', game.obstacles?.length, 'events seen', new Set(hudFrames.map((h) => h.event?.id).filter(Boolean)).size);
  console.log('game over?', game.status);

  // ---- strict ROOK gate: no word = no movement. SPACE must do nothing. ----
  game.start();
  const px0 = game.p.x, pz0 = game.p.z;
  // loud shouting but NO rook word: mic.level high, gate closed
  game.mic.queue = 0;
  for (let i = 0; i < 120; i++) {
    game.mic.level = 1; // simulate a full-volume scream with no ROOK
    game.mic.rookActive = false;
    game.tick((t += 1000 / 60));
  }
  const movedWithoutRook = Math.hypot(game.p.x - px0, game.p.z - pz0);
  console.log('screamed with NO ROOK word -> moved:', movedWithoutRook.toFixed(3), '(must be ~0)');

  // SPACE must not move the player any more
  const sx = game.p.x, sz = game.p.z;
  game.keys[' '] = true;
  for (let i = 0; i < 120; i++) game.tick((t += 1000 / 60));
  game.keys[' '] = false;
  const movedWithSpace = Math.hypot(game.p.x - sx, game.p.z - sz);
  console.log('held SPACE           -> moved:', movedWithSpace.toFixed(3), '(must be ~0)');

  // now actually say ROOK
  game.mic.queue = 1;
  for (let i = 0; i < 20; i++) {
    game.mic.level = 1;
    game.tick((t += 1000 / 60));
    if (i === 1) game.mic.queue = 1;
  }
  const movedWithRook = Math.hypot(game.p.x - px0, game.p.z - pz0);
  console.log('said ROOK            -> moved:', movedWithRook.toFixed(2), '(must be > 1)');

  if (movedWithoutRook > 0.5) { console.error('FAIL: moved without the ROOK word'); process.exitCode = 1; }
  if (movedWithSpace > 0.5) { console.error('FAIL: SPACE still moves the player'); process.exitCode = 1; }
  if (movedWithRook < 1) { console.error('FAIL: ROOK word did not move the player'); process.exitCode = 1; }

  // ---- force every variant + a void well + a meteor, then simulate ----
  game.wave = 12;
  game.phase = 'between';
  game.phaseT = 0;
  step(game, 90);
  for (const v of ['bomber', 'cannon', 'brute', 'drone', 'elite']) {
    game.spawnEnemy('pawn', game.p.x + 6, game.p.z + 6, { variant: v });
  }
  game.spawnObstacles(12);
  const well = game.obstacles.find((o) => o.def.kind === 'well');
  console.log('void well spawned:', !!well);
  game.spawnMeteor(game.p.x + 3, game.p.z);
  game.triggerEvent(mod.pickEvent ? 'x' : 'x');
  step(game, 300, (i) => { if (i % 30 === 0) game.mic.queue = 1; });
  console.log('variants + well + meteor OK: enemies', game.enemies.length, 'meteors', game.meteors.length);
  if (hudFrames.length) {
    const h = hudFrames[hudFrames.length - 1];
    console.log('HUD keys ok:', ['rookGate', 'loudNoRook', 'gatedLevel', 'event', 'eventT', 'starT', 'miniboss'].every((k) => k in h));
  }
} catch (e) {
  console.error('SMOKE FAILED:', e && e.stack ? e.stack.split('\n').slice(0, 14).join('\n') : e);
  process.exitCode = 1;
}
