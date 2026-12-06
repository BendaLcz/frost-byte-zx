import { mem } from "./memory.ts";
import { attrs, blit } from "./sprites.ts";
import { sfx } from "./sound.ts";
import { addScore } from "./score.ts";
import { drawStream } from "./stream.ts";
import { FRAME_COUNTER } from "./effects.ts";
import { ROOM, X, Y } from "./player.ts";
import { TIME, TIME_START, drawTimeBar } from "./timebar.ts";

/** $82BC: 5 prisoners, 6 bytes each: room (bit 7 = rescued), x, y, frame ($24-$27), screen address lo, hi. $FF ends the table. */
export const PRISONERS = 0x82bc;
export const RESCUED = 0x82ed; // number of friends rescued
export const RESCUE_ICON_STREAM = 0x83bd;
export const RESCUE_SCORE = 0x2000;

/** $82DB: mark every prisoner as not rescued and reset the frames. */
export function resetPrisoners(): void {
  for (let i = 0; i < 5; i++) {
    const p = PRISONERS + i * 6;
    mem[p] &= 0x7f;
    mem[p + 3] = 0x24;
  }
}

/** $82EE: animate the prisoner of the current room; touching it rescues it (+$2000, time bar refilled, icon added). */
export function updatePrisoners(): void {
  for (let hl = PRISONERS; mem[hl] !== 0xff; hl += 6) {
    const room = mem[hl];
    if ((room & 0x80) !== 0 || room !== mem[ROOM]) continue;
    let e = mem[hl + 1], d = mem[hl + 2];
    const fp = hl + 3;
    if ((mem[FRAME_COUNTER] & 3) === 0) {
      let f = mem[fp] + 1;
      if (f === 0x28) f = 0x24;
      mem[fp] = f;
    }
    if (((mem[X] - e - 5) & 0xff) >= 0xf7 && ((mem[Y] - d - 0x10) & 0xff) >= 0xe1) {
      mem[fp] = 0;
      mem[hl] |= 0x80;
      sfx.slot3();
      addScore(RESCUE_SCORE, 0x13, 6);
      const n = mem[RESCUED]++;
      drawStream(RESCUE_ICON_STREAM, 0x14, n * 2 + 0x0d, 0x47);
      mem[TIME] = TIME_START;
      // the original does not restore DE after the rescue code, so the erase below happens at the end of the time bar
      e = drawTimeBar();
      d = 0x16;
    }
    const frame = mem[fp];
    const old = mem[fp + 1] | (mem[fp + 2] << 8);
    const nw = blit(frame, e, d, old);
    attrs(frame, e, d);
    mem[fp + 1] = nw & 0xff;
    mem[fp + 2] = nw >> 8;
    return;
  }
}
