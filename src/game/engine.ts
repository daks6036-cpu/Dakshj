import * as THREE from 'three';
import { MicInput, Sfx } from './audio';
import { createPiece, inked, toon, sharedGeo, burstTexture, emojiTexture, type PieceModel, type PieceType } from './models';
import { THEMES, ENEMIES, VARIANTS, UPGRADES, PICKUPS, planWave, planObstacles, pickEvent, MAP, type WavePlan, type PickupType, type SpawnEvent, type Theme, type ObstacleDef, type GameEvent } from './data';

export const N = MAP.N; // 40x40 tiles — huge arena!
export const T = MAP.T; // tile size
const HALF = (N * T) / 2;
const LIM = HALF - 1.2;
const BASE_MAX = 24;

type Status = 'menu' | 'playing' | 'over';

export interface HudState {
  status: Status;
  hp: number;
  maxHp: number;
  shield: number;
  score: number;
  best: number;
  wave: number;
  waveName: string;
  combo: number;
  mult: number;
  comboT: number;
  rage: number;
  level: number;
  speed: number;
  enemies: number;
  boss: { hp: number; max: number; name: string } | null;
  micOk: boolean;
  speechOk: boolean;
  calibrating: boolean;
  heard: string;
  rocket: number;
  freeze: number;
  upgrades: Record<string, number>;
  stats: { kills: number; bestCombo: number; time: number; falls: number; promoted: number };
  banner: { id: number; text: string; sub: string } | null;
  hint: string;
  slamReady: boolean;
  theme: string;
  phase: string;
  heading: string;
  // strict ROOK gate
  rookGate: boolean;
  loudNoRook: boolean;
  gatedLevel: number;
  // events & fun
  event: GameEvent | null;
  eventT: number;
  starT: number;
  miniboss: boolean;
}

interface Beam {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  dx: number;
  dz: number;
  len: number;
  width: number;
  warn: number;
  fire: number;
  t: number;
  dmg: number;
  both: boolean;
  hit: boolean;
  owner: Enemy | null;
  tick: number;
}

interface Enemy {
  id: number;
  type: PieceType;
  model: PieceModel;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  r: number;
  armor: number;
  dmg: number;
  st: string;
  t: number;
  age: number;
  spawn: number;
  frozen: number;
  boss: boolean;
  tier: number;
  tx: number;
  tz: number;
  sx: number;
  sz: number;
  dx: number;
  dz: number;
  aux: number;
  aux2: number;
  hitCd: number;
  flash: number;
  dead: boolean;
  fallT: number;
  beams: Beam[];
  marker: THREE.Group | null;
  speedMul: number;
  baseScale: number;
  promoteAt: number;
  name: string;
  variant?: 'bomber' | 'cannon' | 'brute' | 'drone' | 'elite';
  fuse: number; // bomber fuse timer
  shellT: number; // cannon shell timer
  flyY: number; // drone flight height
  lastAtk?: string; // boss attack memory so it never repeats back-to-back
}

interface Obstacle {
  def: ObstacleDef;
  group: THREE.Group;
  hp: number;
  dead: boolean;
  t: number;
}

interface Meteor {
  x: number;
  z: number;
  t: number;
  warn: number;
  marker: THREE.Group;
}

interface Dying {
  group: THREE.Group;
  mat: THREE.MeshToonMaterial;
  vx: number;
  vy: number;
  vz: number;
  sx: number;
  sy: number;
  sz: number;
  t: number;
  life: number;
  fall: boolean;
  s0: number;
}

interface Pickup {
  type: PickupType;
  group: THREE.Group;
  x: number;
  z: number;
  t: number;
}

interface Totem {
  id: string;
  group: THREE.Group;
  x: number;
  z: number;
  el: HTMLElement;
  t: number;
  gem: THREE.Object3D;
}

interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  dur: number;
  r0: number;
  r1: number;
}

interface Burst {
  sprite: THREE.Sprite;
  t: number;
  dur: number;
  size: number;
}

interface Bolt {
  mesh: THREE.Mesh;
  t: number;
}

interface Options {
  container: HTMLElement;
  mic: MicInput;
  sfx: Sfx;
  onHud: (h: HudState) => void;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pickOne = <U,>(arr: U[]) => arr[Math.floor(Math.random() * arr.length)];
const angDiff = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const POW_WORDS = ['POW!', 'BAM!', 'WHAM!', 'BONK!', 'KRAK!', 'ZOK!', 'SMASH!', 'BIFF!', 'KAPOW!', 'THWACK!'];
const COMBO_WORDS = ['NICE!', 'RAMPAGE!', 'UNSTOPPABLE!', 'MONSTER!', 'GODLIKE!', 'LEGENDARY!', 'ROOKTASTIC!'];

export class Game {
  // core
  private opts: Options;
  private mic: MicInput;
  private sfx: Sfx;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private overlay: HTMLDivElement;
  private speedEl: HTMLDivElement;
  private hurtEl: HTMLDivElement;
  private labelsEl: HTMLDivElement;
  private popsEl: HTMLDivElement;
  private raf = 0;
  private last = 0;
  private disposed = false;
  private paused = false;
  private ro: ResizeObserver;

  // lights/world
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private tiles: THREE.InstancedMesh;
  private tileState = new Uint8Array(N * N);
  private tileTimer = new Float32Array(N * N);
  private tileBase: THREE.Color[] = [];
  private activeTiles = new Set<number>();
  private slabMat: THREE.MeshBasicMaterial;
  private wallMat: THREE.MeshToonMaterial;
  private groundMat: THREE.MeshBasicMaterial;
  private decos: { mesh: THREE.Mesh; rot: THREE.Vector3; baseY: number; ph: number }[] = [];
  private theme: Theme = THEMES[0];
  private dummy = new THREE.Object3D();
  private tmpC = new THREE.Color();

  // player
  private pivot = new THREE.Group();
  private hero: PieceModel;
  private halo: THREE.Mesh;
  private haloMat: THREE.MeshBasicMaterial;
  private p = {
    x: 0,
    z: 6,
    vx: 0,
    vz: 0,
    hx: 0,
    hz: -1,
    yaw: 0,
    hp: 100,
    maxHp: 100,
    shield: 0,
    inv: 0,
    rocket: 0,
    rage: 0,
    level: 0,
    wordT: 0,
    wordPow: 0,
    loudHold: 0,
    r: 1.15,
    speed: 0,
    sp: 0,
    voidT: 0,
    safeX: 0,
    safeZ: 6,
    trailT: 0,
    quakeT: 0,
    usedWind: false,
    keyLevel: 0,
    totemCd: 0,
    dead: false,
  };
  private keys: Record<string, boolean> = {};
  private up: Record<string, number> = {};

  // game state
  private status: Status = 'menu';
  private score = 0;
  private best = 0;
  private wave = 0;
  private plan: WavePlan | null = null;
  private lastMod = '';
  private queue: SpawnEvent[] = [];
  private clock = 0;
  private phase = 'menu';
  private phaseT = 0;
  private combo = 0;
  private comboT = 0;
  private freeze = 0;
  private stats = { kills: 0, bestCombo: 0, time: 0, falls: 0, promoted: 0 };
  private banner: { id: number; text: string; sub: string } | null = null;
  private bannerId = 0;
  private hint = '';
  private hintT = 0;
  private shake = 0;
  private slowT = 0;
  private hurtFlash = 0;
  private collapseT = 0;
  private pickupT = 8;
  private nextId = 1;
  private menuT = 0;
  private hudT = 0;
  private fovCur = 52;
  private camLook = new THREE.Vector3();
  private speedMul = 1;
  private fogTarget = { near: 60, far: 150 };

  // entities
  private enemies: Enemy[] = [];
  private dying: Dying[] = [];
  private pickups: Pickup[] = [];
  private totems: Totem[] = [];
  private beams: Beam[] = [];
  private rings: Ring[] = [];
  private bursts: Burst[] = [];
  private bolts: Bolt[] = [];
  private trail: { x: number; z: number; t: number }[] = [];
  private popEls: HTMLElement[] = [];
  private obstacles: Obstacle[] = [];
  private meteors: Meteor[] = [];
  private event: GameEvent | null = null;
  private eventT = 0;
  private eventCd = 18;
  private starT = 0;
  private goldenT = 0;
  private frenzyT = 0;
  private slowmoT = 0;
  private meteorT = 0;
  // reusable vectors (no per-frame allocation in the render loop)
  private _dest: THREE.Vector3 = new THREE.Vector3();
  private _look: THREE.Vector3 = new THREE.Vector3();
  private _base: THREE.Vector3 = new THREE.Vector3();

  // particles
  private pMesh: THREE.InstancedMesh;
  private pN = 700;
  private pIdx = 0;
  private pPos = new Float32Array(700 * 3);
  private pVel = new Float32Array(700 * 3);
  private pLife = new Float32Array(700);
  private pMax = new Float32Array(700);
  private pSize = new Float32Array(700);
  private pGrav = new Float32Array(700);

  // shared
  private burstTex: THREE.Texture[];
  private pickupTex: Record<string, THREE.Texture> = {};
  private beamGeo = new THREE.BoxGeometry(1, 1, 1);

  constructor(opts: Options) {
    this.opts = opts;
    this.mic = opts.mic;
    this.sfx = opts.sfx;
    try {
      this.best = Number(localStorage.getItem('rook-best') || 0);
    } catch {
      this.best = 0;
    }
    const c = opts.container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // cap pixel ratio for perf on big map
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    c.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';

    this.overlay = document.createElement('div');
    this.overlay.className = 'game-overlay';
    this.speedEl = document.createElement('div');
    this.speedEl.className = 'fx-speed';
    this.hurtEl = document.createElement('div');
    this.hurtEl.className = 'fx-hurt';
    this.labelsEl = document.createElement('div');
    this.labelsEl.className = 'fx-layer';
    this.popsEl = document.createElement('div');
    this.popsEl.className = 'fx-layer';
    this.overlay.append(this.speedEl, this.hurtEl, this.labelsEl, this.popsEl);
    c.appendChild(this.overlay);

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.5, 600);
    this.camera.position.set(0, 24, 28);
    this.scene.fog = new THREE.Fog(0x7fd0ff, 80, 200);
    this.scene.background = new THREE.Color(0x7fd0ff);

    // lights
    this.hemi = new THREE.HemisphereLight(0xcfeaff, 0x8a6a4a, 1.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2cc, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -40;
    sc.right = 40;
    sc.top = 40;
    sc.bottom = -40;
    sc.near = 1;
    sc.far = 140;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);

    // board
    const tileGeo = new THREE.BoxGeometry(1, 1, 1);
    this.tiles = new THREE.InstancedMesh(tileGeo, toon(0xffffff), N * N);
    this.tiles.receiveShadow = true;
    this.tiles.frustumCulled = false;
    for (let i = 0; i < N * N; i++) {
      this.tiles.setColorAt(i, this.tmpC.set(0xffffff));
      this.tileBase.push(new THREE.Color());
      this.setTileMatrix(i, true);
    }
    this.scene.add(this.tiles);

    this.slabMat = new THREE.MeshBasicMaterial({ color: 0x201018 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(N * T + 1.2, 1, N * T + 1.2), this.slabMat);
    slab.position.y = -1.7;
    this.scene.add(slab);
    this.wallMat = toon(0x302040);
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    const wallDefs: [number, number, number, number][] = [
      [0, -HALF - 0.6, N * T + 2.4, 1.2],
      [0, HALF + 0.6, N * T + 2.4, 1.2],
      [-HALF - 0.6, 0, 1.2, N * T],
      [HALF + 0.6, 0, 1.2, N * T],
    ];
    for (const [x, z, w, d] of wallDefs) {
      const m = inked(wallGeo, this.wallMat, 2);
      m.scale.set(w, 2.4, d);
      m.position.set(x, -0.1, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    }
    // corner posts
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const post = inked(new THREE.CylinderGeometry(1, 1.15, 1, 24), this.wallMat, 1.5);
        post.scale.set(1.2, 4.2, 1.2);
        post.position.set(sx * (HALF + 0.6), 0.9, sz * (HALF + 0.6));
        post.castShadow = true;
        this.scene.add(post);
      }
    this.groundMat = new THREE.MeshBasicMaterial({ color: 0x8a6a4a });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(500, 48), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -9;
    this.scene.add(ground);

    // floating decor (fewer, bigger — perf friendly on huge map)
    const decoGeos = [new THREE.IcosahedronGeometry(1, 0), new THREE.OctahedronGeometry(1, 0), new THREE.DodecahedronGeometry(1, 0)];
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rnd(70, 160);
      const s = rnd(2.5, 8);
      const m = inked(pickOne(decoGeos), toon(0xffffff), 1.4);
      m.scale.setScalar(s);
      m.position.set(Math.cos(a) * r, rnd(-8, 30), Math.sin(a) * r);
      this.scene.add(m);
      this.decos.push({ mesh: m, rot: new THREE.Vector3(rnd(-0.4, 0.4), rnd(-0.4, 0.4), rnd(-0.4, 0.4)), baseY: m.position.y, ph: Math.random() * 6 });
    }

    // player
    this.hero = createPiece('rook', 0xffc61a, 0xff2d55, { hero: true, scale: 1.15 });
    this.pivot.add(this.hero.group);
    this.scene.add(this.pivot);
    this.haloMat = new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
    this.halo = new THREE.Mesh(sharedGeo.ring, this.haloMat);
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.06;
    this.scene.add(this.halo);

    // particles
    const pm = toon(0xffffff);
    this.pMesh = new THREE.InstancedMesh(sharedGeo.debris, pm, this.pN);
    this.pMesh.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.pN; i++) {
      this.pMesh.setMatrixAt(i, this.dummy.matrix);
      this.pMesh.setColorAt(i, this.tmpC.set(0xffffff));
    }
    this.scene.add(this.pMesh);

    this.burstTex = [burstTexture('#fff7a8', '#ffcf1f'), burstTexture('#ffffff', '#ff5d73'), burstTexture('#e7fbff', '#38bdf8')];
    for (const k of Object.keys(PICKUPS) as PickupType[]) this.pickupTex[k] = emojiTexture(PICKUPS[k].icon, PICKUPS[k].color);

    this.applyTheme(THEMES[0]);
    this.placePlayer();

    // events
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointer);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(c);
    this.resize();

    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
    this.emitHud(true);
  }

  // ----------------------------------------------------------------- public API
  get micRef() {
    return this.mic;
  }

  start() {
    this.reset();
    this.status = 'playing';
    // flush anything shouted at the menu so the first frame is not a surprise dash
    this.mic.consumeRooks();
    this.mic.consumeDirs();
    this.hint = 'Yell "ROOK!" to charge — louder = faster. Aim with WASD / arrows / tap. Other shouts do nothing.';
    this.hintT = 14;
    this.beginWave(1);
    this.emitHud(true);
  }

  setPaused(p: boolean) {
    this.paused = p;
    this.emitHud(true);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointer);
    this.ro.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.overlay.remove();
  }

  // ----------------------------------------------------------------- input
  private onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.keys[k] = true;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (k === 'w' || k === 'arrowup') this.setHeading(0, -1);
    else if (k === 's' || k === 'arrowdown') this.setHeading(0, 1);
    else if (k === 'a' || k === 'arrowleft') this.setHeading(-1, 0);
    else if (k === 'd' || k === 'arrowright') this.setHeading(1, 0);
    else if (k === 'e' || k === 'enter') this.trySlam();
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.key.toLowerCase()] = false;
  };
  private onPointer = (e: PointerEvent) => {
    if (this.status !== 'playing' || this.paused) return;
    const v = this._proj.set(this.p.x, 0, this.p.z).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const px = (v.x * 0.5 + 0.5) * rect.width + rect.left;
    const py = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
    const dx = e.clientX - px;
    const dy = e.clientY - py;
    if (Math.abs(dx) > Math.abs(dy)) this.setHeading(Math.sign(dx), 0);
    else this.setHeading(0, Math.sign(dy));
  };
  private setHeading(x: number, z: number) {
    if (this.p.hx !== x || this.p.hz !== z) {
      this.p.hx = x;
      this.p.hz = z;
      this.sfx.whoosh();
    }
  }

  private resize() {
    const c = this.opts.container;
    const w = c.clientWidth || 800;
    const h = c.clientHeight || 600;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ----------------------------------------------------------------- tiles / theme
  private tileXZ(i: number): [number, number] {
    return [-HALF + ((i % N) + 0.5) * T, -HALF + (Math.floor(i / N) + 0.5) * T];
  }
  private tileAt(x: number, z: number) {
    const ix = clamp(Math.floor((x + HALF) / T), 0, N - 1);
    const iz = clamp(Math.floor((z + HALF) / T), 0, N - 1);
    return iz * N + ix;
  }
  private setTileMatrix(i: number, show: boolean, lift = 0) {
    const [x, z] = this.tileXZ(i);
    this.dummy.position.set(x, -0.6 + lift, z);
    this.dummy.rotation.set(0, 0, 0);
    const s = show ? T * 0.99 : 0.0001;
    this.dummy.scale.set(s, show ? 1.2 : 0.0001, s);
    this.dummy.updateMatrix();
    this.tiles.setMatrixAt(i, this.dummy.matrix);
    this.tiles.instanceMatrix.needsUpdate = true;
  }
  private paintTile(i: number, c: THREE.Color) {
    this.tiles.setColorAt(i, c);
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
  }

  private applyTheme(t: Theme) {
    this.theme = t;
    const ca = new THREE.Color(t.a);
    const cb = new THREE.Color(t.b);
    for (let i = 0; i < N * N; i++) {
      const ix = i % N;
      const iz = Math.floor(i / N);
      const base = (ix + iz) % 2 === 0 ? ca : cb;
      this.tileBase[i].copy(base).offsetHSL(0, 0, rnd(-0.025, 0.025));
      if (this.tileState[i] === 0) this.tiles.setColorAt(i, this.tileBase[i]);
    }
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
    (this.scene.background as THREE.Color).setHex(t.bg);
    (this.scene.fog as THREE.Fog).color.setHex(t.bg);
    this.fogTarget = { near: t.fogNear, far: t.fogFar };
    this.hemi.color.setHex(t.sky);
    this.hemi.groundColor.setHex(t.ground);
    this.sun.color.setHex(t.sun);
    this.slabMat.color.setHex(t.slab);
    this.wallMat.color.setHex(new THREE.Color(t.b).lerp(new THREE.Color(t.slab), 0.45).getHex());
    this.groundMat.color.setHex(t.ground);
    this.decos.forEach((d, i) => (d.mesh.material as THREE.MeshToonMaterial).color.setHex(t.deco[i % t.deco.length]));
  }

  private collapseTiles() {
    // choose a patch, preferring near the player
    const near = Math.random() < 0.55;
    const cx = near ? clamp(this.p.x + rnd(-14, 14), -LIM + 3, LIM - 3) : rnd(-LIM + 3, LIM - 3);
    const cz = near ? clamp(this.p.z + rnd(-14, 14), -LIM + 3, LIM - 3) : rnd(-LIM + 3, LIM - 3);
    const rad = pickOne([1, 1, 2, 2, 3]);
    const ci = this.tileAt(cx, cz);
    const cix = ci % N;
    const ciz = Math.floor(ci / N);
    for (let dz = -rad; dz <= rad; dz++)
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dz * dz > rad * rad + 0.5) continue;
        const x = cix + dx;
        const z = ciz + dz;
        if (x < 0 || z < 0 || x >= N || z >= N) continue;
        const i = z * N + x;
        if (this.tileState[i] !== 0) continue;
        this.tileState[i] = 1;
        this.tileTimer[i] = 1.7;
        this.activeTiles.add(i);
      }
    this.sfx.warn();
  }

  private updateTiles(dt: number) {
    if (this.activeTiles.size === 0) return;
    const blink = Math.floor(performance.now() / 110) % 2 === 0;
    for (const i of this.activeTiles) {
      this.tileTimer[i] -= dt;
      const s = this.tileState[i];
      if (s === 1) {
        this.paintTile(i, blink ? this.tmpC.set(0xff2d2d) : this.tmpC.set(0xffffff));
        const [x, z] = this.tileXZ(i);
        this.setTileMatrix(i, true, Math.sin(performance.now() / 40 + i) * 0.04);
        if (this.tileTimer[i] <= 0) {
          this.tileState[i] = 2;
          this.tileTimer[i] = 7;
          this.setTileMatrix(i, false);
          for (let k = 0; k < 5; k++) this.emit(x + rnd(-1, 1), 0, z + rnd(-1, 1), rnd(-2, 2), rnd(-3, -8), rnd(-2, 2), this.tileBase[i].getHex(), rnd(0.3, 0.7), 1.2, -26);
        }
      } else if (s === 2) {
        if (this.tileTimer[i] <= 0) {
          this.tileState[i] = 0;
          this.setTileMatrix(i, true);
          this.paintTile(i, this.tileBase[i]);
          this.activeTiles.delete(i);
        }
      }
    }
  }

  private clearHoles() {
    for (const i of this.activeTiles) {
      this.tileState[i] = 0;
      this.setTileMatrix(i, true);
      this.paintTile(i, this.tileBase[i]);
    }
    this.activeTiles.clear();
  }

  // ----------------------------------------------------------------- reset / waves
  private reset() {
    for (const e of [...this.enemies]) this.removeEnemy(e);
    this.enemies = [];
    for (const d of this.dying) this.scene.remove(d.group);
    this.dying = [];
    for (const p of this.pickups) this.scene.remove(p.group);
    this.pickups = [];
    this.clearTotems();
    this.clearObstacles();
    this.clearMeteors();
    this.event = null;
    this.eventT = 0;
    this.eventCd = 16;
    this.starT = 0;
    this.goldenT = 0;
    this.frenzyT = 0;
    this.slowmoT = 0;
    this.meteorT = 0;
    for (const b of [...this.beams]) this.removeBeam(b);
    for (const r of this.rings) this.scene.remove(r.mesh);
    this.rings = [];
    for (const b of this.bursts) this.scene.remove(b.sprite);
    this.bursts = [];
    for (const b of this.bolts) this.scene.remove(b.mesh);
    this.bolts = [];
    this.trail = [];
    this.popEls.forEach((e) => e.remove());
    this.popEls = [];
    this.clearHoles();
    this.up = {};
    const p = this.p;
    Object.assign(p, { x: 0, z: 6, vx: 0, vz: 0, hx: 0, hz: -1, hp: 100, maxHp: 100, shield: 0, inv: 1.5, rocket: 0, rage: 0, level: 0, wordT: 0, loudHold: 0, r: 1.15, usedWind: false, dead: false, voidT: 0, safeX: 0, safeZ: 6 });
    this.mic.sensitivity = this.mic.sensitivity || 1;
    this.score = 0;
    this.wave = 0;
    this.combo = 0;
    this.comboT = 0;
    this.freeze = 0;
    this.lastMod = '';
    this.stats = { kills: 0, bestCombo: 0, time: 0, falls: 0, promoted: 0 };
    this.pivot.visible = true;
    this.halo.visible = true;
    this.speedMul = 1;
    this.placePlayer();
    this.applyTheme(THEMES[0]);
  }

  private beginWave(n: number) {
    this.wave = n;
    const plan = planWave(n, this.lastMod);
    this.plan = plan;
    this.lastMod = plan.mod;
    this.queue = [...plan.spawns].sort((a, b) => a.t - b.t);
    this.clock = 0;
    this.speedMul = plan.speedMul;
    this.phase = 'intro';
    this.phaseT = 2.6;
    this.collapseT = plan.collapse ? 3 : 999;
    this.pickupT = 5;
    this.applyTheme(THEMES[(n - 1) % THEMES.length]);
    if (plan.fog) this.fogTarget = { near: 10, far: 55 };
    // fresh obstacles every wave — big map stays interesting
    this.clearObstacles();
    this.spawnObstacles(n);
    this.setBanner(`WAVE ${n}`, `${plan.name} — ${plan.sub}`);
    if (n > 1) this.sfx.fanfare();
    const newcomer = (Object.keys(ENEMIES) as PieceType[]).find((k) => ENEMIES[k].from === n && k !== 'king');
    if (newcomer) {
      this.hint = `NEW: ${ENEMIES[newcomer].name.toUpperCase()} — ${ENEMIES[newcomer].desc}`;
      this.hintT = 9;
    } else if (plan.miniboss) {
      this.hint = 'MINI-BOSS incoming: a GOLDEN QUEEN — 3x points!';
      this.hintT = 7;
    } else if (plan.collapse) {
      this.hint = 'Tiles flashing red will collapse! Lure enemies onto them.';
      this.hintT = 7;
    } else if (n >= 5) {
      this.hint = 'Smash CRATES for pickups, BARRELS explode, CRYSTALS heal, PADS launch you!';
      this.hintT = 8;
    }
  }

  private setBanner(text: string, sub: string) {
    this.banner = { id: ++this.bannerId, text, sub };
  }

  private clearWave() {
    this.phase = 'pick';
    const bonus = 500 * this.wave;
    this.score += bonus;
    this.p.hp = Math.min(this.p.maxHp, this.p.hp + this.p.maxHp * 0.15);
    this.setBanner('WAVE CLEARED!', `+${bonus} — ram a TOTEM to take a power-up!`);
    this.sfx.fanfare();
    this.clearHoles();
    this.spawnTotems();
    this.hint = 'Pick ONE power-up: ram into a glowing totem at speed!';
    this.hintT = 20;
    this.combo = 0;
  }

  // ----------------------------------------------------------------- totems
  private clearTotems() {
    for (const t of this.totems) {
      this.scene.remove(t.group);
      t.el.remove();
    }
    this.totems = [];
  }

  private spawnTotems() {
    const pool = UPGRADES.filter((u) => (u.id === 'wind' ? !this.p.usedWind && !(this.up.wind > 0) : (this.up[u.id] || 0) < 4));
    const choices: typeof UPGRADES = [];
    const copy = [...pool];
    while (choices.length < 3 && copy.length) choices.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
    const spots: [number, number][] = [
      [-18, -6],
      [0, -16],
      [18, -6],
    ];
    choices.forEach((u, i) => {
      const [x, z] = spots[i];
      const g = new THREE.Group();
      const col = new THREE.Color(u.color);
      const pillar = inked(new THREE.CylinderGeometry(1.1, 1.5, 2.4, 40), toon(col), 1.2);
      pillar.position.y = 1.2;
      pillar.castShadow = true;
      g.add(pillar);
      const cap = inked(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 40), toon(0x2a2038), 1.2);
      cap.position.y = 2.5;
      g.add(cap);
      const gem = inked(new THREE.IcosahedronGeometry(0.85, 1), toon(col, { emissive: col, emissiveIntensity: 0.5 }), 1.2);
      gem.position.y = 4.1;
      g.add(gem);
      g.position.set(x, 0, z);
      g.scale.setScalar(0.01);
      this.scene.add(g);
      const el = document.createElement('div');
      el.className = 'totem-label';
      el.style.setProperty('--c', u.color);
      const lvl = this.up[u.id] || 0;
      el.innerHTML = `<div class="ti">${u.icon}</div><div class="tn">${u.name}${lvl ? ` <span>LV${lvl + 1}</span>` : ''}</div><div class="td">${u.desc}</div>`;
      this.labelsEl.appendChild(el);
      this.totems.push({ id: u.id, group: g, x, z, el, t: -i * 0.15, gem });
    });
  }

  private applyUpgrade(id: string) {
    this.up[id] = (this.up[id] || 0) + 1;
    const p = this.p;
    if (id === 'armor') {
      p.maxHp += 30;
      p.hp = Math.min(p.maxHp, p.hp + 30);
    }
    if (id === 'titan') p.r = 1.15 + 0.22 * this.up[id];
    if (id === 'wind') p.usedWind = false;
  }

  private takeTotem(t: Totem) {
    const def = UPGRADES.find((u) => u.id === t.id)!;
    this.applyUpgrade(t.id);
    this.sfx.pickup();
    this.sfx.fanfare();
    this.worldPopup(`${def.icon} ${def.name}!`, t.x, 5, t.z, { color: def.color, size: 54 });
    // one-line teaching tip for whatever the player just took
    const tips: Record<string, string> = {
      magnet: 'Magnet pulls pickups from across the arena.',
      thorns: 'Bouncing off you now hurts them back.',
      dash: 'Every “ROOK!” gives a bigger launch burst.',
      greed: 'Every knockout pays 40% more score.',
      quake: 'Fast rams now send out shockwaves.',
      titan: 'Bigger body, more smash reach.',
    };
    if (tips[t.id]) {
      this.hint = tips[t.id];
      this.hintT = 6;
    }
    for (const o of this.totems) {
      this.burstAt(o.x, 2.5, o.z, 4, 0xffffff);
      this.fxRing(o.x, o.z, 5, 0xffffff, 0.5);
    }
    this.shakeCam(0.7);
    this.clearTotems();
    this.phase = 'between';
    this.phaseT = 1.6;
    this.hint = '';
    this.hintT = 0;
  }

  // ----------------------------------------------------------------- obstacles (big map fun, instanced = no lag)
  private clearObstacles() {
    for (const o of this.obstacles) {
      this.scene.remove(o.group);
      o.group.traverse((c) => {
        if ((c as THREE.Mesh).geometry && (c as THREE.Mesh).geometry !== sharedGeo.ring) {
          // shared geo kept; per-obstacle geo disposed
          try { (c as THREE.Mesh).geometry.dispose(); } catch { /* ignore */ }
        }
        const m = (c as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (m && !Array.isArray(m)) try { m.dispose(); } catch { /* ignore */ }
      });
    }
    this.obstacles = [];
  }

  private spawnObstacles(wave: number) {
    const defs = planObstacles(wave);
    for (const def of defs) {
      const g = new THREE.Group();
      if (def.kind === 'pillar') {
        const m = inked(new THREE.CylinderGeometry(1.4, 1.7, 4.2, 18), toon(0x8a7a9a), 1.2);
        m.position.y = 2.1;
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
        const cap = inked(new THREE.CylinderGeometry(1.8, 1.8, 0.4, 18), toon(0x5a4a7a), 1.2);
        cap.position.y = 4.3;
        g.add(cap);
      } else if (def.kind === 'crate') {
        const m = inked(new THREE.BoxGeometry(2.2, 2.2, 2.2), toon(0xc98a3a), 1.2);
        m.position.y = 1.1;
        m.castShadow = true;
        g.add(m);
        const cross = inked(new THREE.BoxGeometry(2.3, 0.3, 0.3), toon(0x8a5a1a), 1);
        cross.position.y = 1.1;
        g.add(cross);
      } else if (def.kind === 'barrel') {
        const m = inked(new THREE.CylinderGeometry(1.0, 1.0, 1.8, 16), toon(0xff3b1f), 1.2);
        m.position.y = 0.9;
        m.castShadow = true;
        g.add(m);
        const band = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.08, 8, 24), toon(0xffe14d));
        band.rotation.x = Math.PI / 2;
        band.position.y = 0.9;
        g.add(band);
      } else if (def.kind === 'pad') {
        const m = new THREE.Mesh(sharedGeo.ring, new THREE.MeshBasicMaterial({ color: 0x00f5d4, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.1;
        m.scale.setScalar(1.8);
        g.add(m);
        const disc = new THREE.Mesh(sharedGeo.disc, new THREE.MeshBasicMaterial({ color: 0x00f5d4, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = 0.09;
        disc.scale.setScalar(1.8);
        g.add(disc);
      } else if (def.kind === 'crystal') {
        const col = new THREE.Color(0x6ee7b7);
        const m = inked(new THREE.OctahedronGeometry(1.1, 0), toon(col, { emissive: col, emissiveIntensity: 0.6 }), 1.2);
        m.position.y = 1.6;
        m.castShadow = true;
        g.add(m);
      } else if (def.kind === 'well') {
        // VOID WELL: black disc + swirling purple ring. 2 meshes only = cheap.
        const disc = new THREE.Mesh(sharedGeo.disc, new THREE.MeshBasicMaterial({ color: 0x08030f, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false }));
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = 0.08;
        disc.scale.setScalar(def.r);
        g.add(disc);
        const swirl = new THREE.Mesh(sharedGeo.ring, new THREE.MeshBasicMaterial({ color: 0xb26bff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
        swirl.rotation.x = -Math.PI / 2;
        swirl.position.y = 0.1;
        swirl.scale.setScalar(def.r * 0.82);
        g.add(swirl);
        const core = new THREE.Mesh(sharedGeo.disc, new THREE.MeshBasicMaterial({ color: 0xe9d5ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
        core.rotation.x = -Math.PI / 2;
        core.position.y = 0.12;
        core.scale.setScalar(def.r * 0.35);
        g.add(core);
      }
      g.position.set(def.x, 0, def.z);
      this.scene.add(g);
      this.obstacles.push({ def, group: g, hp: def.hp, dead: false, t: Math.random() * 6 });
    }
  }

  private explodeBarrel(o: Obstacle) {
    if (o.dead) return;
    o.dead = true;
    this.sfx.boom();
    this.shakeCam(1.2);
    this.fxRing(o.def.x, o.def.z, 10, 0xff9f1c, 0.6);
    this.burstAt(o.def.x, 2, o.def.z, 10, 0, 0);
    for (let i = 0; i < 20; i++) this.emit(o.def.x, 1.5, o.def.z, rnd(-10, 10), rnd(3, 12), rnd(-10, 10), pickOne([0xff3b1f, 0xffa41f, 0xffe14d]), rnd(0.3, 0.7), 1.1);
    for (const e of [...this.enemies]) {
      if (Math.hypot(e.x - o.def.x, e.z - o.def.z) < 10) {
        if (e.boss) this.damageBoss(e, 25, o.def.x, o.def.z);
        else this.kill(e, 'bomb');
      }
    }
    const d = Math.hypot(this.p.x - o.def.x, this.p.z - o.def.z);
    if (d < 10) this.hurtPlayer(12, o.def.x, o.def.z, 1.5);
    this.scene.remove(o.group);
  }

  private smashObstacle(o: Obstacle) {
    if (o.dead) return;
    o.dead = true;
    this.sfx.bonk(1.2);
    this.shakeCam(0.5);
    this.burstAt(o.def.x, 1.5, o.def.z, 5);
    for (let i = 0; i < 12; i++) this.emit(o.def.x, 1, o.def.z, rnd(-7, 7), rnd(2, 8), rnd(-7, 7), 0xc98a3a, rnd(0.25, 0.55), 0.9);
    if (o.def.kind === 'crate') {
      // 60% drop a pickup
      if (Math.random() < 0.6) {
        const types = Object.keys(PICKUPS) as PickupType[];
        this.pickups.push(this.makePickup(pickOne(types), o.def.x, o.def.z));
      }
      this.score += 50;
    } else if (o.def.kind === 'crystal') {
      this.p.hp = Math.min(this.p.maxHp, this.p.hp + 20);
      this.worldPopup('+20 HP', o.def.x, 4, o.def.z, { color: '#6ee7b7', size: 36 });
      this.score += 150;
    } else if (o.def.kind === 'barrel') {
      this.explodeBarrel(o);
      return;
    }
    this.scene.remove(o.group);
  }

  private updateObstacles(dt: number) {
    const p = this.p;
    for (const o of this.obstacles) {
      if (o.dead) continue;
      o.t += dt;
      const d = Math.hypot(o.def.x - p.x, o.def.z - p.z);
      if (o.def.kind === 'pad') {
        o.group.children[0].scale.setScalar(1.8 + Math.sin(o.t * 5) * 0.15);
        if (d < o.def.r + p.r * 0.5 && p.speed > 4) {
          // launch!
          const l = d || 1;
          p.vx = ((p.x - o.def.x) / l) * 34;
          p.vz = ((p.z - o.def.z) / l) * 34;
          this.sfx.whoosh();
          this.worldPopup('BOING!', p.x, 4, p.z, { color: '#00f5d4', size: 40 });
          this.fxRing(o.def.x, o.def.z, 5, 0x00f5d4, 0.4);
        }
        continue;
      }
      if (o.def.kind === 'pillar') {
        // solid collision
        if (d < o.def.r + p.r && d > 0.01) {
          const push = o.def.r + p.r - d;
          p.x += ((p.x - o.def.x) / d) * push;
          p.z += ((p.z - o.def.z) / d) * push;
          if (p.speed > 12) {
            this.sfx.bonk(1.5);
            this.shakeCam(0.4);
            p.vx *= 0.5;
            p.vz *= 0.5;
          }
        }
        // enemies also blocked (simple push)
        for (const e of this.enemies) {
          if (e.boss || e.y > 1) continue;
          const ed = Math.hypot(e.x - o.def.x, e.z - o.def.z);
          if (ed < o.def.r + e.r && ed > 0.01) {
            e.x += ((e.x - o.def.x) / ed) * (o.def.r + e.r - ed) * 0.5;
            e.z += ((e.z - o.def.z) / ed) * (o.def.r + e.r - ed) * 0.5;
          }
        }
        continue;
      }
      if (o.def.kind === 'well') {
        // swirl animation
        o.group.children[1].rotation.z += dt * 2.4;
        o.group.children[2].scale.setScalar(o.def.r * (0.3 + Math.sin(o.t * 2) * 0.06));
        const pullR = o.def.r * 2.6;
        // pull the player toward the void — fight it by screaming ROOK outward
        if (d < pullR && d > 0.01) {
          const f = (1 - d / pullR) * 26 * dt;
          p.x += ((o.def.x - p.x) / d) * f;
          p.z += ((o.def.z - p.z) / d) * f;
        }
        // pull enemies too — you can fish them in!
        for (const e of this.enemies) {
          if (e.boss || e.y > 1 || e.frozen > 0) continue;
          const ed = Math.hypot(e.x - o.def.x, e.z - o.def.z);
          if (ed < pullR && ed > 0.01) {
            const ef = (1 - ed / pullR) * 18 * dt;
            e.x += ((o.def.x - e.x) / ed) * ef;
            e.z += ((o.def.z - e.z) / ed) * ef;
            // overloaded at the core: pieces get shredded
            if (ed < 1.6) this.kill(e, 'fall');
          }
        }
        if (d < o.def.r * 0.55 && p.inv <= 0 && !p.dead) {
          // swallowed by the void: heavy damage + spit you back out
          this.hurtPlayer(30, o.def.x, o.def.z, 1.6);
          const l = d || 1;
          p.vx = ((p.x - o.def.x) / l) * 30;
          p.vz = ((p.z - o.def.z) / l) * 30;
          this.popup('THE VOID SPITS YOU OUT!', p.x, 4.5, p.z, { color: '#c4b5fd', size: 34 });
        }
        continue;
      }
      // destructibles: smash at speed
      if (d < o.def.r + p.r && p.sp > 0.25) {
        this.smashObstacle(o);
      }
    }
    // cleanup dead
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      if (this.obstacles[i].dead) this.obstacles.splice(i, 1);
    }
    // crystal spin
    for (const o of this.obstacles) {
      if (o.def.kind === 'crystal') o.group.children[0].rotation.y += dt * 2;
    }
  }

  // ----------------------------------------------------------------- meteors & events
  private clearMeteors() {
    for (const m of this.meteors) {
      this.scene.remove(m.marker);
      m.marker.children.forEach((c) => ((c as THREE.Mesh).material as THREE.Material).dispose());
    }
    this.meteors = [];
  }

  private spawnMeteor(x: number, z: number) {
    const g = new THREE.Group();
    const m1 = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
    const m2 = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const d = new THREE.Mesh(sharedGeo.disc, m1);
    const rg = new THREE.Mesh(sharedGeo.ring, m2);
    d.rotation.x = rg.rotation.x = -Math.PI / 2;
    g.add(d, rg);
    g.position.set(x, 0.12, z);
    g.scale.setScalar(4);
    this.scene.add(g);
    this.meteors.push({ x, z, t: 0, warn: 1.4, marker: g });
    this.sfx.warn();
  }

  private updateMeteors(dt: number) {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t += dt;
      m.marker.scale.setScalar(4 * (0.7 + 0.3 * Math.sin(m.t * 20)));
      if (m.t >= m.warn) {
        // IMPACT
        this.sfx.boom();
        this.shakeCam(0.8);
        this.fxRing(m.x, m.z, 6, 0xff9f1c, 0.5);
        this.burstAt(m.x, 1.5, m.z, 7, 0, 0);
        for (let j = 0; j < 14; j++) this.emit(m.x, 1, m.z, rnd(-8, 8), rnd(3, 10), rnd(-8, 8), pickOne([0xff3b1f, 0xffa41f, 0xffe14d]), rnd(0.3, 0.6), 1);
        const pd = Math.hypot(this.p.x - m.x, this.p.z - m.z);
        if (pd < 4.5) this.hurtPlayer(18, m.x, m.z, 1.2);
        for (const e of [...this.enemies]) {
          if (Math.hypot(e.x - m.x, e.z - m.z) < 4.5 && !e.boss) this.kill(e, 'bomb');
        }
        this.scene.remove(m.marker);
        m.marker.children.forEach((c) => ((c as THREE.Mesh).material as THREE.Material).dispose());
        this.meteors.splice(i, 1);
      }
    }
  }

  private triggerEvent(ev: GameEvent) {
    this.event = ev;
    this.eventT = ev.dur;
    this.setBanner(`${ev.icon} ${ev.name}`, ev.sub);
    this.sfx.fanfare();
    if (ev.id === 'meteor') {
      this.meteorT = ev.dur;
    } else if (ev.id === 'golden') {
      this.goldenT = ev.dur;
    } else if (ev.id === 'frenzy') {
      this.frenzyT = ev.dur;
    } else if (ev.id === 'slowmo') {
      this.slowmoT = ev.dur;
    } else if (ev.id === 'quake') {
      this.shakeCam(2);
      for (const e of this.enemies) e.frozen = Math.max(e.frozen, 2);
      this.sfx.boom();
    } else if (ev.id === 'pickup') {
      for (let i = 0; i < 5; i++) {
        const types = Object.keys(PICKUPS) as PickupType[];
        const x = rnd(-LIM + 4, LIM - 4);
        const z = rnd(-LIM + 4, LIM - 4);
        this.pickups.push(this.makePickup(pickOne(types), x, z));
      }
    } else if (ev.id === 'magnet') {
      for (const pk of this.pickups) {
        pk.x = lerp(pk.x, this.p.x, 0.7);
        pk.z = lerp(pk.z, this.p.z, 0.7);
        pk.group.position.set(pk.x, 0, pk.z);
      }
    }
  }

  private updateEvents(dt: number) {
    if (this.eventT > 0) {
      this.eventT -= dt;
      if (this.eventT <= 0) this.event = null;
    }
    if (this.goldenT > 0) this.goldenT -= dt;
    if (this.frenzyT > 0) this.frenzyT -= dt;
    if (this.slowmoT > 0) this.slowmoT -= dt;
    if (this.starT > 0) this.starT -= dt;
    if (this.meteorT > 0) {
      this.meteorT -= dt;
      this.meteorT = Math.max(0, this.meteorT);
      // spawn meteors periodically
      if (Math.random() < dt * 1.2) {
        // aim near player but not exactly on them
        const x = clamp(this.p.x + rnd(-14, 14), -LIM, LIM);
        const z = clamp(this.p.z + rnd(-14, 14), -LIM, LIM);
        this.spawnMeteor(x, z);
      }
    }
    // random event timer (only during fight)
    if (this.phase === 'fight' && this.status === 'playing') {
      this.eventCd -= dt;
      if (this.eventCd <= 0) {
        this.eventCd = rnd(16, 24);
        this.triggerEvent(pickEvent());
      }
    }
  }

  // ----------------------------------------------------------------- spawning
  private spawnPos(): [number, number] {
    for (let k = 10; k > 0; k--) {
      const edge = Math.floor(Math.random() * 4);
      const a = rnd(-LIM + 1, LIM - 1);
      const e = LIM - 0.5;
      const x = edge === 0 ? -e : edge === 1 ? e : a;
      const z = edge === 2 ? -e : edge === 3 ? e : a;
      if (Math.hypot(x - this.p.x, z - this.p.z) > 24) return [x, z];
    }
    return [this.p.x > 0 ? -LIM : LIM, this.p.z > 0 ? -LIM : LIM];
  }

  private spawnEvent(ev: SpawnEvent) {
    if (ev.boss) {
      const tier = Math.round(this.wave / 5);
      this.spawnEnemy(tier % 2 === 0 ? 'queen' : 'king', 0, -LIM + 6, { boss: true, tier });
      return;
    }
    if (ev.formation === 'line') {
      const edge = Math.floor(Math.random() * 4);
      const base = rnd(-LIM + 8, LIM - 8);
      for (let i = 0; i < 5; i++) {
        const o = base + (i - 2) * 3;
        const [x, z] = edge === 0 ? [-LIM + 0.5, o] : edge === 1 ? [LIM - 0.5, o] : edge === 2 ? [o, -LIM + 0.5] : [o, LIM - 0.5];
        this.spawnEnemy('pawn', x, z);
      }
    } else if (ev.formation === 'pincer') {
      const horiz = Math.random() < 0.5;
      for (const s of [-1, 1])
        for (let i = 0; i < 3; i++) {
          const o = (i - 1) * 3.2 + rnd(-1, 1);
          horiz ? this.spawnEnemy('pawn', s * (LIM - 0.5), clamp(this.p.z + o, -LIM, LIM)) : this.spawnEnemy('pawn', clamp(this.p.x + o, -LIM, LIM), s * (LIM - 0.5));
        }
    } else if (ev.formation === 'ring') {
      const R = 22;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        this.spawnEnemy('pawn', clamp(this.p.x + Math.cos(a) * R, -LIM, LIM), clamp(this.p.z + Math.sin(a) * R, -LIM, LIM));
      }
      this.popup('ENCIRCLED!', this.p.x, 3, this.p.z, { color: '#ff5d73', size: 46 });
    } else {
      const [x, z] = this.spawnPos();
      // golden event forces elite variants
      const variant = this.goldenT > 0 ? 'elite' : ev.variant;
      this.spawnEnemy(ev.type, x, z, { variant });
    }
  }

  private spawnEnemy(type: PieceType, x: number, z: number, o: { boss?: boolean; tier?: number; variant?: 'bomber' | 'cannon' | 'brute' | 'drone' | 'elite' } = {}): Enemy {
    const def = ENEMIES[type];
    const boss = !!o.boss;
    const tier = o.tier || 0;
    const variant = o.variant;
    const vdef = variant ? VARIANTS[variant] : null;
    const scale = boss ? 2.2 : vdef ? vdef.scale : type === 'queen' ? 1.05 : 0.95;
    const color = boss && type === 'queen' ? 0xb517ff : vdef ? vdef.color : def.color;
    const model = createPiece(type, color, def.accent, { scale });
    model.group.position.set(x, 0, z);
    model.group.scale.setScalar(0.01);
    this.scene.add(model.group);
    const hpMax = boss ? 220 + 90 * (tier - 1) : 1;
    const e: Enemy = {
      id: this.nextId++,
      type,
      model,
      x,
      z,
      y: 0,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: hpMax,
      maxHp: hpMax,
      r: boss ? 2.1 : vdef ? vdef.radius : def.radius,
      armor: boss ? 0.4 : vdef ? vdef.armor : def.armor,
      dmg: (vdef ? vdef.dmg : def.dmg) * (1 + this.wave * 0.02),
      st: variant === 'cannon' ? 'cannon' : variant === 'drone' ? 'fly' : variant === 'bomber' ? 'march' : type === 'pawn' ? 'march' : type === 'knight' ? 'idle' : type === 'bishop' ? 'move' : boss ? 'walk' : 'hunt',
      t: rnd(0.6, 1.8),
      age: 0,
      spawn: 0,
      frozen: 0,
      boss,
      tier,
      tx: 0,
      tz: 0,
      sx: 0,
      sz: 0,
      dx: 0,
      dz: 0,
      aux: 0,
      aux2: 0,
      hitCd: 0,
      flash: 0,
      dead: false,
      fallT: 0,
      beams: [],
      marker: null,
      speedMul: this.speedMul * (1 + Math.min(0.7, this.wave * 0.035)) * (variant === 'elite' ? 1.25 : variant === 'brute' ? 0.7 : variant === 'bomber' ? 1.3 : 1),
      baseScale: scale,
      promoteAt: rnd(13, 19),
      name: boss ? (type === 'queen' ? 'EMPRESS OF CHAOS' : 'KING CHECKMATE') : vdef ? vdef.name : def.name,
      variant,
      fuse: 0,
      shellT: rnd(1.5, 2.5),
      flyY: 6,
    };
    if (boss) e.t = 2.2;
    if (variant === 'drone') {
      e.y = 6;
      e.st = 'fly';
      e.t = rnd(1, 2);
    }
    if (variant === 'cannon') {
      e.t = rnd(1.5, 2.5);
    }
    this.enemies.push(e);
    this.dustRing(x, z, 0xffffff, 6);
    return e;
  }

  private removeEnemy(e: Enemy) {
    e.dead = true;
    this.scene.remove(e.model.group);
    e.model.mat.dispose();
    this.removeMarker(e);
    for (const b of [...e.beams]) this.removeBeam(b);
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);
  }

  private makeMarker(e: Enemy, x: number, z: number, r: number, color: number) {
    this.removeMarker(e);
    const g = new THREE.Group();
    const m1 = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const m2 = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const d = new THREE.Mesh(sharedGeo.disc, m1);
    const rg = new THREE.Mesh(sharedGeo.ring, m2);
    d.rotation.x = rg.rotation.x = -Math.PI / 2;
    g.add(d, rg);
    g.position.set(x, 0.1, z);
    g.scale.setScalar(r);
    this.scene.add(g);
    e.marker = g;
  }
  private removeMarker(e: Enemy) {
    if (!e.marker) return;
    this.scene.remove(e.marker);
    e.marker.children.forEach((c) => ((c as THREE.Mesh).material as THREE.Material).dispose());
    e.marker = null;
  }

  // ----------------------------------------------------------------- beams & fx
  private spawnBeam(o: { x: number; z: number; dx: number; dz: number; len: number; width: number; warn: number; fire: number; dmg: number; both: boolean; owner: Enemy | null }) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.4, depthWrite: false });
    const mesh = new THREE.Mesh(this.beamGeo, mat);
    const l = Math.hypot(o.dx, o.dz) || 1;
    const dx = o.dx / l;
    const dz = o.dz / l;
    mesh.rotation.y = Math.atan2(dx, dz);
    const off = o.both ? 0 : o.len / 2;
    mesh.position.set(o.x + dx * off, 0.12, o.z + dz * off);
    mesh.scale.set(o.width, 0.08, o.len);
    this.scene.add(mesh);
    const b: Beam = { mesh, mat, x: o.x, z: o.z, dx, dz, len: o.len, width: o.width, warn: o.warn, fire: o.fire, t: 0, dmg: o.dmg, both: o.both, hit: false, owner: o.owner, tick: 0 };
    this.beams.push(b);
    o.owner?.beams.push(b);
    return b;
  }

  private removeBeam(b: Beam) {
    this.scene.remove(b.mesh);
    b.mat.dispose();
    const i = this.beams.indexOf(b);
    if (i >= 0) this.beams.splice(i, 1);
    if (b.owner) {
      const j = b.owner.beams.indexOf(b);
      if (j >= 0) b.owner.beams.splice(j, 1);
    }
  }

  private updateBeams(dt: number) {
    for (const b of [...this.beams]) {
      b.t += dt;
      if (b.owner && b.owner.dead) {
        this.removeBeam(b);
        continue;
      }
      if (b.t < b.warn) {
        const k = b.t / b.warn;
        b.mat.color.setHex(k > 0.7 ? 0xff1f1f : 0xff8a3b);
        b.mat.opacity = 0.22 + 0.25 * Math.abs(Math.sin(b.t * (12 + k * 24)));
        b.tick += dt;
        if (b.dmg > 0 && b.tick > 0.25) {
          b.tick = 0;
        }
      } else if (b.t < b.warn + b.fire) {
        if (!b.hit) {
          b.hit = true;
          if (b.dmg > 0) {
            this.sfx.beam();
            this.shakeCam(0.25);
            const vx = this.p.x - b.x;
            const vz = this.p.z - b.z;
            const along = vx * b.dx + vz * b.dz;
            const perp = Math.abs(vx * b.dz - vz * b.dx);
            if (perp < b.width / 2 + 0.55 && (b.both || (along > -1 && along < b.len))) this.hurtPlayer(b.dmg, b.x, b.z, 0.5);
          }
        }
        b.mat.color.setHex(b.dmg > 0 ? 0xfff6a0 : 0xffffff);
        b.mat.opacity = 0.95;
        b.mesh.scale.x = b.width * (b.dmg > 0 ? 1.5 : 1);
        b.mesh.scale.y = b.dmg > 0 ? 1.2 : 0.08;
      } else {
        this.removeBeam(b);
      }
    }
  }

  private fxRing(x: number, z: number, r1: number, color: number, dur = 0.5, r0 = 0.3) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(sharedGeo.ring, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.15, z);
    mesh.scale.setScalar(r0);
    this.scene.add(mesh);
    this.rings.push({ mesh, mat, t: 0, dur, r0, r1 });
  }

  private dustRing(x: number, z: number, color: number, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.emit(x, 0.2, z, Math.cos(a) * rnd(3, 6), rnd(1, 3), Math.sin(a) * rnd(3, 6), color, rnd(0.25, 0.5), 0.6, -6);
    }
  }

  private burstAt(x: number, y: number, z: number, size: number, tint = 0, texIdx = -1) {
    const tex = this.burstTex[texIdx >= 0 ? texIdx : Math.floor(Math.random() * this.burstTex.length)];
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
    if (tint) mat.color.setHex(tint);
    const s = new THREE.Sprite(mat);
    s.position.set(x, y, z);
    s.scale.setScalar(0.1);
    s.material.rotation = rnd(-0.5, 0.5);
    s.renderOrder = 10;
    this.scene.add(s);
    this.bursts.push({ sprite: s, t: 0, dur: 0.4, size });
  }

  private bolt(x1: number, z1: number, x2: number, z2: number) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, len), new THREE.MeshBasicMaterial({ color: 0xfff25a }));
    m.position.set((x1 + x2) / 2, 1.6, (z1 + z2) / 2);
    m.rotation.y = Math.atan2(x2 - x1, z2 - z1);
    this.scene.add(m);
    this.bolts.push({ mesh: m, t: 0 });
  }

  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, size: number, life: number, grav = -22) {
    const i = this.pIdx;
    this.pIdx = (this.pIdx + 1) % this.pN;
    this.pPos[i * 3] = x;
    this.pPos[i * 3 + 1] = y;
    this.pPos[i * 3 + 2] = z;
    this.pVel[i * 3] = vx;
    this.pVel[i * 3 + 1] = vy;
    this.pVel[i * 3 + 2] = vz;
    this.pLife[i] = life;
    this.pMax[i] = life;
    this.pSize[i] = size;
    this.pGrav[i] = grav;
    this.pMesh.setColorAt(i, this.tmpC.setHex(color));
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;
  }

  private updateParticles(dt: number) {
    const d = this.dummy;
    for (let i = 0; i < this.pN; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      const k = i * 3;
      if (this.pLife[i] <= 0) {
        d.scale.setScalar(0);
        d.updateMatrix();
        this.pMesh.setMatrixAt(i, d.matrix);
        continue;
      }
      this.pVel[k + 1] += this.pGrav[i] * dt;
      this.pPos[k] += this.pVel[k] * dt;
      this.pPos[k + 1] += this.pVel[k + 1] * dt;
      this.pPos[k + 2] += this.pVel[k + 2] * dt;
      if (this.pPos[k + 1] < 0.05 && this.pGrav[i] < 0 && this.pPos[k + 1] > -0.5) {
        this.pPos[k + 1] = 0.05;
        this.pVel[k + 1] *= -0.35;
        this.pVel[k] *= 0.7;
        this.pVel[k + 2] *= 0.7;
      }
      const f = this.pLife[i] / this.pMax[i];
      d.position.set(this.pPos[k], this.pPos[k + 1], this.pPos[k + 2]);
      d.rotation.set(f * 9, f * 7, f * 3);
      d.scale.setScalar(this.pSize[i] * Math.min(1, f * 2.5));
      d.updateMatrix();
      this.pMesh.setMatrixAt(i, d.matrix);
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
  }

  private _proj: THREE.Vector3 = new THREE.Vector3();
  private project(x: number, y: number, z: number) {
    const v = this._proj.set(x, y, z).project(this.camera);
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, vis: v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 };
  }

  private popup(text: string, x: number, y: number, z: number, o: { color?: string; size?: number; sub?: string } = {}) {
    this.worldPopup(text, x, y, z, o);
  }
  private worldPopup(text: string, x: number, y: number, z: number, o: { color?: string; size?: number; sub?: string } = {}) {
    const s = this.project(x, y, z);
    if (!s.vis) return;
    const el = document.createElement('div');
    el.className = 'pop';
    el.style.left = `${s.x}px`;
    el.style.top = `${s.y}px`;
    el.style.setProperty('--col', o.color || '#ffe14d');
    el.style.setProperty('--size', `${o.size || 40}px`);
    el.style.setProperty('--rot', `${rnd(-12, 12)}deg`);
    el.textContent = text;
    if (o.sub) {
      const sub = document.createElement('small');
      sub.textContent = o.sub;
      el.appendChild(sub);
    }
    this.popsEl.appendChild(el);
    this.popEls.push(el);
    if (this.popEls.length > 16) this.popEls.shift()?.remove();
    setTimeout(() => {
      el.remove();
      const i = this.popEls.indexOf(el);
      if (i >= 0) this.popEls.splice(i, 1);
    }, 1000);
  }

  private shakeCam(a: number) {
    this.shake = Math.min(2.2, Math.max(this.shake, a));
  }

  // ----------------------------------------------------------------- combat
  private multiplier() {
    return 1 + Math.min(6, Math.floor(this.combo / 5)) * (0.5 + 0.25 * (this.up.combo || 0));
  }

  private hurtPlayer(dmg: number, sx: number, sz: number, kb = 1) {
    const p = this.p;
    if (p.inv > 0 || p.rocket > 0 || p.dead || this.status !== 'playing') return false;
    let d = dmg;
    if (p.shield > 0) {
      const ab = Math.min(p.shield, d);
      p.shield -= ab;
      d -= ab;
      this.fxRing(p.x, p.z, 3, 0x4da3ff, 0.35);
    }
    p.hp -= d;
    p.inv = 0.9;
    this.hurtFlash = Math.min(1, 0.5 + dmg / 40);
    this.combo = 0;
    this.comboT = 0;
    this.shakeCam(0.8 + dmg / 40);
    this.sfx.hurt();
    const dx = p.x - sx;
    const dz = p.z - sz;
    const l = Math.hypot(dx, dz) || 1;
    p.vx += (dx / l) * 12 * kb;
    p.vz += (dz / l) * 12 * kb;
    this.popup(`-${Math.round(dmg)}`, p.x, 3.5, p.z, { color: '#ff3b5c', size: 44 });
    this.burstAt(p.x, 1.8, p.z, 3.4, 0, 1);
    if (p.hp <= 0) {
      if ((this.up.wind || 0) > 0 && !p.usedWind) {
        p.usedWind = true;
        this.up.wind = 0;
        p.hp = p.maxHp * 0.5;
        p.inv = 2.5;
        this.setBanner('SECOND WIND!', 'You rise again!');
        this.fxRing(p.x, p.z, 14, 0x9be7ff, 0.8);
        this.sfx.fanfare();
      } else {
        this.gameOver();
      }
    }
    return true;
  }

  private gameOver() {
    const p = this.p;
    p.dead = true;
    p.hp = 0;
    this.status = 'over';
    this.slowT = 1.2;
    this.sfx.lose();
    this.sfx.boom();
    this.shakeCam(2);
    for (let i = 0; i < 40; i++) this.emit(p.x, 1.5, p.z, rnd(-9, 9), rnd(4, 14), rnd(-9, 9), pickOne([0xffc61a, 0xff2d55, 0xffffff]), rnd(0.3, 0.8), 1.6);
    this.burstAt(p.x, 2, p.z, 9);
    this.pivot.visible = false;
    this.halo.visible = false;
    if (this.score > this.best) {
      this.best = Math.floor(this.score);
      try {
        localStorage.setItem('rook-best', String(this.best));
      } catch {
        /* ignore */
      }
    }
    this.clearTotems();
    this.emitHud(true);
  }

  private kill(e: Enemy, why: 'ram' | 'slam' | 'fall' | 'trail' | 'chain' | 'bomb' | 'quake' = 'ram') {
    if (e.dead) return;
    const def = ENEMIES[e.type];
    const p = this.p;
    this.combo++;
    this.comboT = 2.6 + (this.up.combo || 0) * 1.2;
    if (this.combo > this.stats.bestCombo) this.stats.bestCombo = this.combo;
    const mult = this.multiplier();
    const vdef = e.variant ? VARIANTS[e.variant] : null;
    const basePts = vdef ? vdef.pts : def.pts;
    const greedMul = 1 + 0.4 * (this.up.greed || 0);
    const starMul = this.starT > 0 ? 2 : 1;
    const pts = Math.round((why === 'fall' ? basePts * 1.5 : basePts) * mult * greedMul * starMul);
    this.score += pts;
    this.stats.kills++;
    const rageMul = (1 + 0.45 * (this.up.rage || 0)) * (this.frenzyT > 0 ? 3 : 1);
    p.rage = Math.min(100, p.rage + (why === 'slam' ? 0 : 5 + def.cost) * rageMul);
    if (this.up.vamp) p.hp = Math.min(p.maxHp, p.hp + 3 * this.up.vamp);
    // elite/variant drop chance
    if (e.variant && Math.random() < 0.35) {
      const types = Object.keys(PICKUPS) as PickupType[];
      this.pickups.push(this.makePickup(pickOne(types), e.x, e.z));
    }

    const big = e.boss || e.type === 'queen';
    const word = why === 'fall' ? 'AAAAH!' : pickOne(POW_WORDS);
    const colors = ['#ffe14d', '#ff5d73', '#6ee7b7', '#7dd3fc', '#f9a8ff'];
    this.worldPopup(word, e.x, 3.2 + e.model.height * 0.5, e.z, { color: pickOne(colors), size: big ? 64 : 36 + Math.min(20, this.combo * 1.5), sub: `+${pts}` });
    this.burstAt(e.x, 1.8 + e.y, e.z, big ? 9 : 4.2);
    if (this.combo % 5 === 0) {
      this.worldPopup(`${pickOne(COMBO_WORDS)} x${this.combo}`, p.x, 5, p.z - 1, { color: '#ff9f1c', size: 52 });
      this.sfx.fanfare();
    }
    // BIG IDEA: RAMPAGE CHAIN — at 10+ combo your rams start chain-shocking
    // neighbours for free. Keeps a good streak snowballing without new models.
    if (why === 'ram' && this.combo >= 10 && this.combo % 2 === 0) {
      this.fxRing(e.x, e.z, 5.5, 0x7dd3fc, 0.3);
      for (const o of [...this.enemies]) {
        if (o.dead || o.boss) continue;
        if (Math.hypot(o.x - e.x, o.z - e.z) < 5.5) this.kill(o, 'chain');
      }
    }
    this.sfx.combo(this.combo);
    why === 'fall' ? this.sfx.land() : big ? this.sfx.smash() : this.sfx.bonk(1 + e.r * 0.3);
    this.shakeCam(big ? 1.4 : 0.35 + Math.min(0.4, p.sp * 0.4));
    if (big || (why === 'ram' && Math.random() < 0.12)) this.slowT = big ? 0.5 : 0.09;

    // debris
    const col = e.model.mat.color.getHex();
    const n = big ? 34 : 14;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rnd(3, 11);
      this.emit(e.x, 1 + Math.random() * 2, e.z, Math.cos(a) * s + p.vx * 0.2, rnd(3, 11), Math.sin(a) * s + p.vz * 0.2, Math.random() < 0.7 ? col : 0xffffff, rnd(0.2, 0.6), rnd(0.6, 1.3));
    }
    // ragdoll
    const fall = why === 'fall';
    const ax = e.x - p.x;
    const az = e.z - p.z;
    const l = Math.hypot(ax, az) || 1;
    const power = fall ? 0 : 9 + p.speed * 0.75;
    this.dying.push({
      group: e.model.group,
      mat: e.model.mat,
      vx: (ax / l) * power + (why === 'slam' ? ax * 0.8 : 0),
      vz: (az / l) * power + (why === 'slam' ? az * 0.8 : 0),
      vy: fall ? -2 : 8 + p.speed * 0.25 + (why === 'slam' ? 8 : 0),
      sx: rnd(-9, 9),
      sy: rnd(-5, 5),
      sz: rnd(-9, 9),
      t: 0,
      life: fall ? 1.0 : 1.5,
      fall,
      s0: e.model.group.scale.x,
    });
    // detach from enemy cleanup (keep model alive for ragdoll)
    e.dead = true;
    this.removeMarker(e);
    for (const b of [...e.beams]) this.removeBeam(b);
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);

    // chain lightning
    if (this.up.chain && (why === 'ram' || why === 'quake')) {
      const maxT = 1 + this.up.chain;
      const rng = 7 + this.up.chain * 1.5;
      const cands = this.enemies.filter((o) => !o.boss && o.armor <= 0.4 + this.up.chain * 0.1 && Math.hypot(o.x - e.x, o.z - e.z) < rng).sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z));
      for (const o of cands.slice(0, maxT)) {
        this.bolt(e.x, e.z, o.x, o.z);
        this.kill(o, 'chain');
      }
    }
  }

  private damageBoss(e: Enemy, amount: number, kx: number, kz: number) {
    e.hp -= amount;
    e.flash = 0.15;
    e.hitCd = 0.7;
    this.worldPopup(pickOne(['WHAM!', 'KA-BOOM!', 'CRUNCH!', 'OOF!']), e.x, 6.5, e.z, { color: '#ffe14d', size: 62, sub: `-${Math.round(amount)}` });
    this.burstAt(e.x, 3.5, e.z, 8);
    this.sfx.smash();
    this.shakeCam(1.3);
    this.slowT = 0.14;
    this.score += Math.round(amount * 10);
    for (let i = 0; i < 16; i++) this.emit(e.x, 2 + Math.random() * 3, e.z, rnd(-9, 9), rnd(3, 12), rnd(-9, 9), pickOne([0xffe14d, 0xffffff, 0xff9f1c]), rnd(0.2, 0.5), 1);
    const dx = e.x - kx;
    const dz = e.z - kz;
    const l = Math.hypot(dx, dz) || 1;
    e.vx = (dx / l) * 10;
    e.vz = (dz / l) * 10;
    if (e.hp <= 0) {
      this.score += ENEMIES.king.pts * this.multiplier();
      this.kill(e, 'slam');
      this.slowT = 1.0;
      this.shakeCam(2);
      this.fxRing(e.x, e.z, 16, 0xffe14d, 0.9);
      this.sfx.boom();
      this.popup('BOSS DEFEATED!', this.p.x, 6, this.p.z, { color: '#ffe14d', size: 70 });
      // reward
      this.pickups.push(this.makePickup('heal', e.x, e.z));
      this.pickups.push(this.makePickup('shield', e.x + 3, e.z));
    }
  }

  private trySlam() {
    const p = this.p;
    if (this.status !== 'playing' || this.paused || p.rage < 100 || this.phase === 'menu') return;
    p.rage = 0;
    p.loudHold = 0;
    const R = 13 + (this.up.sonic || 0) * 4;
    p.inv = Math.max(p.inv, 1.2);
    this.sfx.boom();
    this.shakeCam(2);
    this.slowT = 0.3;
    this.hurtFlash = 0;
    for (let i = 0; i < 4; i++) this.fxRing(p.x, p.z, R * (0.5 + i * 0.25), pickOne([0xffe14d, 0xffffff, 0xff5d73]), 0.5 + i * 0.08);
    this.burstAt(p.x, 2, p.z, 14, 0, 0);
    this.popup('SCREEEAM!!!', p.x, 6, p.z, { color: '#ffe14d', size: 80 });
    for (const e of [...this.enemies]) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < R) {
        if (e.boss) this.damageBoss(e, 55, p.x, p.z);
        else this.kill(e, 'slam');
      } else if (this.up.sonic && d < R * 1.6) e.frozen = 3.5;
    }
    for (const b of [...this.beams]) if (b.dmg > 0) this.removeBeam(b);
  }

  private useBomb() {
    const p = this.p;
    this.sfx.boom();
    this.shakeCam(1.5);
    this.fxRing(p.x, p.z, 12, 0xff9f1c, 0.6);
    this.burstAt(p.x, 2, p.z, 12, 0, 0);
    for (const e of [...this.enemies]) {
      if (Math.hypot(e.x - p.x, e.z - p.z) < 12) {
        if (e.boss) this.damageBoss(e, 30, p.x, p.z);
        else this.kill(e, 'bomb');
      }
    }
  }

  // ----------------------------------------------------------------- pickups
  private makePickup(type: PickupType, x: number, z: number): Pickup {
    const g = new THREE.Group();
    const info = PICKUPS[type];
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.pickupTex[type], depthTest: false }));
    spr.scale.setScalar(2.6);
    spr.position.y = 2.4;
    spr.renderOrder = 9;
    g.add(spr);
    const ringMat = new THREE.MeshBasicMaterial({ color: info.hex, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(sharedGeo.ring, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    ring.scale.setScalar(1.5);
    g.add(ring);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.2, 24), toon(info.hex));
    col.position.y = 0.1;
    g.add(col);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.sfx.warn();
    return { type, group: g, x, z, t: 0 };
  }

  private collectPickup(pk: Pickup) {
    const p = this.p;
    const info = PICKUPS[pk.type];
    this.sfx.pickup();
    this.fxRing(pk.x, pk.z, 4, info.hex, 0.4);
    this.popup(`${info.icon} ${info.name}!`, pk.x, 4, pk.z, { color: info.color, size: 44, sub: info.desc });
    switch (pk.type) {
      case 'heal':
        p.hp = Math.min(p.maxHp, p.hp + 35);
        break;
      case 'shield':
        p.shield = Math.min(100, p.shield + 50);
        break;
      case 'freeze':
        this.freeze = 5;
        for (const e of this.enemies) e.frozen = 5;
        break;
      case 'rocket':
        p.rocket = 6;
        break;
      case 'bomb':
        this.useBomb();
        break;
      case 'magnet':
        for (const o of this.pickups) {
          o.x = lerp(o.x, p.x, 0.85);
          o.z = lerp(o.z, p.z, 0.85);
          o.group.position.set(o.x, 0, o.z);
        }
        break;
      case 'star':
        this.starT = 10;
        this.score += 500;
        break;
    }
  }

  // ----------------------------------------------------------------- player update
  private updatePlayer(dt: number) {
    const p = this.p;
    const mic = this.mic;
    mic.update(dt);

    // heading from voice commands
    for (const d of mic.consumeDirs()) {
      if (d === 'left') this.setHeading(-1, 0);
      if (d === 'right') this.setHeading(1, 0);
      if (d === 'up') this.setHeading(0, -1);
      if (d === 'down') this.setHeading(0, 1);
    }

    // === STRICT ROOK GATE: ONLY the word "ROOK" moves you. Any other shout = 0 movement. ===
    // Loudness only controls HOW FAST while ROOK is active.
    let rawLvl = mic.level * (1 + 0.25 * (this.up.ear || 0));
    let spaceHeld = false;
    // SPACE always works as the ROOK stand-in: no mic at all, or the browser has
    // no word detection (Firefox/Safari) — otherwise those players get stuck.
    const spaceMode = !mic.ok || !mic.speechOk;
    if (spaceMode) {
      spaceHeld = !!this.keys[' '];
      p.keyLevel = clamp(p.keyLevel + (spaceHeld ? 3.2 : -5) * dt, 0, 1);
      rawLvl = p.keyLevel;
    }
    const words = mic.consumeRooks();
    // WORDS ALWAYS COUNT while playing (intro included) — swallowing a shout the
    // player just made feels broken. Stale menu/pause shouts are flushed instead.
    if (words > 0 && this.status === 'playing') {
      p.wordT = 1.2;
      p.wordPow = Math.min(1, 0.75 + 0.12 * words);
      const dashBoost = 1 + 0.6 * (this.up.dash || 0);
      p.vx += p.hx * 7 * Math.min(3, words) * dashBoost;
      p.vz += p.hz * 7 * Math.min(3, words) * dashBoost;
      this.worldPopup('ROOK!', p.x, 4.6, p.z, { color: '#ffffff', size: 40 });
      this.sfx.whoosh();
    }
    // SPACE also opens the gate (fallback)
    if (spaceHeld) {
      p.wordT = Math.max(p.wordT, 0.3);
      p.wordPow = Math.max(p.wordPow, 0.9);
    }
    p.wordT = Math.max(0, p.wordT - dt);
    const gateOpen = p.wordT > 0 || mic.rookActive;
    const wordLvl = gateOpen ? p.wordPow * Math.pow(Math.max(0, p.wordT) / 1.2, 0.5) : 0;
    // eff = loudness gated by ROOK word. No ROOK word => eff = 0 (you stop dead).
    let eff = 0;
    if (gateOpen) {
      // Blend: word gives base power, loudness gives speed. Whisper ROOK = slow, scream ROOK = fast.
      eff = clamp(wordLvl * (0.35 + 0.65 * clamp(rawLvl, 0, 1)), 0, 1);
      // If mic is silent but word just heard, still give a minimum push so short shouts work
      if (rawLvl < 0.08 && wordLvl > 0.5) eff = Math.max(eff, wordLvl * 0.5);
    }
    if (p.rocket > 0 && gateOpen) eff = Math.max(eff, 1);
    // Rocket alone does NOT move you without ROOK — keeps the rule strict.
    p.level = lerp(p.level, eff, 1 - Math.exp(-20 * dt));

    const maxSp = BASE_MAX * (1 + 0.14 * (this.up.lungs || 0)) * (p.rocket > 0 ? 1.2 : 1);
    const target = Math.pow(eff, 1.1) * maxSp;
    const spd = Math.hypot(p.vx, p.vz);
    const k = target > spd ? 5.5 : 2.6;
    const a = 1 - Math.exp(-k * dt);
    p.vx += (p.hx * target - p.vx) * a;
    p.vz += (p.hz * target - p.vz) * a;

    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.speed = Math.hypot(p.vx, p.vz);
    p.sp = p.speed / BASE_MAX;

    // walls
    let bonk = false;
    if (Math.abs(p.x) > LIM) {
      p.x = Math.sign(p.x) * LIM;
      if (Math.abs(p.vx) > 7) bonk = true;
      p.vx *= -0.35;
    }
    if (Math.abs(p.z) > LIM) {
      p.z = Math.sign(p.z) * LIM;
      if (Math.abs(p.vz) > 7) bonk = true;
      p.vz *= -0.35;
    }
    if (bonk) {
      this.shakeCam(0.5);
      this.sfx.bonk(1.6);
      this.worldPopup('BONK!', p.x, 3, p.z, { color: '#c4b5fd', size: 34 });
      this.dustRing(p.x, p.z, 0xffffff, 8);
    }

    // timers
    p.inv = Math.max(0, p.inv - dt);
    p.rocket = Math.max(0, p.rocket - dt);
    p.totemCd = Math.max(0, p.totemCd - dt);

    // void tiles
    const ti = this.tileAt(p.x, p.z);
    if (this.tileState[ti] === 2) {
      p.voidT += dt;
      if (p.voidT > 0.22) {
        p.voidT = 0;
        this.stats.falls++;
        this.worldPopup('AAAAAH!', p.x, 3.5, p.z, { color: '#fca5a5', size: 46 });
        const sx = p.safeX;
        const sz = p.safeZ;
        p.x = sx;
        p.z = sz;
        p.vx = p.vz = 0;
        p.inv = 0;
        this.hurtPlayer(14, p.x, p.z, 0);
        p.inv = 1.2;
      }
    } else {
      p.voidT = 0;
      if (this.tileState[ti] === 0 && p.speed < 18) {
        p.safeX = p.x;
        p.safeZ = p.z;
      }
    }

    // rage + slam (frenzy event = 3x rage)
    const rageMul2 = (1 + 0.45 * (this.up.rage || 0)) * (this.frenzyT > 0 ? 3 : 1);
    if (eff > 0.45) p.rage = Math.min(100, p.rage + eff * dt * 9 * rageMul2);
    if (p.rage >= 100 && eff > 0.93) p.loudHold += dt;
    else p.loudHold = Math.max(0, p.loudHold - dt * 2);
    if (p.rage >= 100 && p.loudHold > 0.3) this.trySlam();

    // trail & flame
    const fl = this.up.flame || 0;
    const burning = (fl > 0 || p.rocket > 0) && p.speed > 7;
    if (burning) {
      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = 0.07;
        this.trail.push({ x: p.x, z: p.z, t: 1.3 + fl * 0.4 });
        for (let i = 0; i < 2; i++) this.emit(p.x + rnd(-0.5, 0.5), 0.4, p.z + rnd(-0.5, 0.5), rnd(-1, 1), rnd(2, 5), rnd(-1, 1), pickOne([0xff4d1f, 0xffa41f, 0xffe14d]), rnd(0.35, 0.7), 0.7, 2);
      }
    }
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const tr = this.trail[i];
      tr.t -= dt;
      if (tr.t <= 0) this.trail.splice(i, 1);
    }
    if (this.trail.length) {
      for (const e of [...this.enemies]) {
        if (e.boss || e.y > 1) continue;
        if (e.armor > 0.4 + fl * 0.08 && e.frozen <= 0) continue;
        for (const tr of this.trail) {
          if (Math.hypot(tr.x - e.x, tr.z - e.z) < e.r + 0.7) {
            this.kill(e, 'trail');
            break;
          }
        }
      }
    }

    // quake step
    if (this.up.quake && p.sp > 0.6) {
      p.quakeT -= dt;
      if (p.quakeT <= 0) {
        p.quakeT = 0.55;
        const R = 4 + this.up.quake * 1.2;
        this.fxRing(p.x, p.z, R, 0xff8a5c, 0.35);
        for (const e of [...this.enemies]) {
          if (e.boss || e.y > 1) continue;
          if (Math.hypot(e.x - p.x, e.z - p.z) < R && e.armor <= 0.35 + this.up.quake * 0.1) this.kill(e, 'quake');
        }
      }
    }

    // pickups (magnet upgrade pulls them)
    const magnetR = (this.up.magnet || 0) * 4;
    for (const pk of [...this.pickups]) {
      const pd = Math.hypot(pk.x - p.x, pk.z - p.z);
      if (magnetR > 0 && pd < magnetR && pd > 0.01) {
        pk.x += ((p.x - pk.x) / pd) * dt * 14;
        pk.z += ((p.z - pk.z) / pd) * dt * 14;
        pk.group.position.set(pk.x, 0, pk.z);
      }
      if (pd < p.r + 1.5) {
        this.collectPickup(pk);
        this.scene.remove(pk.group);
        this.pickups.splice(this.pickups.indexOf(pk), 1);
      }
    }

    // totems
    for (const t of this.totems) {
      if (t.t < 0.3) continue;
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (d < p.r + 1.6) {
        if (p.sp > 0.3) {
          this.takeTotem(t);
          break;
        } else if (p.totemCd <= 0) {
          p.totemCd = 1.2;
          this.worldPopup('FASTER! SHOUT!', t.x, 5.5, t.z, { color: '#ffe14d', size: 34 });
          const l = d || 1;
          p.vx = ((p.x - t.x) / l) * 6;
          p.vz = ((p.z - t.z) / l) * 6;
        }
      }
    }

    // combo timeout
    if (this.combo > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }

    // ---- visuals
    const yawT = Math.atan2(p.hx, p.hz);
    p.yaw += angDiff(p.yaw, yawT) * (1 - Math.exp(-14 * dt));
    const t = performance.now() / 1000;
    const base = 1.15 + (this.up.titan || 0) * 0.15;
    const sq = 1 + Math.sin(t * 22) * 0.03 * p.level;
    this.pivot.position.set(p.x, Math.abs(Math.sin(t * 18)) * 0.12 * p.sp, p.z);
    this.pivot.rotation.y = p.yaw;
    this.hero.group.rotation.x = p.sp * 0.28;
    this.hero.group.scale.set(base * (1 - 0.07 * p.sp) / sq, base * (1 + 0.08 * p.sp + 0.05 * p.level) * sq, base * (1 - 0.07 * p.sp) / sq);
    if (this.hero.mouth) {
      this.hero.mouth.scale.set(0.2 + p.level * 0.1, 0.04 + p.level * 0.32, 0.14);
    }
    this.hero.pupils.forEach((pu) => pu.scale.setScalar(0.5 - p.level * 0.12));
    // flicker while invulnerable
    this.pivot.visible = p.inv > 0 && p.rocket <= 0 ? Math.floor(t * 20) % 2 === 0 || p.inv > 1.2 : true;
    if (p.dead) this.pivot.visible = false;
    this.halo.position.set(p.x, 0.07, p.z);
    this.halo.scale.setScalar(1.8 * base + p.level * 1.4 + (p.rocket > 0 ? 0.6 : 0));
    this.haloMat.color.setHex(p.rocket > 0 ? 0xff7a1f : p.rage >= 100 ? 0xff2d55 : 0xffe14d);
    this.haloMat.opacity = 0.35 + p.level * 0.5;
    if (p.shield > 0) this.haloMat.color.setHex(0x4da3ff);

    // speed particles
    if (p.sp > 0.55 && Math.random() < 0.6) {
      this.emit(p.x - p.hx * 1.2 + rnd(-0.6, 0.6), 0.3, p.z - p.hz * 1.2 + rnd(-0.6, 0.6), -p.vx * 0.1, rnd(0.5, 2), -p.vz * 0.1, 0xffffff, rnd(0.15, 0.35), 0.45, -2);
    }
  }

  // ----------------------------------------------------------------- enemies update
  private faceTo(e: Enemy, tx: number, tz: number, dt: number, rate = 10) {
    const yaw = Math.atan2(tx - e.x, tz - e.z);
    e.yaw += angDiff(e.yaw, yaw) * (1 - Math.exp(-rate * dt));
  }

  private steer(e: Enemy, tx: number, tz: number, speed: number, dt: number) {
    const dx = tx - e.x;
    const dz = tz - e.z;
    const l = Math.hypot(dx, dz) || 1;
    const a = 1 - Math.exp(-6 * dt);
    e.vx += ((dx / l) * speed - e.vx) * a;
    e.vz += ((dz / l) * speed - e.vz) * a;
  }

  private updateEnemy(e: Enemy, dt: number) {
    const p = this.p;
    e.age += dt;
    e.hitCd = Math.max(0, e.hitCd - dt);
    e.flash = Math.max(0, e.flash - dt);
    if (e.spawn < 1) e.spawn = Math.min(1, e.spawn + dt * 2.2);

    if (e.frozen > 0) {
      e.frozen -= dt;
      e.vx *= 0.8;
      e.vz *= 0.8;
      e.model.mat.emissive.setHex(0x2288ff);
      e.model.mat.emissiveIntensity = 0.6;
      if (e.frozen <= 0) {
        e.model.mat.emissive.setHex(0x000000);
      }
      return;
    }
    e.model.mat.emissive.setHex(e.flash > 0 ? 0xffffff : 0x000000);
    e.model.mat.emissiveIntensity = e.flash > 0 ? 0.8 : 0;

    const sm = e.speedMul;
    // variant AI takes priority
    if (e.variant === 'bomber') { this.bomberAI(e, dt, sm); return; }
    if (e.variant === 'cannon') { this.cannonAI(e, dt, sm); return; }
    if (e.variant === 'drone') { this.droneAI(e, dt, sm); return; }
    if (e.variant === 'brute') { this.bruteAI(e, dt, sm); return; }
    switch (e.type) {
      case 'pawn':
        this.pawnAI(e, dt, sm);
        break;
      case 'knight':
        e.boss ? this.bossAI(e, dt) : this.knightAI(e, dt);
        break;
      case 'bishop':
        this.bishopAI(e, dt);
        break;
      case 'rook':
        this.chargerAI(e, dt, false);
        break;
      case 'queen':
        e.boss ? this.bossAI(e, dt) : this.chargerAI(e, dt, true);
        break;
      case 'king':
        this.bossAI(e, dt);
        break;
    }
    void p;
  }

  private bomberAI(e: Enemy, dt: number, sm: number) {
    const p = this.p;
    const d = Math.hypot(p.x - e.x, p.z - e.z);
    const spd = (4.2 + this.wave * 0.15) * sm;
    this.steer(e, p.x, p.z, spd, dt);
    this.faceTo(e, p.x, p.z, dt);
    // fuse when close
    if (d < 4.5) {
      e.fuse += dt;
      e.model.mat.emissive.setHex(0xff2d2d);
      e.model.mat.emissiveIntensity = 0.5 + Math.sin(e.age * 30) * 0.4;
      if (e.fuse > 0.7) {
        // EXPLODE!
        this.sfx.boom();
        this.fxRing(e.x, e.z, 7, 0xff3b1f, 0.5);
        this.burstAt(e.x, 1.5, e.z, 6, 0, 0);
        for (let i = 0; i < 16; i++) this.emit(e.x, 1, e.z, rnd(-9, 9), rnd(3, 10), rnd(-9, 9), pickOne([0xff3b1f, 0xffa41f, 0xffe14d]), rnd(0.3, 0.6), 1);
        if (d < 6) this.hurtPlayer(e.dmg, e.x, e.z, 1.5);
        // kill self without points (it exploded, not smashed)
        e.dead = true;
        this.scene.remove(e.model.group);
        e.model.mat.dispose();
        this.removeMarker(e);
        const i = this.enemies.indexOf(e);
        if (i >= 0) this.enemies.splice(i, 1);
        this.shakeCam(0.8);
      }
    } else {
      e.fuse = 0;
    }
  }

  private cannonAI(e: Enemy, dt: number, sm: number) {
    const p = this.p;
    // stationary turret: slow drift toward player but mostly stays
    const d = Math.hypot(p.x - e.x, p.z - e.z);
    if (d > 18) this.steer(e, p.x, p.z, 1.5 * sm, dt);
    else { e.vx *= 0.9; e.vz *= 0.9; }
    this.faceTo(e, p.x, p.z, dt, 6);
    e.shellT -= dt * sm;
    if (e.shellT <= 0 && d < 30) {
      e.shellT = Math.max(1.2, 2.8 - this.wave * 0.08);
      // fire exploding shell: telegraphed beam + damage zone
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const l = Math.hypot(dx, dz) || 1;
      this.spawnBeam({ x: e.x, z: e.z, dx: dx / l, dz: dz / l, len: Math.min(34, d + 4), width: 1.4, warn: 0.7, fire: 0.25, dmg: 14 + this.wave * 0.5, both: false, owner: e });
      this.sfx.warn();
    }
  }

  private droneAI(e: Enemy, dt: number, sm: number) {
    const p = this.p;
    const g = e.model.group;
    if (e.st === 'fly') {
      // hover above player, then dive
      const tx = p.x + p.vx * 0.6;
      const tz = p.z + p.vz * 0.6;
      this.steer(e, tx, tz, 6 * sm, dt);
      this.faceTo(e, p.x, p.z, dt, 8);
      // smooth hover + lift-off after a dive
      const hoverY = 6 + Math.sin(e.age * 4) * 0.8;
      e.y = lerp(e.y, hoverY, 1 - Math.exp(-4 * dt));
      e.t -= dt * sm;
      if (e.t <= 0 && Math.hypot(p.x - e.x, p.z - e.z) < 12) {
        e.st = 'dive';
        e.tx = p.x;
        e.tz = p.z;
        e.sx = e.x;
        e.sz = e.z;
        e.t = 0.55;
        this.makeMarker(e, e.tx, e.tz, 3, 0x00d4ff);
        this.sfx.warn();
      }
    } else if (e.st === 'dive') {
      const u = clamp(1 - e.t / 0.55, 0, 1);
      e.x = lerp(e.sx, e.tx, u);
      e.z = lerp(e.sz, e.tz, u);
      e.y = lerp(6, 0, u);
      e.t -= dt;
      if (e.t <= 0) {
        e.y = 0;
        this.removeMarker(e);
        this.land(e.x, e.z, 3, e.dmg, 0.6);
        e.st = 'fly';
        e.t = Math.max(0.8, 2.2 - this.wave * 0.05) + rnd(0, 0.8);
        // stays low briefly after the slam, then the hover lerp lifts it back up
      }
    }
    // keep group Y synced (updateEnemiesActive sets position from e.y)
    void g;
  }

  private bruteAI(e: Enemy, dt: number, sm: number) {
    const p = this.p;
    const spd = (2.2 + this.wave * 0.1) * sm;
    this.steer(e, p.x, p.z, spd, dt);
    this.faceTo(e, p.x, p.z, dt, 5);
    // ground shake when walking
    if (Math.random() < dt * 2) this.dustRing(e.x, e.z, 0x8a6a4a, 4);
  }

  private pawnAI(e: Enemy, dt: number, sm: number) {
    const p = this.p;
    const spd = (3.3 + this.wave * 0.16) * sm;
    const wob = Math.sin(e.age * 2.3 + e.id) * 1.2;
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const l = Math.hypot(dx, dz) || 1;
    this.steer(e, p.x + (-dz / l) * wob, p.z + (dx / l) * wob, spd, dt);
    this.faceTo(e, p.x, p.z, dt);
    if (this.wave >= 2 && e.age > e.promoteAt) {
      // PROMOTION!
      const roll = Math.random();
      const type: PieceType = this.wave >= 8 && roll < 0.2 ? 'queen' : this.wave >= 4 && roll < 0.55 ? 'bishop' : 'knight';
      this.stats.promoted++;
      this.worldPopup('PROMOTED!', e.x, 4, e.z, { color: '#e879f9', size: 48 });
      this.fxRing(e.x, e.z, 5, 0xe879f9, 0.5);
      this.sfx.fanfare();
      const x = e.x;
      const z = e.z;
      this.removeEnemy(e);
      this.spawnEnemy(type, x, z);
    }
  }

  private pickKnightTarget(e: Enemy) {
    const p = this.p;
    const px = p.x + p.vx * 0.8;
    const pz = p.z + p.vz * 0.8;
    const moves = [
      [1, 2],
      [2, 1],
      [-1, 2],
      [-2, 1],
      [1, -2],
      [2, -1],
      [-1, -2],
      [-2, -1],
    ];
    let best = moves[0];
    let bd = 1e9;
    for (const m of moves) {
      const x = clamp(e.x + m[0] * T, -LIM, LIM);
      const z = clamp(e.z + m[1] * T, -LIM, LIM);
      const d = Math.hypot(x - px, z - pz) + Math.random() * 1.2;
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    e.tx = clamp(e.x + best[0] * T, -LIM, LIM);
    e.tz = clamp(e.z + best[1] * T, -LIM, LIM);
  }

  private knightAI(e: Enemy, dt: number) {
    const p = this.p;
    const sm = e.speedMul;
    e.t -= dt * sm;
    const g = e.model.group;
    if (e.st === 'idle') {
      this.faceTo(e, p.x, p.z, dt);
      e.vx *= 0.8;
      e.vz *= 0.8;
      if (e.t <= 0) {
        this.pickKnightTarget(e);
        e.st = 'tele';
        e.aux2 = Math.max(0.42, 0.85 - this.wave * 0.02);
        e.t = e.aux2;
        this.makeMarker(e, e.tx, e.tz, 3.4, 0xff3b3b);
        this.sfx.warn();
      }
    } else if (e.st === 'tele') {
      const k = 1 - e.t / e.aux2;
      g.scale.y = e.baseScale * (1 - 0.22 * k);
      g.scale.x = g.scale.z = e.baseScale * (1 + 0.1 * k);
      if (e.marker) e.marker.scale.setScalar(3.4 * (0.9 + 0.1 * Math.sin(e.age * 30)));
      this.faceTo(e, e.tx, e.tz, dt, 20);
      if (e.t <= 0) {
        e.st = 'jump';
        e.aux = 0.7;
        e.t = 0.7;
        e.sx = e.x;
        e.sz = e.z;
        this.sfx.whoosh();
      }
    } else if (e.st === 'jump') {
      const u = clamp(1 - e.t / e.aux, 0, 1);
      const eu = u * u * (3 - 2 * u);
      e.x = lerp(e.sx, e.tx, eu);
      e.z = lerp(e.sz, e.tz, eu);
      e.y = Math.sin(Math.PI * u) * 5.2;
      g.scale.set(e.baseScale * 0.9, e.baseScale * 1.15, e.baseScale * 0.9);
      if (e.t <= 0) {
        e.y = 0;
        e.st = 'idle';
        e.t = Math.max(0.45, 1.5 - this.wave * 0.05) + rnd(0, 0.7);
        this.removeMarker(e);
        this.land(e.x, e.z, 3.4, e.dmg * 1.15, 0.5);
        g.scale.setScalar(e.baseScale);
      }
    }
  }

  private land(x: number, z: number, R: number, dmg: number, shake: number) {
    const p = this.p;
    this.fxRing(x, z, R, 0xff5d3b, 0.4);
    this.dustRing(x, z, 0xffffff, 12);
    this.sfx.land();
    const d = Math.hypot(p.x - x, p.z - z);
    this.shakeCam(shake * clamp(1.4 - d / 25, 0.2, 1));
    if (d < R + p.r * 0.5) this.hurtPlayer(dmg, x, z, 1);
  }

  private bishopAI(e: Enemy, dt: number) {
    const p = this.p;
    const sm = e.speedMul;
    e.t -= dt * sm;
    if (e.st === 'move') {
      if (e.dx === 0 && e.dz === 0) this.bishopDir(e);
      const spd = 4.6 * sm;
      e.vx += (e.dx * spd - e.vx) * (1 - Math.exp(-5 * dt));
      e.vz += (e.dz * spd - e.vz) * (1 - Math.exp(-5 * dt));
      this.faceTo(e, e.x + e.dx, e.z + e.dz, dt);
      if (Math.abs(e.x) > LIM - 0.5 || Math.abs(e.z) > LIM - 0.5) this.bishopDir(e);
      if (e.t <= 0) {
        e.st = 'aim';
        const warn = Math.max(0.65, 1.15 - this.wave * 0.025);
        e.t = warn + 0.4;
        e.aux2 = warn;
        const dmg = 15 + this.wave * 0.6;
        for (const s of [1, -1]) this.spawnBeam({ x: e.x, z: e.z, dx: 1, dz: s, len: 170, width: 1.7, warn, fire: 0.3, dmg, both: true, owner: e });
        this.sfx.warn();
      }
    } else if (e.st === 'aim') {
      e.vx *= 0.85;
      e.vz *= 0.85;
      this.faceTo(e, p.x, p.z, dt);
      e.model.group.rotation.z = Math.sin(e.age * 40) * 0.05;
      if (e.t <= 0) {
        e.st = 'move';
        e.t = Math.max(0.6, 2.0 - this.wave * 0.06) + rnd(0, 0.8);
        e.model.group.rotation.z = 0;
        this.bishopDir(e);
      }
    }
  }
  private bishopDir(e: Enemy) {
    const p = this.p;
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    let best: [number, number] = [1, 1];
    let bd = -1e9;
    for (const d of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const nx = e.x + d[0] * 6;
      const nz = e.z + d[1] * 6;
      const ok = Math.abs(nx) < LIM && Math.abs(nz) < LIM;
      const score = (d[0] * dx + d[1] * dz) / Math.SQRT2 + (ok ? 0 : -1000) + Math.random() * 6;
      if (score > bd) {
        bd = score;
        best = [d[0], d[1]];
      }
    }
    e.dx = best[0] / Math.SQRT2;
    e.dz = best[1] / Math.SQRT2;
  }

  private chargerAI(e: Enemy, dt: number, eight: boolean) {
    const p = this.p;
    const sm = e.speedMul;
    const g = e.model.group;
    if (e.st === 'hunt') {
      e.t -= dt * sm;
      const px = p.x + p.vx * 0.3;
      const pz = p.z + p.vz * 0.3;
      const dx = px - e.x;
      const dz = pz - e.z;
      const spd = (eight ? 5.6 : 4.8) * sm;
      if (eight) {
        this.steer(e, px, pz, spd, dt);
      } else {
        const tx = Math.abs(dx) < Math.abs(dz) ? e.x + dx : e.x;
        const tz = Math.abs(dx) < Math.abs(dz) ? e.z : e.z + dz;
        this.steer(e, tx, tz, spd, dt);
      }
      this.faceTo(e, p.x, p.z, dt);
      const aligned = Math.min(Math.abs(dx), Math.abs(dz)) < 1.6;
      if (e.t <= 0 || (!eight && aligned && e.t < 1.2)) {
        let ddx = 0;
        let ddz = 0;
        if (eight) {
          let bd = -2;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const cx = Math.sin(a);
            const cz = Math.cos(a);
            const l = Math.hypot(dx, dz) || 1;
            const dot = (cx * dx + cz * dz) / l;
            if (dot > bd) {
              bd = dot;
              ddx = cx;
              ddz = cz;
            }
          }
        } else if (Math.abs(dx) > Math.abs(dz)) ddx = Math.sign(dx) || 1;
        else ddz = Math.sign(dz) || 1;
        e.dx = ddx;
        e.dz = ddz;
        e.st = 'tele';
        e.aux2 = Math.max(0.45, (eight ? 0.8 : 0.95) - this.wave * 0.02);
        e.t = e.aux2;
        if (e.sx === 1) e.sx = 0;
        else e.sz = eight && this.wave >= 10 ? 1 : 0; // queens chain a 2nd dash late-game
        e.vx = e.vz = 0;
        this.spawnBeam({ x: e.x, z: e.z, dx: ddx, dz: ddz, len: 46, width: eight ? 2.2 : 1.9, warn: e.aux2, fire: 0.06, dmg: 0, both: false, owner: e });
        this.sfx.warn();
      }
    } else if (e.st === 'tele') {
      e.t -= dt;
      const yaw = Math.atan2(e.dx, e.dz);
      e.yaw += angDiff(e.yaw, yaw) * (1 - Math.exp(-18 * dt));
      g.position.x = e.x + Math.sin(e.age * 70) * 0.08;
      g.scale.y = e.baseScale * (1 - 0.1 * (1 - e.t / e.aux2));
      if (e.t <= 0) {
        e.st = 'dash';
        e.aux = 46;
        this.sfx.whoosh();
        g.scale.y = e.baseScale;
      }
    } else if (e.st === 'dash') {
      const spd = (eight ? 32 : 28) * Math.sqrt(sm);
      e.vx = e.dx * spd;
      e.vz = e.dz * spd;
      e.aux -= spd * dt;
      if (Math.random() < 0.7) this.emit(e.x, 0.4, e.z, rnd(-1, 1), rnd(1, 3), rnd(-1, 1), e.model.mat.color.getHex(), rnd(0.2, 0.4), 0.4, -4);
      const crash = Math.abs(e.x) > LIM - 0.1 || Math.abs(e.z) > LIM - 0.1;
      if (crash || e.aux <= 0) {
        if (crash) {
          this.dustRing(e.x, e.z, 0xffffff, 10);
          this.sfx.bonk(1.4);
          this.shakeCam(0.35);
          this.worldPopup('CRASH!', e.x, 3.2, e.z, { color: '#fda4af', size: 30 });
        }
        if (e.sz > 0 && !crash) {
          e.sz--;
          e.sx = 1;
          e.st = 'hunt';
          e.t = 0.02;
        } else {
          e.st = 'dizzy';
          e.t = crash ? 1.5 : eight ? 0.8 : 1.2;
        }
        e.vx = e.vz = 0;
      }
    } else if (e.st === 'dizzy') {
      e.t -= dt;
      e.vx *= 0.85;
      e.vz *= 0.85;
      g.rotation.z = Math.sin(e.age * 14) * 0.18;
      if (Math.random() < 0.15) this.emit(e.x + rnd(-0.5, 0.5), e.model.height + 0.3, e.z + rnd(-0.5, 0.5), rnd(-1, 1), 2, rnd(-1, 1), 0xffe14d, 0.22, 0.6, -3);
      if (e.t <= 0) {
        g.rotation.z = 0;
        e.st = 'hunt';
        e.t = (eight ? 1.2 : 1.6) + rnd(0, 1.2);
      }
    }
  }

  private pickBossAttack(e: Enemy) {
    const phase2 = e.hp / e.maxHp < 0.5;
    const opts = phase2
      ? ['stomp', 'cross', 'summon', 'spin', 'cross', 'stomp']
      : ['stomp', 'summon', 'cross', 'stomp', 'spin'];
    let a = pickOne(opts);
    for (let i = 0; i < 4 && a === e.lastAtk; i++) a = pickOne(opts);
    e.lastAtk = a;
    return a;
  }

  /** Boss spin attack: a rotating ring of beams — run to the gaps. */
  private bossSpin(e: Enemy) {
    const n = 8;
    const off = Math.random() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2;
      this.spawnBeam({
        x: e.x,
        z: e.z,
        dx: Math.cos(a),
        dz: Math.sin(a),
        len: 26,
        width: 2.0,
        warn: 1.1,
        fire: 0.4,
        dmg: 18 + this.wave,
        both: false,
        owner: e,
      });
    }
    this.popup('SPIN STORM!', e.x, 9, e.z, { color: '#67e8f9', size: 40 });
    this.sfx.warn();
  }

  private bossAI(e: Enemy, dt: number) {
    const p = this.p;
    const g = e.model.group;
    const phase2 = e.hp / e.maxHp < 0.5;
    const sm = e.speedMul * (phase2 ? 1.25 : 1);
    e.t -= dt;
    e.vx *= 1 - Math.min(1, dt * 2);
    e.vz *= 1 - Math.min(1, dt * 2);
    const bs = e.baseScale;
    if (e.st === 'walk') {
      this.steer(e, p.x, p.z, 2.6 * sm, dt);
      this.faceTo(e, p.x, p.z, dt, 4);
      g.rotation.z = Math.sin(e.age * 5) * 0.05;
      if (e.t <= 0) {
        const a = this.pickBossAttack(e);
        e.aux = ['stomp', 'summon', 'cross', 'spin'].indexOf(a);
        if (a === 'spin') {
          e.st = 'c_tele';
          e.t = 1.25;
          this.bossSpin(e);
        } else if (a === 'stomp') {
          e.st = 's_tele';
          e.aux2 = 1.0;
          e.t = 1.0;
          e.tx = clamp(p.x + p.vx * 0.5, -LIM, LIM);
          e.tz = clamp(p.z + p.vz * 0.5, -LIM, LIM);
          this.makeMarker(e, e.tx, e.tz, 7, 0xff3b3b);
          this.popup('STOMP!', e.x, 9, e.z, { color: '#ff5d73', size: 40 });
        } else if (a === 'summon') {
          e.st = 'summon';
          e.t = 1.2;
          this.popup('MINIONS!', e.x, 9, e.z, { color: '#e879f9', size: 40 });
        } else {
          e.st = 'c_tele';
          e.t = 1.5;
          for (const d of [
            [1, 1],
            [1, -1],
            [1, 0],
            [0, 1],
          ])
            this.spawnBeam({ x: e.x, z: e.z, dx: d[0], dz: d[1], len: 170, width: 2.6, warn: 1.5, fire: 0.45, dmg: 26, both: true, owner: e });
          this.popup('CROSSFIRE!', e.x, 9, e.z, { color: '#fde047', size: 40 });
          this.sfx.warn();
        }
      }
    } else if (e.st === 's_tele') {
      const k = 1 - e.t / e.aux2;
      g.scale.y = bs * (1 - 0.15 * k);
      g.scale.x = g.scale.z = bs * (1 + 0.06 * k);
      if (e.marker) e.marker.scale.setScalar(7 * (0.95 + 0.05 * Math.sin(e.age * 30)));
      if (e.t <= 0) {
        e.st = 's_jump';
        e.t = 0.85;
        e.sx = e.x;
        e.sz = e.z;
        this.sfx.whoosh();
      }
    } else if (e.st === 's_jump') {
      const u = clamp(1 - e.t / 0.85, 0, 1);
      const eu = u * u * (3 - 2 * u);
      e.x = lerp(e.sx, e.tx, eu);
      e.z = lerp(e.sz, e.tz, eu);
      e.y = Math.sin(Math.PI * u) * 11;
      g.scale.set(bs * 0.92, bs * 1.12, bs * 0.92);
      if (e.t <= 0) {
        e.y = 0;
        g.scale.setScalar(bs);
        this.removeMarker(e);
        this.land(e.x, e.z, 7, 26 + this.wave, 1.6);
        this.fxRing(e.x, e.z, 10, 0xffe14d, 0.6);
        e.st = 'recover';
        e.t = phase2 ? 1.0 : 1.5;
      }
    } else if (e.st === 'summon') {
      g.position.y = Math.sin(e.age * 20) * 0.1;
      const k = 1 - e.t / 1.2;
      g.scale.y = bs * (1 + 0.1 * Math.sin(k * 20));
      if (e.t <= 0) {
        const n = 4 + e.tier + (phase2 ? 2 : 0);
        const cap = 22;
        for (let i = 0; i < n && this.enemies.length < cap; i++) {
          const a = (i / n) * Math.PI * 2;
          this.spawnEnemy('pawn', clamp(e.x + Math.cos(a) * 6, -LIM, LIM), clamp(e.z + Math.sin(a) * 6, -LIM, LIM));
        }
        this.fxRing(e.x, e.z, 7, 0xe879f9, 0.5);
        this.sfx.fanfare();
        g.scale.setScalar(bs);
        e.st = 'recover';
        e.t = 1.0;
      }
    } else if (e.st === 'c_tele') {
      g.rotation.z = Math.sin(e.age * 50) * 0.06;
      this.faceTo(e, p.x, p.z, dt, 4);
      if (e.t <= 0) {
        e.st = 'recover';
        e.t = 1.4;
        g.rotation.z = 0;
      }
    } else if (e.st === 'recover') {
      g.rotation.z = Math.sin(e.age * 12) * 0.08;
      if (e.t <= 0) {
        g.rotation.z = 0;
        e.st = 'walk';
        e.t = phase2 ? rnd(0.8, 1.6) : rnd(1.4, 2.4);
      }
    }
  }

  // ----------------------------------------------------------------- collisions
  private resolveContacts() {
    const p = this.p;
    if (p.dead) return;
    for (const e of [...this.enemies]) {
      if (e.dead || e.y > 1 || e.spawn < 0.6) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d >= p.r + e.r) continue;
      const strong = p.rocket > 0 || e.frozen > 0 || p.sp >= e.armor;
      if (e.boss) {
        if (strong && e.hitCd <= 0 && p.sp >= 0.3) {
          const amt = 14 + 38 * Math.min(1.3, p.sp) + (this.up.titan || 0) * 6 + (p.rocket > 0 ? 25 : 0);
          this.damageBoss(e, amt, p.x, p.z);
          const l = d || 1;
          p.vx = ((p.x - e.x) / l) * 14;
          p.vz = ((p.z - e.z) / l) * 14;
        } else if (!strong || p.sp < 0.3) {
          if (e.hitCd <= 0) {
            e.hitCd = 0.8;
            const hit = this.hurtPlayer(e.dmg, e.x, e.z, 1.2);
            if (!hit) {
              const l = d || 1;
              p.vx = ((p.x - e.x) / l) * 10;
              p.vz = ((p.z - e.z) / l) * 10;
            }
            this.popup('TOO SLOW!', p.x, 4, p.z, { color: '#fca5a5', size: 32 });
          }
        }
        // push out
        const l = d || 1;
        const pen = p.r + e.r - d;
        p.x += ((p.x - e.x) / l) * pen * 0.6;
        p.z += ((p.z - e.z) / l) * pen * 0.6;
        continue;
      }
      if (strong) {
        this.kill(e, 'ram');
        // slight slow on tough kills so it feels weighty
        if (e.armor > 0.3 && p.rocket <= 0) {
          p.vx *= 0.85;
          p.vz *= 0.85;
        }
      } else if (e.hitCd <= 0) {
        e.hitCd = 1;
        const dash = e.st === 'dash';
        const hit = this.hurtPlayer(e.dmg * (dash ? 1.25 : 1), e.x, e.z, 1);
        if (!hit) {
          const l = d || 1;
          p.vx += ((p.x - e.x) / l) * 5;
          p.vz += ((p.z - e.z) / l) * 5;
        }
        this.popup(pickOne(['TOO SLOW!', 'SAY "ROOK" LOUDER!', 'OUCH!']), p.x, 4.2, p.z, { color: '#fca5a5', size: 30 });
        if (dash) {
          e.st = 'dizzy';
          e.t = 1;
          e.vx = e.vz = 0;
        }
        const l = d || 1;
        e.vx += ((e.x - p.x) / l) * 8;
        e.vz += ((e.z - p.z) / l) * 8;
        // thorns: hurt them back
        if ((this.up.thorns || 0) > 0 && !e.boss) {
          e.flash = 0.15;
          this.worldPopup('SPIKE!', e.x, 3, e.z, { color: '#6ee7b7', size: 28 });
          if (e.armor <= 0.3 + (this.up.thorns || 0) * 0.15) this.kill(e, 'ram');
        }
      }
    }
  }

  private separate() {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.y > 0.5 || a.st === 'dash' || a.st === 'jump') continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.y > 0.5 || b.st === 'dash' || b.st === 'jump') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const min = (a.r + b.r) * 0.8;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min && d2 > 1e-4) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          if (!a.boss) {
            a.x -= nx * push;
            a.z -= nz * push;
          }
          if (!b.boss) {
            b.x += nx * push;
            b.z += nz * push;
          }
        }
      }
    }
  }

  // ----------------------------------------------------------------- main update
  private tick = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.tick);
    let dt = Math.min(0.033, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) {
      if (this.slowT > 0) {
        this.slowT -= dt;
        dt *= 0.3;
      }
      if (this.status === 'menu') this.menuUpdate(dt);
      else this.update(dt);
      this.updateFx(dt);
    } else {
      // paused: keep the audio meter alive so it is ready the instant you resume,
      // but throw away any ROOK words spoken while the panel was open.
      this.mic.update(dt);
      this.mic.consumeRooks();
      this.mic.consumeDirs();
    }
    this.updateCamera(dt);
    this.updateLabels();
    this.renderer.render(this.scene, this.camera);
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.08;
      this.emitHud();
    }
  };

  private menuUpdate(dt: number) {
    this.menuT += dt;
    this.mic.update(dt);
    const t = performance.now() / 1000;
    this.pivot.position.set(0, Math.abs(Math.sin(t * 2)) * 0.15, 0);
    this.pivot.rotation.y = t * 0.6;
    this.halo.position.set(0, 0.07, 0);
    this.halo.scale.setScalar(2.2 + Math.sin(t * 3) * 0.2);
    if (this.hero.mouth) this.hero.mouth.scale.set(0.2, 0.08 + (Math.sin(t * 3) * 0.5 + 0.5) * 0.15, 0.14);
    this.p.level = this.mic.level;
  }

  private update(dt: number) {
    if (this.status === 'over') {
      this.p.vx = this.p.vz = 0;
      this.updateEnemiesPassive(dt);
      return;
    }
    // slow-mo event: enemies move slower, player stays fast
    const edt = this.slowmoT > 0 ? dt * 0.45 : dt;
    this.stats.time += dt;
    this.updatePlayer(dt);
    this.updateObstacles(dt);
    this.updateMeteors(dt);
    this.updateEvents(dt);
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.2);
    if (this.hintT > 0) {
      this.hintT -= dt;
      if (this.hintT <= 0) this.hint = '';
    }

    // freeze timer
    if (this.freeze > 0) this.freeze -= dt;

    // phase machine
    this.phaseT -= dt;
    if (this.phase === 'intro') {
      if (this.phaseT <= 0) {
        this.phase = 'fight';
        this.banner = null;
      }
    } else if (this.phase === 'fight') {
      this.clock += dt;
      // spawns
      while (this.queue.length && this.queue[0].t <= this.clock) {
        const ev = this.queue[0];
        const normalCount = this.enemies.filter((e) => !e.boss).length;
        if (!ev.boss && normalCount >= 26) {
          break;
        }
        this.queue.shift();
        this.spawnEvent(ev);
      }
      // hazards
      this.collapseT -= dt;
      if (this.collapseT <= 0) {
        this.collapseT = Math.max(2.2, 6 - this.wave * 0.15);
        this.collapseTiles();
        if (Math.random() < 0.5) this.collapseTiles();
      }
      // pickups
      this.pickupT -= dt;
      if (this.pickupT <= 0 && this.pickups.length < 4) {
        this.pickupT = rnd(7, 11);
        const types = Object.keys(PICKUPS) as PickupType[];
        const weights = { heal: this.p.hp < this.p.maxHp * 0.6 ? 3 : 1, shield: 2, freeze: 1.5, rocket: 1.5, bomb: 1.5, magnet: 1.2, star: 1.2 } as Record<PickupType, number>;
        let tot = 0;
        for (const t of types) tot += weights[t];
        let r = Math.random() * tot;
        let type: PickupType = 'heal';
        for (const t of types) {
          r -= weights[t];
          if (r <= 0) {
            type = t;
            break;
          }
        }
        for (let k = 0; k < 8; k++) {
          const x = rnd(-LIM + 3, LIM - 3);
          const z = rnd(-LIM + 3, LIM - 3);
          const d = Math.hypot(x - this.p.x, z - this.p.z);
          if (d > 8 && d < 32 && this.tileState[this.tileAt(x, z)] === 0) {
            this.pickups.push(this.makePickup(type, x, z));
            break;
          }
        }
      }
      // end check
      if (this.queue.length === 0 && this.enemies.length === 0) {
        this.clearWave();
      }
    } else if (this.phase === 'pick') {
      this.pickupT = 5;
    } else if (this.phase === 'between') {
      if (this.phaseT <= 0) this.beginWave(this.wave + 1);
    }

    this.updateTiles(dt);
    this.updateEnemiesActive(edt);
    this.updateBeams(edt);
    this.resolveContacts();
  }

  private updateEnemiesPassive(dt: number) {
    for (const e of this.enemies) {
      e.model.group.position.set(e.x, e.y, e.z);
    }
    this.updateBeams(dt);
  }

  private updateEnemiesActive(dt: number) {
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      this.updateEnemy(e, dt);
      if (e.dead) continue;
    }
    for (const e of this.enemies) {
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      if (e.st !== 'jump' && e.st !== 's_jump') {
        e.x = clamp(e.x, -LIM, LIM);
        e.z = clamp(e.z, -LIM, LIM);
      }
    }
    this.separate();
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      // fall in holes
      if (!e.boss && e.y < 0.3 && e.st !== 'jump' && this.tileState[this.tileAt(e.x, e.z)] === 2) {
        e.fallT += dt;
        if (e.fallT > 0.2) {
          this.kill(e, 'fall');
          continue;
        }
      } else e.fallT = 0;
      const g = e.model.group;
      g.position.set(e.x, e.y, e.z);
      g.rotation.y = e.yaw;
      const s = e.spawn;
      if (s < 1) {
        const k = 1 - Math.pow(1 - s, 3);
        g.scale.setScalar(Math.max(0.01, e.baseScale * k));
        g.position.y = (1 - k) * 2;
      } else if (e.st !== 'tele' && e.st !== 'jump' && e.st !== 's_tele' && e.st !== 's_jump' && e.st !== 'summon') {
        // gentle idle squash
        const b = 1 + Math.sin(e.age * 6 + e.id) * 0.015;
        g.scale.set(e.baseScale / b, e.baseScale * b, e.baseScale / b);
      }
      // pupils track the player
      const lx = clamp((this.p.x - e.x) * 0.02, -0.12, 0.12);
      void lx;
    }
  }

  private updateFx(dt: number) {
    // dying ragdolls
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i];
      d.t += dt;
      d.vy -= 30 * dt;
      const g = d.group;
      g.position.x += d.vx * dt;
      g.position.z += d.vz * dt;
      g.position.y += d.vy * dt;
      if (!d.fall && g.position.y < 0) {
        g.position.y = 0;
        d.vy *= -0.4;
        d.vx *= 0.7;
        d.vz *= 0.7;
        d.sx *= 0.6;
        d.sz *= 0.6;
      }
      g.rotation.x += d.sx * dt;
      g.rotation.y += d.sy * dt;
      g.rotation.z += d.sz * dt;
      const k = d.t / d.life;
      if (k > 0.6) g.scale.setScalar(Math.max(0.001, d.s0 * (1 - (k - 0.6) / 0.4)));
      if (d.t >= d.life) {
        this.scene.remove(g);
        d.mat.dispose();
        this.dying.splice(i, 1);
      }
    }
    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) {
        this.scene.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      r.mesh.scale.setScalar(lerp(r.r0, r.r1, 1 - Math.pow(1 - k, 3)));
      r.mat.opacity = 0.9 * (1 - k);
    }
    // bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.t += dt;
      const k = b.t / b.dur;
      if (k >= 1) {
        this.scene.remove(b.sprite);
        b.sprite.material.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      b.sprite.scale.setScalar(b.size * (0.3 + 0.7 * Math.sin(Math.min(1, k * 2.2) * Math.PI * 0.5)));
      b.sprite.material.opacity = 1 - Math.max(0, (k - 0.5) * 2);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.t += dt;
      if (b.t > 0.18) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        this.bolts.splice(i, 1);
      }
    }
    // pickups anim
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.t += dt;
      pk.group.children[0].position.y = 2.4 + Math.sin(pk.t * 4) * 0.35;
      pk.group.children[1].scale.setScalar(1.5 + Math.sin(pk.t * 5) * 0.2);
      const life = 20;
      if (pk.t > life - 4) pk.group.visible = Math.floor(pk.t * 8) % 2 === 0;
      if (pk.t > life) {
        this.scene.remove(pk.group);
        this.pickups.splice(i, 1);
      }
    }
    // totems anim
    for (const t of this.totems) {
      t.t += dt;
      const k = clamp(t.t / 0.5, 0, 1);
      const s = k < 1 ? 1 - Math.pow(1 - k, 3) : 1;
      t.group.scale.setScalar(Math.max(0.01, s));
      t.gem.rotation.y += dt * 2;
      t.gem.position.y = 4.1 + Math.sin(performance.now() / 300 + t.x) * 0.25;
    }
    this.updateParticles(dt);
    // decor
    const tm = performance.now() / 1000;
    for (const d of this.decos) {
      d.mesh.rotation.x += d.rot.x * dt;
      d.mesh.rotation.y += d.rot.y * dt;
      d.mesh.position.y = d.baseY + Math.sin(tm * 0.6 + d.ph) * 1.5;
    }
    // fog easing
    const f = this.scene.fog as THREE.Fog;
    f.near = lerp(f.near, this.fogTarget.near, 1 - Math.exp(-2 * dt));
    f.far = lerp(f.far, this.fogTarget.far, 1 - Math.exp(-2 * dt));
    // overlays
    this.speedEl.style.opacity = String(this.status === 'playing' ? clamp((this.p.sp - 0.4) * 1.8, 0, 0.85) : 0);
    this.hurtEl.style.opacity = String(this.hurtFlash);
    this.shake = Math.max(0, this.shake - dt * 3.2);
  }

  private placePlayer() {
    this.pivot.position.set(this.p.x, 0, this.p.z);
    this.halo.position.set(this.p.x, 0.07, this.p.z);
  }

  private updateCamera(dt: number) {
    const p = this.p;
    const cam = this.camera;
    let tx = p.x;
    let tz = p.z;
    let h: number;
    let back: number;
    let fov: number;
    if (this.status === 'menu') {
      const a = this.menuT * 0.25;
      tx = 0;
      tz = 0;
      h = 9;
      back = 20;
      fov = 50;
      cam.position.set(Math.sin(a) * back, h, Math.cos(a) * back);
      this.camLook.set(0, 2.2, 0);
      cam.lookAt(this.camLook);
      cam.fov = fov;
      cam.updateProjectionMatrix();
      return;
    }
    const sp = clamp(p.sp, 0, 1.4);
    h = 18 + sp * 5;
    back = 19 + sp * 4.5;
    fov = 50 + sp * 11;
    // during a boss fight pull back a bit so the whole duel fits on screen
    if (this.enemies.some((e) => e.boss)) {
      h += 3;
      back += 3;
      fov += 4;
    }
    const ease = 1 - Math.exp(-5 * dt);
    const lookAhead = 3;
    this._dest.set(tx + p.vx * 0.12, h, tz + back + p.vz * 0.12);
    cam.position.lerp(this._dest, ease);
    this._look.set(tx + p.hx * lookAhead * sp, 0, tz - 2 + p.hz * lookAhead * sp);
    this.camLook.lerp(this._look, ease);
    this.fovCur = lerp(this.fovCur, fov, 1 - Math.exp(-4 * dt));
    cam.fov = this.fovCur;
    cam.updateProjectionMatrix();
    const s = this.shake;
    this._base.copy(cam.position);
    cam.position.x += rnd(-1, 1) * s * 0.7;
    cam.position.y += rnd(-1, 1) * s * 0.5;
    cam.position.z += rnd(-1, 1) * s * 0.7;
    cam.lookAt(this.camLook);
    cam.position.copy(this._base);
    // shadow follows
    this.sun.position.set(p.x + 16, 38, p.z + 12);
    this.sun.target.position.set(p.x, 0, p.z);
    this.sun.target.updateMatrixWorld();
  }

  private updateLabels() {
    for (const t of this.totems) {
      const s = this.project(t.x, 6.4, t.z);
      t.el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%) scale(${clamp(t.t * 3, 0, 1)})`;
      t.el.style.opacity = s.vis ? '1' : '0';
    }
  }

  // ----------------------------------------------------------------- HUD
  private headingName() {
    const p = this.p;
    return p.hz < 0 ? 'UP' : p.hz > 0 ? 'DOWN' : p.hx < 0 ? 'LEFT' : 'RIGHT';
  }

  private emitHud(_force = false) {
    const boss = this.enemies.find((e) => e.boss);
    const p = this.p;
    const h: HudState = {
      status: this.status,
      hp: Math.max(0, p.hp),
      maxHp: p.maxHp,
      shield: p.shield,
      score: Math.floor(this.score),
      best: Math.max(this.best, Math.floor(this.score)),
      wave: this.wave,
      waveName: this.plan?.name || '',
      combo: this.combo,
      mult: this.multiplier(),
      comboT: this.combo > 0 ? clamp(this.comboT / (2.6 + (this.up.combo || 0) * 1.2), 0, 1) : 0,
      rage: p.rage,
      level: p.level,
      speed: clamp(p.sp, 0, 1.5),
      enemies: this.enemies.length + this.queue.length,
      boss: boss ? { hp: Math.max(0, boss.hp), max: boss.maxHp, name: boss.name } : null,
      micOk: this.mic.ok,
      speechOk: this.mic.speechOk,
      calibrating: this.mic.calibrating > 0,
      heard: this.mic.lastHeard,
      rocket: p.rocket,
      freeze: Math.max(0, this.freeze),
      upgrades: { ...this.up },
      stats: { ...this.stats },
      banner: this.banner,
      hint: this.hint,
      slamReady: p.rage >= 100,
      theme: this.theme.name,
      phase: this.phase,
      heading: this.headingName(),
      rookGate: p.wordT > 0 || this.mic.rookActive,
      loudNoRook: !this.mic.rookActive && !!this.mic.loudNoRook,
      gatedLevel: this.mic.rookActive ? this.mic.gatedLevel : p.level,
      event: this.event,
      eventT: Math.max(0, this.eventT),
      starT: Math.max(0, this.starT),
      miniboss: !!this.plan?.miniboss,
    };
    this.opts.onHud(h);
  }
}
