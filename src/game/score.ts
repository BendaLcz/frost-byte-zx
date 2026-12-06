import { mem } from "./memory.ts";
import { FONT, draw, drawCell } from "./stream.ts";
import { lineDown } from "./sprites.ts";

/** $89F2-$89F4: the score as six packed BCD digits (hi, mid, lo). */
export const SCORE = 0x89f2;

function bcdAdd(a: number, b: number, carryIn: number): [number, number] {
  let lo = (a & 15) + (b & 15) + carryIn;
  let hi = (a >> 4) + (b >> 4);
  if (lo > 9) {
    lo -= 10;
    hi++;
  }
  let carry = 0;
  if (hi > 9) {
    hi -= 10;
    carry = 1;
  }
  return [(hi << 4) | lo, carry];
}

/** $89F5: add the BCD amount `hl` (h = hundreds/thousands byte, l = units/tens byte) to the score and redraw it at cell (d, e). */
export function addScore(hl: number, d: number, e: number): void {
  let [v, c] = bcdAdd(mem[SCORE + 2], hl & 0xff, 0);
  mem[SCORE + 2] = v;
  [v, c] = bcdAdd(mem[SCORE + 1], hl >> 8, c);
  mem[SCORE + 1] = v;
  [v] = bcdAdd(mem[SCORE], 0, c);
  mem[SCORE] = v;
  drawScore(d, e);
}

/** $8A0E: draw the six digits at cell (d, e) with a small bar gauge under each (9 - n unfilled, n filled pixel rows). */
export function drawScore(d: number, e: number): void {
  draw.tileBase = FONT;
  let hl = ((((d + 1) & 7) << 5) + e) & 0xff;
  hl |= (((d + 1) & 0x18) | 0x40) + 3 << 8;
  for (let k = 0; k < 6; k++) {
    const byte = mem[SCORE + (k >> 1)];
    const n = k & 1 ? byte & 15 : byte >> 4;
    drawCell(n + 0x30, d, e, 0x47);
    e = (e + 1) & 0xff;
    // $8A8B: gauge
    let p = hl;
    for (let i = 0; i < 9 - n; i++) {
      mem[p] = 0x18;
      p = lineDown(p);
    }
    for (let i = 0; i < n; i++) {
      mem[p] = 0x2c;
      p = lineDown(p);
    }
    hl++;
  }
}
