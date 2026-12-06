// T-states per win-scene pass ($828E) in the original.
import { boot, frame } from "./machine.mjs";
const m = boot();
m.keys.fill(0xff); frame(m, 100);
m.sp = 0xf000; m.mem[0xf000] = 0; m.mem[0xf001] = 0; m.pc = 0x81f5;
const ts = []; let last = 0;
for (let n = 0; n < 30_000_000 && ts.length < 200; n++) { if (m.pc === 0x828e) { if (last) ts.push(m.t - last); last = m.t; } m.step(); }
console.log(ts.length, Math.round(ts.reduce((a, b) => a + b, 0) / ts.length));
