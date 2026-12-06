import { mem } from "./memory.ts";
import { drawStream, drawText } from "./stream.ts";
import { input, readKeyboard } from "./input.ts";
import { attrs, blit } from "./sprites.ts";
import { addScore } from "./score.ts";
import { RESCUED } from "./prisoners.ts";
import { CONTROL } from "./player.ts";
import { drawFrameScreen, scanKeys } from "./title.ts";
import type { Tick } from "./title.ts";
import { drawWinScreen, PARTY_FRAMES, winPartyStep } from "./portals.ts";

export type EndKind = "lifeforce" | "time" | "escaped";
/** Message streams of the three end screens ($8531, $8550, $8567) and where they are printed (row, column). */
const MESSAGES: Record<EndKind, [number, number, number]> = {
  lifeforce: [0x8531, 0x05, 0x09],
  time: [0x8550, 0x05, 0x0b],
  escaped: [0x8567, 0x05, 0x0b],
};

/** $85A1/$85AD/$85B9 -> $85C2: draw an end screen. */
export function drawEndScreen(kind: EndKind): void {
  const s = drawFrameScreen();
  const [hl, d, e] = MESSAGES[kind];
  s.c = drawText(hl, d, e, s.c).c;
  s.c = drawStream(0x9cf8, 0x17, 0x00, s.c).c;
  s.c = drawStream(0x8582, 0x0c, 0x0a, s.c).c; // "YOU RESCUED"
  s.c = drawStream(0x84f3, 0x13, 0x12, s.c).c; // "YOUR SCORE"
  addScore(0, 0x12, 0x12); // adds nothing, draws the score
  mem.copyWithin(0x6700, 0x5800, 0x5b00);
  // one friend sprite per rescue, 7 cells apart... in x units of the sprite blitter
  let n = mem[RESCUED];
  let x = 0x0f;
  while (n-- > 0) {
    blit(1, x, 0x70, 0x4000);
    attrs(1, x, 0x70);
    x += 7;
  }
}

/** $85A1..$8646: an end screen, a pause of about 0.6 s, then fire or any key returns to the start ($8000: the title). */
export function* endScreen(kind: EndKind): Generator<Tick, void> {
  drawEndScreen(kind);
  for (let i = 0; i < 10; i++) yield "end-pause"; // 10 x ldir of $2710 bytes
  for (;;) {
    if (mem[CONTROL] !== 0 && (input.kempston & 0x10)) {
      yield "end-debounce";
      while (input.kempston & 0x10) yield "end-release";
      return;
    }
    readKeyboard();
    if (scanKeys()) {
      yield "end-debounce";
      while (scanKeys()) yield "end-release";
      return;
    }
    yield "end-wait";
  }
}

/** $81F5..$82A9: the win scene: the cave frame and a dancing enemy for 1000 passes, then the "escaped" screen. */
export function* winScene(): Generator<Tick, void> {
  drawWinScreen();
  for (let i = 0; i < PARTY_FRAMES; i++) {
    winPartyStep();
    yield "party";
  }
  yield* endScreen("escaped");
}
