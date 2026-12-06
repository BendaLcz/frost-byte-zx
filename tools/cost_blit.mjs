// How the T-state cost of the sprite blitter ($9384) and attrs ($94DE) depends on its arguments.
import { boot, frame } from "./machine.mjs";
const m = boot();
m.keys.fill(0xff); frame(m, 100);
m.keys[7] &= ~4; frame(m, 60); m.keys.fill(0xff); frame(m, 10);
const snap = m.mem.slice();
let seed = 1;
const rnd = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 4294967296) * n); };
function call(pc, a, d, e, b, c) {
  m.mem.set(snap);
  m.sp = 0xf000; m.mem[0xf000] = 0; m.mem[0xf001] = 0; m.pc = pc; m.a = a; m.d = d; m.e = e; m.b = b; m.c = c;
  const t0 = m.t;
  for (let n = 0; n < 1e6 && m.pc !== 0; n++) m.step();
  return m.t - t0;
}
const rows = [];
for (let i = 0; i < 4000; i++) {
  const frameNo = rnd(79), x = rnd(60), y = rnd(0x70) + 8;
  const old = rnd(3) === 0 ? 0x4000 : 0x4000 + rnd(0x1800);
  const t = call(0x9384, frameNo, y, x, old >> 8, old & 255);
  rows.push({ frameNo, x, y, old, t });
}
// group by x parity, y&7 relation to the old position
const key = (r) => `${r.x & 1}`;
const g = {};
for (const r of rows) (g[key(r)] ??= []).push(r.t);
for (const k in g) { const a = g[k]; console.log("x parity", k, "n", a.length, "min", Math.min(...a), "max", Math.max(...a), "mean", Math.round(a.reduce((x, y) => x + y) / a.length)); }
const ys = {};
for (const r of rows) (ys[(r.y & 7) + ":" + (r.x & 1)] ??= []).push(r.t);
for (const k of Object.keys(ys).sort()) { const a = ys[k]; console.log("y&7:parity", k, "min", Math.min(...a), "max", Math.max(...a)); }
const oy = (a) => ((a >> 8) & 7) | ((((a & 255) >> 5) & 7) << 3) | (((a >> 8) & 0x18) << 3);
const dir = {};
for (const r of rows) { const d = r.old === 0x4000 ? "none" : Math.sign(r.y - oy(r.old)); (dir[(r.x & 1) + ":" + d] ??= []).push(r.t); }
for (const k of Object.keys(dir).sort()) { const a = dir[k]; console.log("parity:dir", k, "n", a.length, "min", Math.min(...a), "max", Math.max(...a), "mean", Math.round(a.reduce((x, y) => x + y) / a.length)); }
const fr = {};
for (const r of rows) if (!(r.x & 1)) (fr[r.frameNo] ??= []).push(r.t);
const means = Object.entries(fr).map(([k, a]) => [k, Math.round(a.reduce((x, y) => x + y) / a.length)]);
console.log("frame means (even x) spread:", Math.min(...means.map((x) => x[1])), Math.max(...means.map((x) => x[1])));
// attrs ($94DE) and tile_at ($9631)
const at = {};
for (let i = 0; i < 3000; i++) {
  const frameNo = rnd(79), x = rnd(60), y = rnd(0x70) + 8;
  const t = call(0x94de, frameNo, y, x, 0x40, 0);
  (at[frameNo === 0 ? "f0" : "f>0"] ??= []).push(t);
}
for (const k in at) { const a = at[k]; console.log("attrs", k, "min", Math.min(...a), "max", Math.max(...a), "mean", Math.round(a.reduce((x, y) => x + y) / a.length)); }
const tt = [];
for (let i = 0; i < 3000; i++) { const x = rnd(60), y = rnd(0x7f); tt.push(call(0x9631, 0, y, x, 0, 0)); }
const tm = {}; for (const t of tt) tm[t] = (tm[t] ?? 0) + 1;
console.log("tile_at T histogram", JSON.stringify(Object.entries(tm).sort((a, b) => b[1] - a[1]).slice(0, 12)));
