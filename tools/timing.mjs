// Measure T-states per main-loop pass ($80B8 to $80B8) in the original, in a running game with no input.
import { boot, frame } from "./machine.mjs";
const m = boot();
m.keys.fill(0xff);
frame(m, 100);
m.keys[7] &= ~4; frame(m, 60); m.keys.fill(0xff); frame(m, 10);
const costs = [];
let pass = 0, t0 = m.t, seenSilent = 0;
for (let n = 0; n < 60_000_000 && costs.length < 200; n++) {
  if (m.pc === 0x80b8) { if (pass++) costs.push([m.t - t0, m.mem[0xccb1]]); t0 = m.t; }
  m.step();
}
const by = {};
for (const [c, s] of costs) (by[s] ??= []).push(c);
for (const k in by) { const a = by[k]; console.log(`$CCB1=${k}: n=${a.length} min=${Math.min(...a)} max=${Math.max(...a)} avg=${Math.round(a.reduce((x, y) => x + y) / a.length)}`); }
