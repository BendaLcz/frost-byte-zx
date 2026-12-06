import { mem, ww } from "./memory.ts";
import { clearScreenAndHud, loadRoom } from "./room.ts";
import { drawStream, drawText } from "./stream.ts";
import { input, KEY_BUFFER, readKeyboard } from "./input.ts";
import { advance, paceTick, playTune } from "./sound.ts";
import { updateEnemies, updateEnemyList } from "./enemies.ts";
import { updatePrisoners } from "./prisoners.ts";
import { updateItems } from "./items.ts";
import { FRAME_COUNTER } from "./effects.ts";
import { CONTROL, INVULN, KEYS, ROOM, pressed } from "./player.ts";
import { initGame } from "./game.ts";

/**
 * Title screen, key definition menu and demo mode ($867F..$89F1). The original polls the keyboard in busy loops; here every
 * screen is a generator that yields once per poll / pass ("tick") and the host calls next() at the original's pass rate.
 * A generator that returns means "start the game" (the original returns from $867F into the new-game code).
 */
export type Tick = string;

const TITLE_ENEMIES = 0xc33c; // demo enemies shown on the title screen
const TITLE_PASSES = 0x883a; // word: passes left before the demo starts (1000)
const DEMO_ROOM = 0x883c; // next room to show in the demo (0..49)
const DEMO_PASSES = 0x883d; // passes left in the current demo room
const NAMES = 0x8951; // 40 key names, $FF-terminated, in half-row order (5 per row)

/** Run a stream with the leftover attribute register of the previous one, like consecutive calls of $9246. */
function chain(state: { c: number }, hl: number, d: number, e: number, text = false): void {
  const r = text ? drawText(hl, d, e, state.c) : drawStream(hl, d, e, state.c);
  state.c = r.c;
}

/** $89BA: scan the key buffer; returns the first pressed key (buffer address, index row*5+bit, mask) or null. */
export function scanKeys(): { hl: number; d: number; e: number } | null {
  readKeyboard();
  let d = 0;
  for (let i = 0; i < 8; i++) {
    const a = mem[KEY_BUFFER + i];
    if (a === 0xff) {
      d += 5;
      continue;
    }
    let e = 1, v = a;
    while (v & 1) {
      v >>= 1;
      e <<= 1;
      d++;
    }
    return { hl: KEY_BUFFER + i, d, e };
  }
  return null;
}

/** $89DB: wait for a key, remember it, wait until everything is released (with the original's short debounce delays). */
function* waitKey(): Generator<Tick, { hl: number; d: number; e: number }> {
  let k = scanKeys();
  while (!k) {
    yield "wait-press";
    k = scanKeys();
  }
  yield "debounce";
  while (scanKeys()) yield "wait-release";
  yield "key-done";
  return k;
}

/** $8507: the framed screen of the menu and the end screens. */
export function drawFrameScreen(): { c: number } {
  clearScreenAndHud();
  const s = { c: 0x0f };
  chain(s, 0x9cf8, 0x00, 0x00);
  chain(s, 0x9cf8, 0x17, 0x00);
  chain(s, 0x9cfe, 0x01, 0x03);
  chain(s, 0x9d1b, 0x01, 0x12);
  return s;
}

const HINT_LINE = 0x865c; // "K TO DEFINE KEYS" in the title's text stream ($8649), 16 characters
const HINT_KEYS = "K TO DEFINE KEYS";
const HINT_TOUCH = " TAP THE SCREEN ";
/**
 * Host option (not in the original): on touch devices the title's first line reads "TAP THE SCREEN" ("OR FIRE TO START"
 * follows), since there is no key menu without a keyboard. Takes effect the next time the title is drawn.
 */
export function setTitleTouchHint(touch: boolean): void {
  Array.from(touch ? HINT_TOUCH : HINT_KEYS).forEach((ch, i) => (mem[HINT_LINE + i] = ch.charCodeAt(0)));
}

/** $867F up to the tune: draw the title screen. */
export function drawTitle(): void {
  clearScreenAndHud();
  const s = { c: 0x0f };
  chain(s, 0x9c1f, 0x13, 0x0e);
  chain(s, 0x9a69, 0x0b, 0x08);
  chain(s, 0x9c19, 0x17, 0x00);
  chain(s, 0x9a69, 0x0b, 0x10);
  chain(s, 0x9a69, 0x10, 0x08);
  chain(s, 0x9a69, 0x10, 0x10);
  chain(s, 0x9ace, 0x06, 0x0a);
  chain(s, 0x9c86, 0x00, 0x00);
  chain(s, 0x9c54, 0x01, 0x1b);
  chain(s, 0x9c54, 0x01, 0x03);
  chain(s, 0x8649, 0x04, 0x0b, true);
  mem.copyWithin(0x6700, 0x5800, 0x5b00); // $9729
}

/** Is the "start" control pressed ($8714..$8728)? */
const startPressed = (): boolean => (mem[CONTROL] !== 0 ? (input.kempston & 0x10) !== 0 : pressed(KEYS + 12));

/** $867F: title screen. Returns when the player starts a game. */
export function* titleScreen(): Generator<Tick, void> {
  for (;;) {
    drawTitle();
    yield* playTune(input.rows);
    ww(TITLE_PASSES, 1000);
    for (;;) {
      mem[INVULN] = 0x14;
      updateEnemyList(TITLE_ENEMIES);
      advance(83995 + 467); // $86FF: ldir of $0FA0 bytes (the pacing delay) + the rest of the pass (measured: 105,533 T in all)
      yield "title";
      readKeyboard();
      if ((mem[KEY_BUFFER + 6] & 4) === 0) {
        yield* keyMenu();
        break; // back to the top: the title is redrawn
      }
      if (startPressed()) return;
      const n = ((mem[TITLE_PASSES] | (mem[TITLE_PASSES + 1] << 8)) - 1) & 0xffff;
      ww(TITLE_PASSES, n);
      if (n === 0) {
        if (yield* demoMode()) return;
        break;
      }
    }
  }
}

/**
 * $8738: the key definition. Deliberate deviation: the original first asks "KEMPSTON JOYSTICK ?" ($88FF, Y selects the
 * joystick and returns to the title, N goes on); the port skips the question and goes on as after N (keyboard).
 */
export function* keyMenu(): Generator<Tick, void> {
  while (scanKeys()) yield "menu-release";
  const s = drawFrameScreen();
  chain(s, 0x9d3f, 0x14, 0x04);
  chain(s, 0x9d5b, 0x15, 0x0f);
  chain(s, 0x9d5b, 0x15, 0x18);
  // The question is drawn and at once blanked ($8784), with no pass in between, so it is never seen but the drawing state the
  // prompts continue from (and the screen) are exactly what the original has after N.
  chain(s, 0x88ff, 0x0c, 0x02);
  mem[CONTROL] = 0; // $877D: keyboard
  chain(s, 0x8918, 0x0c, 0x02);
  const prompts = [0x88aa, 0x88bb, 0x88cd, 0x88de, 0x88ee];
  let d = 7;
  for (let i = 0; i < 5; i++) {
    chain(s, prompts[i], d, 2);
    const k = yield* waitKey();
    ww(KEYS + i * 3, k.hl);
    mem[KEYS + i * 3 + 2] = k.e;
    // $893E: find the key's name
    let hl = NAMES;
    for (let n = k.d; n > 0; n--) {
      while (mem[hl] !== 0xff) hl++;
      hl++;
    }
    s.c = 0x41;
    chain(s, hl, d, 0x12);
    d += 2;
  }
}

/** $883E: demo mode: all 50 rooms in turn with enemies, items and prisoners moving. Returns true if the game should start (fire on Kempston). */
export function* demoMode(): Generator<Tick, boolean> {
  initGame();
  for (;;) {
    const room = mem[DEMO_ROOM];
    mem[ROOM] = room;
    mem[DEMO_ROOM] = room + 1 === 50 ? 0 : room + 1;
    loadRoom(room);
    mem.copyWithin(0x6700, 0x5800, 0x5b00);
    for (;;) {
      const fc = (mem[FRAME_COUNTER] | (mem[FRAME_COUNTER + 1] << 8)) - 1;
      mem[FRAME_COUNTER] = fc & 0xff;
      mem[FRAME_COUNTER + 1] = (fc >> 8) & 0xff;
      mem[INVULN] = 0x14;
      updateEnemies();
      paceTick();
      updatePrisoners();
      updateItems();
      advance(3370); // the rest of the demo pass beyond the charged primitives (measured: 127,766 T without a room load)
      paceTick();
      yield "demo";
      if (mem[CONTROL] !== 0) {
        if (input.kempston & 0x10) {
          while (input.kempston & 0x10) yield "demo-release"; // $8890: wait for fire to be released, then the title
          return false;
        }
      }
      if (scanKeys()) {
        while (scanKeys()) yield "demo-release";
        return false;
      }
      mem[DEMO_PASSES]--;
      if (mem[DEMO_PASSES] === 0) {
        mem[DEMO_PASSES] = 0x64;
        break;
      }
    }
  }
}
