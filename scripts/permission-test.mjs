// Verifies the permission flow handles mobile realities:
// https vs http, first-tap sheet, remembered grants, and single getUserMedia call.
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('.tmp', { recursive: true });
const res = await build({
  entryPoints: ['src/game/audio.ts'],
  bundle: true, format: 'esm', platform: 'neutral', write: false, logLevel: 'silent',
});
writeFileSync('.tmp/audio.bundle.mjs', res.outputFiles[0].text);
const { MicInput } = await import('../.tmp/audio.bundle.mjs');

class FakeParam { constructor(){this.value=0;} setValueAtTime(){} exponentialRampToValueAtTime(){} }
class FakeNode { connect(n){return n;} disconnect(){} }
class FakeGain extends FakeNode { constructor(){super();this.gain=new FakeParam();} }
class FakeAudioContext {
  constructor(){ this.state='running'; this.sampleRate=48000; this.currentTime=0; this.destination=new FakeNode(); }
  async resume(){ this.state='running'; }
  createGain(){ return new FakeGain(); }
  createAnalyser(){ const n=new FakeNode(); n.fftSize=1024; n.smoothingTimeConstant=0; n.getFloatTimeDomainData=()=>{}; return n; }
  createMediaStreamSource(){ return new FakeNode(); }
  createBuffer(){ return { getChannelData: () => new Float32Array(48000) }; }
}

let fail = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) fail++;
};

// ---------- 1. non-secure mobile page: no getUserMedia available ----------
globalThis.window = { AudioContext: FakeAudioContext, isSecureContext: false };
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
let mic = new MicInput();
let threw = false;
try { await mic.start(); } catch { threw = true; }
check('http page does not crash', !threw);
check('http page reports "insecure", not "missing"', mic.micState === 'insecure', `got ${mic.micState}`);

// ---------- 2. secure page, permission sheet accepted ----------
let gumCalls = 0;
globalThis.window = { AudioContext: FakeAudioContext, isSecureContext: true };
Object.defineProperty(globalThis, 'navigator', {
  value: { mediaDevices: { getUserMedia: async () => { gumCalls++; return { getTracks: () => [{ stop() {} }] }; } }, language: 'en-IN' },
  configurable: true,
});
mic = new MicInput();
await mic.start();
check('secure page asks exactly ONCE', gumCalls === 1, `calls=${gumCalls}`);
check('mic reports on', mic.micState === 'on');

// ---------- 3. permission denied ----------
globalThis.window = { AudioContext: FakeAudioContext, isSecureContext: true };
Object.defineProperty(globalThis, 'navigator', {
  value: { mediaDevices: { getUserMedia: async () => { const e = new Error('denied'); e.name = 'NotAllowedError'; throw e; } } },
  configurable: true,
});
mic = new MicInput();
await mic.start();
check('denied permission reports "denied"', mic.micState === 'denied', `got ${mic.micState}`);

// ---------- 4. no microphone hardware ----------
globalThis.window = { AudioContext: FakeAudioContext, isSecureContext: true };
Object.defineProperty(globalThis, 'navigator', {
  value: { mediaDevices: { getUserMedia: async () => { const e = new Error('none'); e.name = 'NotFoundError'; throw e; } } },
  configurable: true,
});
mic = new MicInput();
await mic.start();
check('missing hardware reports "missing"', mic.micState === 'missing', `got ${mic.micState}`);

// ---------- 5. remembered grant is detected ----------
globalThis.window = { AudioContext: FakeAudioContext, isSecureContext: true };
Object.defineProperty(globalThis, 'navigator', {
  value: {
    permissions: { query: async () => ({ state: 'granted' }) },
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
  },
  configurable: true,
});
mic = new MicInput();
check('remembered grant detected', (await mic.permissionState()) === 'granted');

// permission API missing (older/iOS) must not throw
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
mic = new MicInput();
check('no Permissions API -> "unknown", no crash', (await mic.permissionState()) === 'unknown');

console.log(fail === 0 ? '\nAll permission-flow cases correct' : `\n${fail} FAILED`);
process.exitCode = fail ? 1 : 0;
