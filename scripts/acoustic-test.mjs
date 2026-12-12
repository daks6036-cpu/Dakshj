// Verifies offline shout detection: a crisp ROOK must pass, while clicking,
// quiet talking, sustained yelling and steady machine noise must not.
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('.tmp', { recursive: true });
const res = await build({
  entryPoints: ['src/game/acoustic.ts'],
  bundle: true, format: 'esm', platform: 'neutral', write: false, logLevel: 'silent',
});
writeFileSync('.tmp/acoustic.bundle.mjs', res.outputFiles[0].text);
const { AcousticRook } = await import('../.tmp/acoustic.bundle.mjs');

const FPS = 60;
const dt = 1 / FPS;

/** Feed a level envelope (array of 0..1 per frame) and count detections. */
function run(envelope, bright = 0.3) {
  const a = new AcousticRook({ sensitivity: 1 });
  let hits = 0;
  for (const lvl of envelope) if (a.push(lvl, bright, dt)) hits++;
  return hits;
}

// helpers to build envelopes ------------------------------------------------
const silence = (n) => Array(n).fill(0.02);
const ramp = (n, from, to) => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / n);

// a crisp shouted ROOK: quiet -> instant loud -> short hold -> quick decay
function rookShout() {
  return [...silence(30), ...Array(12).fill(0.95), ...ramp(10, 0.9, 0.1), ...silence(30)];
}
// "look" said casually: softer, longer, gradual
function talking() {
  return [...silence(30), ...ramp(8, 0.05, 0.4), ...Array(10).fill(0.4), ...ramp(8, 0.4, 0.05), ...silence(30)];
}
// sustained yelling: loud for 2 seconds
function yelling() {
  return [...silence(30), ...Array(120).fill(0.9), ...silence(30)];
}
// a click / tap: one frame spike
function click() {
  return [...silence(30), 0.99, ...silence(30)];
}
// steady machine hum / fan
function hum() {
  return Array(180).fill(0.5);
}
// bass rumble from a speaker (dark spectrum)
function bassOnly() {
  return rookShout();
}

let fail = 0;
const test = (name, got, want, detail = '') => {
  const ok = want === 'accept' ? got > 0 : got === 0;
  console.log(`${ok ? '✅' : '❌'} ${name.padEnd(34)} detections=${got} ${detail}`);
  if (!ok) fail++;
};

test('crisp ROOK shout', run(rookShout()), 'accept');
test('casual quiet talking ("look")', run(talking()), 'reject');
test('sustained yelling (2s)', run(yelling()), 'reject');
test('single click spike', run(click()), 'reject');
test('steady machine hum', run(hum()), 'reject');
test('bass rumble (dark spectrum)', run(bassOnly(), 0.01), 'reject');
test('ROOK, very loud room', run(rookShout().map((v) => Math.min(1, v * 1.1))), 'accept');

// a slower frame rate (mobile) must still detect the same shout
{
  const a = new AcousticRook({ sensitivity: 1 });
  let hits = 0;
  // build a 30fps version of the same shout
  const env = [...Array(15).fill(0.02), ...Array(6).fill(0.95), ...Array(5).fill(0.4), ...Array(15).fill(0.02)];
  for (const l of env) if (a.push(l, 0.3, 1 / 30)) hits++;
  console.log(`${hits > 0 ? '✅' : '❌'} ROOK at 30fps               detections=${hits}`);
  if (!hits) fail++;
}

// sensitivity must make it easier, not harder
{
  const a = new AcousticRook({ sensitivity: 1.8 });
  let hits = 0;
  const env = [...Array(20).fill(0.02), ...Array(8).fill(0.62), ...Array(8).fill(0.05), ...Array(20).fill(0.02)];
  for (const l of env) if (a.push(l, 0.3, dt)) hits++;
  console.log(`${hits > 0 ? '✅' : '❌'} softer shout + high sensitivity detections=${hits}`);
  if (!hits) fail++;
}

console.log(fail === 0 ? '\nAll acoustic cases correct' : `\n${fail} FAILED`);
process.exitCode = fail ? 1 : 0;
