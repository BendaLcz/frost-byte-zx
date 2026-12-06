// Collect per-routine T-state costs of main-loop passes in the original with random keys, to fit the port's cost model.
// Output: JSON lines to work/costs.jsonl: {room, routine: T, ...} per pass.
import { boot, frame } from "./machine.mjs";
import { writeFileSync } from "node:fs";
const m = boot();
m.keys.fill(0xff); frame(m, 100);
const snap = m.mem.slice();
let seed = Number(process.env.SEED ?? 5);
const rnd = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 4294967296) * n); };
const marks = { 0x80bf: "ctr", 0x80c2: "input", 0x80c5: "enemies", 0x80c8: "shot", 0x80cb: "items", 0x80ce: "player", 0x80d1: "tick1", 0x80de: "second", 0x80e1: "shot2", 0x80e4: "portals", 0x80e7: "restart", 0x80ea: "time", 0x80ed: "prisoners", 0x80f0: "effects", 0x80f3: "tick2" };
const out = [];
const GAMES = Number(process.env.GAMES ?? 20), PASSES = Number(process.env.PASSES ?? 1500);
for (let g = 0; g < GAMES; g++) {
  m.mem.set(snap); m.mem[0x892e] = 0; m.mem[0x80b6] = 0; m.mem[0x80b7] = 0;
  m.sp = 0; m.pc = 0x8007;
  let started = false;
  for (let n = 0; n < 5e6 && !started; n++) { if (m.pc === 0x9661 || m.pc === 0x973d) { m.pc = m.mem[m.sp] | (m.mem[m.sp + 1] << 8); m.sp += 2; continue; } if (m.pc === 0x80b8 && n > 0) started = true; else m.step(); }
  let hL = false, hR = false, hU = false, hF = false, hD = false;
  for (let i = 0; i < PASSES; i++) {
    if (rnd(6) === 0) { hL = rnd(3) === 0; hR = !hL && rnd(3) !== 0; }
    if (rnd(5) === 0) hU = rnd(3) === 0;
    if (rnd(4) === 0) hF = rnd(3) === 0;
    if (rnd(4) === 0) hD = rnd(2) === 0;
    m.keys.fill(0xff);
    if (hL) m.keys[5] &= ~2; if (hR) m.keys[5] &= ~1; if (hU) m.keys[2] &= ~1; if (hF) m.keys[7] &= ~4; if (hD) m.keys[1] &= ~1;
    const rec = { g, i, room: m.mem[0x8105], jump: 0 };
    let t0 = m.t, ok = false, tickT = 0, inTick = false;
    m.sp = 0; m.pc = 0x80b8;
    let last = m.t;
    for (let n = 0; n < 3e6; n++) {
      const pc = m.pc;
      if (pc === 0x9661 || pc === 0xcc2c || pc === 0xcc0a || pc === 0xcbdb || pc === 0xcbd4) { m.pc = m.mem[m.sp] | (m.mem[m.sp + 1] << 8); m.sp += 2; continue; } // skip pacing/sound: costs are the logic only
      if (n > 0 && pc === 0x80b8) { ok = true; break; }
      if (pc === 0x85b9 || pc === 0x85ad || pc === 0x828e) break;
      const name = marks[pc];
      if (name) { rec[name] = (rec[name] ?? 0) + (m.t - last); last = m.t; }
      m.step();
    }
    if (!ok) break;
    rec.flags = m.mem[0x906c]; rec.pose = m.mem[0x906d];
    out.push(rec);
  }
}
writeFileSync("work/costs.jsonl", out.map((r) => JSON.stringify(r)).join("\n"));
console.log(out.length, "passes");
