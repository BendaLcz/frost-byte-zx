import { CELL_SRC, SHADOW, drawStream, draw } from "./stream.ts";
import { mem, ww } from "./memory.ts";
import { advance } from "./sound.ts";
import { ROOM_LOAD } from "./costs.ts";

/** $A006: per room a list of 4-byte entries (x, y, stream lo, stream hi); the first byte of the terminator entry is $FF. */
export const ROOM_LIST = 0xa006;
export const ROOM_COUNT = 50;
/** $DC15: the blank tile every playfield cell points at after a clear. */
export const BLANK_TILE = 0xdc15;

/** $96AD: clear the playfield rows' shadow buffer ($5B00, 576 bytes) and point their cell addresses at the blank tile. */
function clearPlayfieldCells(): void {
  mem.fill(0, SHADOW, SHADOW + 0x240);
  for (let i = 0; i < 0x240; i++) ww(CELL_SRC + i * 2, BLANK_TILE);
}

/** $967E: clear the playfield (cell rows 0-17: pixels, attributes, shadow cells); the HUD rows below stay. */
export function clearPlayfield(): void {
  mem.fill(0, 0x4000, 0x5000); // cell rows 0-15
  for (let line = 0; line < 8; line++) mem.fill(0, 0x5000 + line * 0x100, 0x5040 + line * 0x100); // rows 16-17
  mem.fill(0, 0x5800, 0x5800 + 0x240);
  clearPlayfieldCells();
}

/** $91DA: clear the whole screen and buffers, then colour the HUD border cells. */
export function clearScreenAndHud(): void {
  mem.fill(0, 0x4000, 0x5b00); // pixels and attributes
  mem.fill(0, SHADOW, SHADOW + 0x300);
  for (let i = 0; i < 0x300; i++) ww(CELL_SRC + i * 2, BLANK_TILE);
  let hl = 0x5afc;
  for (let i = 0; i < 4; i++) {
    hl = (hl - 0x1e) & 0xffff;
    mem[hl] = 0x46;
    mem[hl - 1] = 0x46;
    mem[hl - 2] = 0x46;
    hl -= 2;
  }
}

/** Start address of room `room`'s entry list, found like $96EB does. */
export function roomListAddr(room: number): number {
  if (room >= ROOM_COUNT) throw new Error(`room ${room} does not exist`);
  let hl = ROOM_LIST;
  for (let r = 0; r < room; r++) {
    do hl += 4;
    while (mem[hl] !== 0xff);
    hl++;
  }
  return hl;
}

/** $96EB: draw room `room` (the caller has stored it in $8105) after clearing the playfield. */
export function loadRoom(room: number): void {
  let hl = roomListAddr(room);
  advance(ROOM_LOAD[room]); // T-states of $96EB in the original (measured per room)
  clearPlayfield();
  for (;;) {
    const e = mem[hl];
    if (e === 0xff) return;
    const d = mem[hl + 1];
    const stream = mem[hl + 2] | (mem[hl + 3] << 8);
    draw.shadowValue = 0;
    drawStream(stream, d, e, 0x0f);
    hl += 4;
  }
}
