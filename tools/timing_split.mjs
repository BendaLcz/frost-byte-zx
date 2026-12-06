// Cost of each routine of a silent main-loop pass (average over 150 passes after the first).
import { boot, frame } from "./machine.mjs";
const m = boot();
m.keys.fill(0xff); frame(m, 100);
m.keys[7] &= ~4; frame(m, 60); m.keys.fill(0xff); frame(m, 10);
const marks = [0x80b8, 0x80bf, 0x80c2, 0x80c5, 0x80c8, 0x80cb, 0x80ce, 0x80d1, 0x80e1, 0x80e4, 0x80e7, 0x80ea, 0x80ed, 0x80f0, 0x80f3];
const names = ["frame ctr", "input", "enemies", "shot", "items", "player", "tick1", "->portals", "portals", "$80F6", "time", "prisoners", "effects", "tick2"];
const sums = new Array(marks.length).fill(0);
let last = 0, lastIdx = -1, passes = 0;
for (let n = 0; n < 80_000_000 && passes < 150; n++) {
  const i = marks.indexOf(m.pc);
  if (i >= 0) {
    if (i === 0) passes++;
    if (lastIdx >= 0 && passes > 1) sums[lastIdx] += m.t - last;
    last = m.t; lastIdx = i;
  }
  m.step();
}
marks.forEach((a, i) => i < names.length && console.log(names[i].padEnd(10), Math.round(sums[i] / (passes - 1))));
console.log("(second input+player pass sits in '->portals')");
