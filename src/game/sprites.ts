import { mem, rw } from "./memory.ts";
import { CELL_SRC } from "./stream.ts";
import { advance } from "./sound.ts";

/**
 * Sprite blitter, ported literally from $9384 (pixels) and $94DE (attributes).
 *
 * A sprite is 3x3 cells. Frame `f` is 96 bytes at $A59C + f*$60: 16 rows of 6 bytes (3 mask bytes, 3 pixel bytes),
 * x is in units of 4 pixels (odd x shifts the frame one nibble right in place and back afterwards) and y in pixel rows.
 * `blit` first rebuilds the 3x3 cells of the *previous* position from the tile cache ($6100) into the work buffer at
 * $8026, then, row by row, writes that background over the old position and ORs the sprite onto the new one. When the
 * sprite moves down it works bottom-up so rows are never overwritten before they are read.
 */
export const FRAME_BASE = 0xa59c;
export const FRAME_SIZE = 0x60;
export const WORK_BUFFER = 0x8026;
/** $954F: attribute colour painted by `attrs` for each frame (frame 0 = leave the colours alone). */
export const FRAME_COLOUR = 0x954f;
/** $6700: attribute snapshot of the room, used to restore colours under a moved sprite. */
export const ATTR_SNAPSHOT = 0x6700;

/** $94E5: the old-position address given to the last `blit`, used by `attrs`. */
let lastOld = 0x4000;

const col = (a: number, k: number): number => (a & 0xff00) | ((a + k) & 0xff);

/** `inc d` + next-cell-row correction used to step a screen address down one pixel line. */
export function lineDown(a: number): number {
  const d = ((a >> 8) + 1) & 0xff;
  let e = a & 0xff;
  if ((d & 7) !== 0) return (d << 8) | e;
  e += 0x20;
  const carry = e > 0xff;
  e &= 0xff;
  return ((carry ? d : (d - 8) & 0xff) << 8) | e;
}

/** `dec d` + correction: one pixel line up. */
export function lineUp(a: number): number {
  const oldD = a >> 8;
  let d = (oldD - 1) & 0xff;
  let e = a & 0xff;
  if ((oldD & 7) !== 0) return (d << 8) | e;
  const r = e - 0x20;
  e = r & 0xff;
  if (r >= 0) d = (d + 8) & 0xff;
  return (d << 8) | e;
}

/** Screen address of pixel row `y`, byte column `xb` (the HL computed at $93CB). */
export const pixelAddr = (y: number, xb: number): number =>
  ((0x40 | (y & 7) | ((y >> 3) & 0x18)) << 8) | ((((y >> 3) & 7) << 5) | xb) & 0xff;

function shiftFrame(fp: number): void {
  for (let r = 0; r < 16; r++) {
    let a = 0xff;
    for (let g = 0; g < 2; g++) {
      if (g === 1) a = 0;
      for (let k = 0; k < 3; k++) {
        const p = fp + r * 6 + g * 3 + k;
        const m = mem[p];
        const nm = ((a & 0x0f) << 4) | (m >> 4); // rrd
        a = (a & 0xf0) | (m & 0x0f);
        mem[p] = nm;
      }
    }
  }
}

function unshiftFrame(fp: number): void {
  let hl = fp + 0x60;
  for (let r = 0; r < 16; r++) {
    let a = 0;
    for (let g = 0; g < 2; g++) {
      if (g === 1) a = 0xff;
      for (let k = 0; k < 3; k++) {
        hl--;
        const m = mem[hl];
        const nm = ((m & 0x0f) << 4) | (a & 0x0f); // rld
        a = (a & 0xf0) | (m >> 4);
        mem[hl] = nm;
      }
    }
  }
}

function compositeRow(nd: number, fp: number): void {
  const m0 = mem[fp], m1 = mem[fp + 1], m2 = mem[fp + 2];
  mem[nd] = (m0 & mem[nd]) | mem[fp + 3];
  const n1 = col(nd, 1);
  mem[n1] = (mem[n1] & m1) | mem[fp + 4];
  const n2 = col(nd, 2);
  mem[n2] = (mem[n2] & m2) | mem[fp + 5];
}

/** $9384: draw frame at (x, y); `old` is the previous screen address ($4000 = none). Returns the new top-left screen address (BC). */
export function blit(frame: number, x: number, y: number, old: number): number {
  lastOld = old;
  const fp = (FRAME_BASE + frame * FRAME_SIZE) & 0xffff;
  const odd = x & 1;
  if (odd) shiftFrame(fp);
  const newAddr = pixelAddr(y, x >> 1);

  // Rebuild the 3x3 cells under the old position into the work buffer ($8026, 3 bytes per pixel row).
  let ix = CELL_SRC + ((((old >> 8) >> 3) & 3) << 9) + ((old & 0xff) << 1);
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      const src = rw(ix);
      for (let line = 0; line < 8; line++) mem[WORK_BUFFER + (r * 8 + line) * 3 + c] = mem[(src + line) & 0xffff];
      ix += 0x40;
    }
    ix -= 0xc0 - 2;
  }

  const oldLine = (old >> 8) & 7;
  const oldY = ((old & 0xff) >> 2) & 0x38 | oldLine | (((old >> 8) << 3) & 0xc0);
  let buf = WORK_BUFFER + oldLine * 3;
  let nd = newAddr;
  let fpp = fp;
  // T-states (measured in the original): 9204 moving down or drawing fresh, 8845 otherwise, +3511 for the nibble shift of an odd x
  advance((oldY < y ? 9204 : 8845) + (odd ? 3511 : 0));
  if (oldY < y) {
    // moving down: bottom-up
    buf += 0x2f;
    let de = (old & 0xff00) | ((old + 0x42) & 0xff);
    if ((old & 0xff) + 0x42 > 0xff) de = (de + 0x800) & 0xffff;
    nd = (nd & 0xff00) | ((nd + 0x40) & 0xff);
    if ((newAddr & 0xff) + 0x40 > 0xff) nd = (nd + 0x800) & 0xffff;
    fpp = fp + 0x5a;
    for (let i = 0; i < 16; i++) {
      de = lineUp(de);
      mem[de] = mem[buf];
      de = (de - 1) & 0xffff;
      buf--;
      mem[de] = mem[buf];
      de = (de - 1) & 0xffff;
      buf--;
      mem[de] = mem[buf];
      buf--;
      de = col(de, 2);
      nd = lineUp(nd);
      compositeRow(nd, fpp);
      fpp -= 6;
    }
  } else {
    let de = old;
    for (let i = 0; i < 16; i++) {
      mem[de] = mem[buf++];
      de = (de + 1) & 0xffff;
      mem[de] = mem[buf++];
      de = (de + 1) & 0xffff;
      mem[de] = mem[buf++];
      de = col(de, -2);
      de = lineDown(de);
      compositeRow(nd, fpp);
      fpp += 6;
      nd = lineDown(nd);
    }
  }
  if (odd) unshiftFrame(fp);
  return newAddr;
}

/** $94DE: restore the attributes of the old 3x3 cells from the snapshot, then paint the frame's colour on the new cells. */
export function attrs(frame: number, x: number, y: number): void {
  let de = 0x5800 + ((((lastOld >> 8) >> 3) & 3) << 8) + (lastOld & 0xff);
  let hl = de + 0x0f00;
  de &= 0xffff;
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 3; k++) mem[de++ & 0xffff] = mem[hl++ & 0xffff];
    de += 0x1d;
    hl += 0x1d;
  }
  advance(frame === 0 ? 406 : (y & 7) !== 0 ? 669 : 634);
  if (frame === 0) return;
  const colour = mem[FRAME_COLOUR + frame];
  let a = 0x5800 + ((y & 0xf8) << 2) + (x >> 1);
  const put = (): void => {
    mem[a & 0xffff] = colour;
    a = (a & 0xff00) | ((a + 1) & 0xff);
  };
  if ((y & 7) !== 0) {
    put(); put(); mem[a & 0xffff] = colour;
    a = (a + 0x1e) & 0xffff;
  }
  put(); put(); mem[a & 0xffff] = colour;
  a = (a + 0x1e) & 0xffff;
  put(); put(); mem[a & 0xffff] = colour;
}

/** `call $9384; call $94DE` as every caller does. */
export function drawSprite(frame: number, x: number, y: number, old: number): number {
  const n = blit(frame, x, y, old);
  attrs(frame, x, y);
  return n;
}
