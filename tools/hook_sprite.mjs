// Logs register contract of the sprite blitter $9384 / attribute pass $94DE (entry+exit) during play.
import { boot } from "./machine.mjs";
const m = boot(); const log = []; let pend = null;
const K = { left: [5, 1], right: [5, 0], up: [2, 0], down: [1, 0], fire: [7, 2] };
m.keys.fill(0xff); m.keys[7] &= ~4; // fire to start
let n = 0, retAt = new Map();
const hx = (v, w = 4) => v.toString(16).padStart(w, "0");
for (let f = 0; f < 600 && log.length < 40; f++) {
  if (f === 300) m.keys.fill(0xff);
  if (f === 320) { m.keys.fill(0xff); m.keys[5] &= ~1; } // right
  const end = m.t + 69888;
  while (m.t < end) {
    if (f > 310 && (m.pc === 0x9384 || m.pc === 0x94de)) {
      const ret = m.rw(m.sp); log.push(`${hx(m.pc)} from ${hx(ret)} A=${hx(m.a, 2)} A'=${hx(m.a2, 2)} BC=${hx(m.bc)} DE=${hx(m.de)} HL=${hx(m.hl)}`);
      retAt.set(ret, m.pc);
    }
    if (retAt.has(m.pc) && m.pc !== 0x9384) { log.push(`  ret@${hx(m.pc)} A=${hx(m.a, 2)} BC=${hx(m.bc)} DE=${hx(m.de)} HL=${hx(m.hl)}`); retAt.delete(m.pc); }
    m.step();
    if (log.length >= 40) break;
  }
}
console.log(log.join("\n"));
