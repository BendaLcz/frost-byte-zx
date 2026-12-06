// node tools/trace.mjs [frames] [seed] : random-input play of the original; records executed/read/written bytes.
// Output: work/exec.bin (1 at opcode starts, 2 for operand bytes), work/rd.bin, work/wr.bin (saturating counters).
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { boot } from "./machine.mjs";
import { dis } from "./dis.mjs"; import { png } from "./machine.mjs";
const frames = +(process.argv[2] ?? 3000), seed0 = +(process.argv[3] ?? 1);
let s = seed0 >>> 0 || 1; const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
const m = boot();
const exec = new Uint8Array(65536), rd = new Uint8Array(65536), wr = new Uint8Array(65536);
if (existsSync("work/exec.bin") && process.argv[4] === "merge") { exec.set(readFileSync("work/exec.bin")); rd.set(readFileSync("work/rd.bin")); wr.set(readFileSync("work/wr.bin")); }
const orb = m.rb.bind(m), owb = m.wb.bind(m);
m.rb = (a) => { a &= 0xffff; if (rd[a] < 255) rd[a]++; return orb(a); };
m.wb = (a, v) => { a &= 0xffff; if (wr[a] < 255) wr[a]++; owb(a, v); };
// keys: [row, bit]
const K = { left: [5, 1], right: [5, 0], up: [2, 0], down: [1, 0], fire: [7, 2] };
const held = new Set();
const apply = () => { m.keys.fill(0xff); for (const k of held) m.keys[K[k][0]] &= ~(1 << K[k][1]); };
m.keys.fill(0xff);
for (let f = 0; f < frames; f++) {
  if (f % 12 === 0) { held.clear(); const r = rnd(); if (r < .4) held.add("right"); else if (r < .7) held.add("left"); if (rnd() < .3) held.add("up"); if (rnd() < .15) held.add("down"); if (rnd() < .5) held.add("fire"); apply(); }
  const end = m.t + 69888;
  while (m.t < end) { const pc = m.pc; if (!exec[pc]) { const d = dis(m.mem, pc); exec[pc] = 1; for (let i = 1; i < d.len; i++) exec[(pc + i) & 0xffff] = 2; } m.step(); }
}
writeFileSync("work/exec.bin", exec); writeFileSync("work/rd.bin", rd); writeFileSync("work/wr.bin", wr);
png(m, "work/trace_end.png", 2); let c = 0; for (let a = 0; a < 65536; a++) if (exec[a]) c++;
console.log("frames", frames, "exec bytes", c, "pc", m.pc.toString(16));
