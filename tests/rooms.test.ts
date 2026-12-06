// Differential test: all 50 rooms drawn by the port ($96EB) must match the original running in the Z80 emulator.
// Run: node --experimental-strip-types tests/rooms.test.ts   (needs work/game.bin from `npm run unpack`)
import { boot } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { draw } from "../src/game/stream.ts";
import { ROOM_COUNT, clearScreenAndHud, loadRoom } from "../src/game/room.ts";

function call(m: any, addr: number): void {
  m.sp = 0xf000;
  m.mem[0xf000] = 0;
  m.mem[0xf001] = 0; // return to $0000
  m.pc = addr;
  let n = 0;
  while (m.pc !== 0 && n++ < 5_000_000) m.step();
  if (m.pc !== 0) throw new Error(`routine ${addr.toString(16)} did not return`);
}

const REGIONS: [string, number, number][] = [["screen", 0x4000, 0x5b00], ["shadow", 0x5b00, 0x5e00], ["cellsrc", 0x6100, 0x6700]];
const m = boot();
resetMemory();
draw.tileBase = m.mem[0x930f] | (m.mem[0x9310] << 8);
call(m, 0x91da);
clearScreenAndHud();
let bad = 0;
for (let room = 0; room < ROOM_COUNT; room++) {
  m.mem[0x8105] = room;
  m.h = 0;
  m.l = 0;
  call(m, 0x96eb);
  loadRoom(room);
  for (const [name, lo, hi] of REGIONS) {
    let diffs = 0, first = -1;
    for (let a = lo; a < hi; a++) if (m.mem[a] !== mem[a]) { if (first < 0) first = a; diffs++; }
    if (diffs) { bad++; console.log(`room ${room} ${name}: ${diffs} bytes differ, first at $${first.toString(16)} (ref ${m.mem[first].toString(16)} port ${mem[first].toString(16)})`); }
  }
}
console.log(bad ? `FAIL: ${bad} mismatches` : `ok: ${ROOM_COUNT} rooms identical (pixels, attributes, shadow cells, cell addresses)`);
process.exit(bad ? 1 : 0);
