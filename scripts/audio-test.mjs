// Exercise the real audio.ts code with a fake WebAudio API.
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('.tmp', { recursive: true });
const res = await build({
  entryPoints: ['src/game/audio.ts'],
  bundle: true, format: 'esm', platform: 'neutral', write: false, logLevel: 'silent',
});
writeFileSync('.tmp/audio.bundle.mjs', res.outputFiles[0].text);

class FakeParam { constructor(){this.value=0;} setValueAtTime(){} exponentialRampToValueAtTime(){} }
class FakeNode { connect(n){return n;} disconnect(){} }
class FakeGain extends FakeNode { constructor(){super();this.gain=new FakeParam();} }
class FakeOsc extends FakeNode { constructor(){super();this.frequency=new FakeParam();this.type='sine';} start(){} stop(){} }
class FakeBufSrc extends FakeNode { start(){} stop(){} }
class FakeFilter extends FakeNode { constructor(){super();this.frequency=new FakeParam();this.Q=new FakeParam();this.type='';} }
class FakeAudioContext {
  constructor(){ this.state='suspended'; this.sampleRate=48000; this.currentTime=0; this.destination=new FakeNode(); this.resumed=0; }
  async resume(){ this.resumed++; this.state='running'; }
  createGain(){ return new FakeGain(); }
  createOscillator(){ return new FakeOsc(); }
  createBiquadFilter(){ return new FakeFilter(); }
  createBufferSource(){ return new FakeBufSrc(); }
  createBuffer(){ return { getChannelData: () => new Float32Array(48000) }; }
}
globalThis.window = { AudioContext: FakeAudioContext, isSecureContext: true, addEventListener(){}, removeEventListener(){} };
globalThis.performance = globalThis.performance || { now: () => 0 };

const { Sfx, MicInput } = await import('../.tmp/audio.bundle.mjs');

// ---- audio can start WITHOUT a microphone ----
const sfx = new Sfx();
console.log('before enable: running =', sfx.running);
const ok = await sfx.enable();
console.log('enable() ->', ok, '| running =', sfx.running, '| resumed =', sfx.ctx.resumed);
if (!ok || !sfx.running) { console.error('❌ audio did not start'); process.exitCode = 1; }

// silent SFX calls must not throw
sfx.boom(); sfx.pickup(); sfx.fanfare();
console.log('✅ SFX calls safe after enable');

// mute really silences the master gain
sfx.setMuted(true);
console.log('muted master gain =', sfx.master.gain.value);
sfx.setMuted(false);
console.log('unmuted master gain =', sfx.master.gain.value);

// ---- enabling twice must not create a second context ----
const ctx1 = sfx.ctx;
await sfx.enable();
console.log('✅ same context reused:', sfx.ctx === ctx1);

// ---- a shared mic context is adopted ----
const sfx2 = new Sfx();
const shared = new FakeAudioContext();
await sfx2.enable(shared);
console.log('✅ adopted shared context:', sfx2.ctx === shared);

// ---- MicInput retry releases the old stream ----
const mic = new MicInput();
let stopped = 0;
Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => stopped++ }] }) }, language: 'en-IN' }, configurable: true });
await mic.start();
console.log('mic start ->', mic.micState, '| tracks live:', stopped === 0);
await mic.start(); // retry
console.log('retry stopped old track:', stopped === 1, '| state:', mic.micState);
if (stopped !== 1) { console.error('❌ old stream leaked on retry'); process.exitCode = 1; }
