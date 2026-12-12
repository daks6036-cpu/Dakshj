// Regression test for the "ROOK" phonetic matcher.
// Run with: npm run test:rook
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';

mkdirSync('.tmp', { recursive: true });
const res = await build({
  entryPoints: ['src/game/audio.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false,
  logLevel: 'silent',
});
writeFileSync('.tmp/audio.bundle.mjs', res.outputFiles[0].text);
const { countRooks, isRookToken } = await import('../.tmp/audio.bundle.mjs');

// Things people actually say that must register as ROOK.
const accept = [
  'rook', 'Rook!', 'ROOK!!!', 'rooks', 'rooke', 'roook', 'roooook', 'ruuk', 'ruuuuk',
  'rukh', 'ruk', 'ruck', 'rock', 'rocks', 'ruook', 'roke', 'ruke', 'ruuck', 'ruq',
  'OOOOK', 'brook', 'crook', 'ROOK ROOK', 'ok rook', 'rukh!!',
];
// Everything else must be ignored, especially old false positives.
const reject = [
  'look', 'luke', 'roof', 'route', 'rick', 'broke', 'broken', 'book', 'took', 'crock',
  'go', 'left', 'right', 'argh', 'yeah', 'ok', 'okay', 'bro', 'dude', 'no', 'yes',
  'row', 'rocky', 'rack', 'reck', 'wreck', 'rim', 'run', 'ruin', 'rookie', 'cookie',
  'croak', 'creak', '',
];

let fail = 0;
for (const w of accept) {
  if (countRooks(w) === 0) {
    console.log(`❌ should ACCEPT but missed: ${JSON.stringify(w)}`);
    fail++;
  }
}
for (const w of reject) {
  if (countRooks(w) > 0) {
    console.log(`❌ should REJECT but accepted: ${JSON.stringify(w)}`);
    fail++;
  }
}
if (countRooks('ROOK ROOK ROOK') !== 3) {
  console.log('❌ triple ROOK not counted as 3:', countRooks('ROOK ROOK ROOK'));
  fail++;
}

const total = accept.length + reject.length + 1;
if (fail === 0) console.log(`✅ ROOK matcher: all ${total} cases pass`);
else {
  console.log(`\n❌ ${fail} of ${total} cases failed`);
  process.exitCode = 1;
}
