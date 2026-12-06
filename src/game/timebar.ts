import { mem } from "./memory.ts";
import { advance } from "./sound.ts";
import { TIME_BAR } from "./costs.ts";
import { FONT, draw, drawCell } from "./stream.ts";
import { GameEnd } from "./flow.ts";
import { FRAME_COUNTER } from "./effects.ts";

export const TIME = 0x8414; // time left: bar length, starts $1C
export const TIME_TILES = 0x8415; // tile ids of the bar
export const TIME_START = 0x1c;

/** $8405: when the low byte of the frame counter is 0 the bar shrinks; at 0 the time is out. */
export function timeLimitTick(): void {
  if (mem[FRAME_COUNTER] !== 0) return;
  mem[TIME]--;
  if (mem[TIME] === 0) throw new GameEnd("time");
  drawTimeBar();
}

/** $8431: draw the time bar (returns the final value of register E, which the prisoner code reuses by accident) on row $16 from column $0C: about half as many cells as the counter, tiles taken in pairs. */
export function drawTimeBar(): number {
  advance(TIME_BAR[mem[TIME]] ?? 0);
  draw.tileBase = 0xd135;
  const d = 0x16, c = 0x43;
  let e = 0x0b;
  let b = mem[TIME];
  let hl = TIME_TILES;
  for (;;) {
    e = (e + 1) & 0xff;
    let a = mem[hl++];
    b = (b - 1) & 0xff;
    if (b === 0) {
      drawCell(a, d, e, c);
      break;
    }
    a = mem[hl++];
    drawCell(a, d, e, c);
    b = (b - 1) & 0xff;
    if (b === 0) break;
  }
  e = (e + 1) & 0xff;
  if (e === 0x1a) return e;
  draw.tileBase = FONT;
  drawCell(0x20, d, e, c);
  return e;
}
