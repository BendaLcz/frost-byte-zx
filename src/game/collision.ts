import { mem } from "./memory.ts";
import { SHADOW } from "./stream.ts";
import { advance } from "./sound.ts";

/**
 * $9631: OR of the shadow cell values ($5B00) under a 24x(16|24)-pixel box whose top-left is at row `d` (pixels) and
 * x-column `e` (4-pixel units). 3 cells wide; 2 cell rows when `d` is a multiple of 8, otherwise 3.
 * 0 = free space; the value of a solid cell identifies its kind (the callers test `& 3` and `== 2`).
 */
export function tileAt(d: number, e: number): number {
  d &= 0xff;
  advance((d & 7) !== 0 ? 283 : 244); // T-states measured in the original
  const rot = ((d << 2) | (d >> 6)) & 0xff;
  let hl = SHADOW + ((rot & 3) << 8) + ((rot & 0xe0) | (e >> 1));
  let a = mem[hl];
  if ((d & 7) !== 0) {
    a |= mem[++hl];
    a |= mem[++hl];
    hl += 0x1e;
    a |= mem[hl];
  }
  a |= mem[++hl];
  a |= mem[++hl];
  hl += 0x1e;
  a |= mem[hl];
  a |= mem[++hl];
  a |= mem[++hl];
  return a;
}
