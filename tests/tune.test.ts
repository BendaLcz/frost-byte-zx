// The title tune ($973D) against the original: same number of speaker edges, and the same length within the small per-note overhead.
// Run: node --experimental-strip-types tests/tune.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { resetMemory } from "../src/game/memory.ts";
import { flush, playTune, sound } from "../src/game/sound.ts";

const m = boot();
m.keys.fill(0xff);
frame(m, 5);
m.sp = 0xf000;
m.mem[0xf000] = 0;
m.mem[0xf001] = 0;
m.pc = 0x973d;
let edges = 0, level = 0;
const t0 = m.t;
m.onEar = (_t: number, ear: number) => {
  if (ear !== level) { level = ear; edges++; }
};
for (let n = 0; n < 400_000_000 && m.pc !== 0; n++) m.step();
const refT = m.t - t0;

resetMemory();
const g = playTune(new Uint8Array(8).fill(0xff));
let notes = 0;
while (!g.next().done) notes++;
const r = flush();
const portEdges = r.events.length / 2;
void sound;
const diff = Math.abs(refT - r.t) / refT;
console.log(`notes ${notes}; ref ${edges} edges, ${refT} T (${(refT / 3.5e6).toFixed(1)} s); port ${portEdges} edges, ${r.t} T`);
const ok = edges === portEdges && diff < 0.002;
console.log(ok ? "ok: tune matches" : "FAIL");
process.exit(ok ? 0 : 1);
