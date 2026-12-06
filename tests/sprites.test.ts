// Differential test: the sprite blitter ($9384 + $94DE) against the original in the emulator, over random moves.
// Run: node --experimental-strip-types tests/sprites.test.ts
import { boot } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { draw } from "../src/game/stream.ts";
import { clearScreenAndHud, loadRoom } from "../src/game/room.ts";
import { blit, attrs, FRAME_BASE } from "../src/game/sprites.ts";

function call(m: any, addr: number): void {
  m.sp = 0xf000; m.mem[0xf000] = 0; m.mem[0xf001] = 0; m.pc = addr;
  let n = 0;
  while (m.pc !== 0 && n++ < 5_000_000) m.step();
  if (m.pc !== 0) throw new Error(`routine ${addr.toString(16)} did not return`);
}
let seed = 12345;
const rnd = (n: number): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 4294967296) * n); };

const REGIONS: [string, number, number][] = [["screen+attrs", 0x4000, 0x5b00], ["shadow", 0x5b00, 0x5e00], ["cells", 0x6100, 0x6700], ["snapshot", 0x6700, 0x6a00],
  ["work buffer", 0x8026, 0x806e], ["frames", FRAME_BASE, FRAME_BASE + 0x60 * 100]];
const m = boot();
resetMemory();
draw.tileBase = m.mem[0x930f] | (m.mem[0x9310] << 8);
let bad = 0, steps = 0;
function sync(room: number): void {
  m.mem[0x8105] = room; m.h = 0; m.l = 0;
  call(m, 0x91da); call(m, 0x96eb); call(m, 0x9729); // clear, draw room, attribute snapshot
  clearScreenAndHud(); loadRoom(room); mem.copyWithin(0x6700, 0x5800, 0x5b00);
}
function compare(label: string): void {
  for (const [name, lo, hi] of REGIONS) {
    let diffs = 0, first = -1;
    for (let a = lo; a < hi; a++) if (m.mem[a] !== mem[a]) { if (first < 0) first = a; diffs++; }
    if (diffs && bad++ < 12) console.log(`${label} ${name}: ${diffs} differ, first $${first.toString(16)} ref ${m.mem[first].toString(16)} port ${mem[first].toString(16)}`);
  }
}
for (let room = 0; room < 50; room += 3) {
  sync(room);
  compare(`room ${room} start`);
  let x = rnd(58), y = rnd(170), old = 0x4000;
  for (let i = 0; i < 60; i++) {
    const frame = rnd(10) === 0 ? 0 : rnd(79) /* the colour table $954F has 79 entries */;
    if (rnd(4) !== 0) { x = Math.max(0, Math.min(59, x + rnd(5) - 2)); y = Math.max(0, Math.min(175, y + rnd(9) - 4)); } else { x = rnd(60); y = rnd(176); }
    if (rnd(15) === 0) old = 0x4000;
    // reference: call $9384, then $94DE with the same A/DE
    m.a = frame; m.d = y; m.e = x; m.b = old >> 8; m.c = old & 255;
    call(m, 0x9384);
    const refNew = m.bc;
    m.a = frame; m.d = y; m.e = x; m.b = refNew >> 8; m.c = refNew & 255;
    call(m, 0x94de);
    const portNew = blit(frame, x, y, old);
    attrs(frame, x, y);
    steps++;
    if (refNew !== portNew) { bad++; console.log(`room ${room} step ${i}: BC ref ${refNew.toString(16)} port ${portNew.toString(16)} (f${frame} x${x} y${y} old ${old.toString(16)})`); }
    compare(`room ${room} step ${i} (f${frame} x${x} y${y} old ${old.toString(16)})`);
    old = refNew;
    if (bad > 12) break;
  }
  if (bad > 12) break;
}
console.log(bad ? `FAIL: ${bad} mismatches` : `ok: ${steps} sprite draws identical (screen, attributes, work buffer, sprite data)`);
process.exit(bad ? 1 : 0);
