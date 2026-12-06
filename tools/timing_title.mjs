// T-states per title-screen pass ($86F3) and per demo pass ($8856) in the original.
import { boot, frame } from "./machine.mjs";
const m = boot();
m.keys.fill(0xff);
frame(m, 150);
const t = { 0x86f3: [], 0x8856: [] }, last = {};
m.mem[0x883a] = 40; m.mem[0x883b] = 0;
for (let n = 0; n < 80_000_000 && (t[0x8856].length < 30); n++) {
  const pc = m.pc;
  if (pc in t) { if (last[pc]) t[pc].push(m.t - last[pc]); last[pc] = m.t; }
  m.step();
}
for (const k in t) console.log(Number(k).toString(16), t[k].length, Math.round(t[k].reduce((a, b) => a + b, 0) / (t[k].length || 1)));
