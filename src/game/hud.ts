import { mem } from "./memory.ts";
import { blit, lineUp } from "./sprites.ts";

export const LIVES = 0x8466; // $8466
export const ENERGY = 0x83d4; // $83D4: length of the energy bar (0..$18)

/** $8467: redraw the two life icons (frame 1 = full, 0 = erased) from the lives counter. */
export function drawLives(): void {
  let a = mem[LIVES] - 1;
  const zero = a === 0;
  blit(zero ? 0 : 1, 0x38, 0x97, 0x575c);
  if (zero) return;
  a--;
  blit(a === 0 ? 0 : 1, 0x38, 0xa7, 0x579c);
}

/** $83D5: draw the energy bar at $57B8 going up the screen: alternating filled / empty pixel rows. */
export function drawEnergy(): void {
  let hl = 0x57b8;
  const n = mem[ENERGY];
  if (n !== 0) {
    for (let c = 1; c <= n; c++) {
      if (c & 1) {
        mem[hl] = 0x37;
        mem[hl + 1] = 0xfc;
      } else {
        mem[hl] = 0;
        mem[hl + 1] = 0;
      }
      hl = lineUp(hl);
    }
  }
  if (n === 0x18) return;
  mem[hl] = 0;
  mem[hl + 1] = 0;
}
