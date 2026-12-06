import { mem, rw, ww } from "./memory.ts";
import { input, readKeyboard } from "./input.ts";
import { tileAt } from "./collision.ts";
import { attrs, blit } from "./sprites.ts";
import { advance, sfx } from "./sound.ts";
import { SNAPSHOT } from "./costs.ts";
import { GameEnd, MainLoopRestart } from "./flow.ts";
import { addEffect, clearEffects } from "./effects.ts";
import { drawEnergy, drawLives, ENERGY, LIVES } from "./hud.ts";
import { loadRoom } from "./room.ts";

// Addresses of the original's player variables.
export const FLAGS = 0x906c; // b0 left, b1 right, b2 jumping, b3 falling, b5 long fall counter, b6 high jump
export const POSE = 0x906d; // pose / sprite frame (5 = standing)
export const X = 0x906e; // x in 4-pixel units, 0..59
export const Y = 0x906f; // y in pixel rows, 0..$7F within the room
export const OLD_ADDR = 0x9070; // screen address of the previous sprite draw
export const STEP_FLAG = 0x9072;
export const ROOM = 0x8105;
export const ROOM_STRIDE = 0x83d2;
export const RESPAWN = 0x96e9; // x, y (word) of the room's entry / respawn point
export const FALL_COUNTER = 0x8aad;
export const TILE_BELOW = 0x8b73;
export const JUMP_COUNTER = 0x8b74;
export const LAST_DIR = 0x8c2f; // $FF last moved left, $01 right
export const INVULN = 0x8d6e;
export const CONTROL = 0x892e; // 0 keyboard, non-zero Kempston
export const KEYS = 0x892f; // 5 x (address lo, hi, mask): left, right, up, down, fire
const KEY_LEFT = 0x892f, KEY_RIGHT = 0x8932, KEY_UP = 0x8935;

/** Is the key described by the (address, mask) pair at `entry` pressed? The original tests `mask & (address)` == 0. */
export const pressed = (entry: number): boolean => (mem[entry + 2] & mem[rw(entry)]) === 0;

/** $8AAE: read the controls into the flags, and start a jump or a fall. */
export function readInput(): void {
  let c = mem[FLAGS];
  if (mem[CONTROL] !== 0) {
    const l = input.kempston;
    c &= ~1;
    if (l & 2) { mem[LAST_DIR] = 0xff; c |= 1; }
    c &= ~2;
    if (l & 1) { mem[LAST_DIR] = 1; c |= 2; }
  } else {
    readKeyboard();
    c &= ~1;
    if (pressed(KEY_LEFT)) { mem[LAST_DIR] = 0xff; c |= 1; }
    c &= ~2;
    if (pressed(KEY_RIGHT)) { mem[LAST_DIR] = 1; c |= 2; }
  }
  mem[FLAGS] = c;
  if (c & 0x0c) return; // already jumping or falling
  const x = mem[X], y = mem[Y];
  const below = tileAt((y + 4) & 0xff, x);
  mem[TILE_BELOW] = below;
  if (below === 0) {
    mem[FLAGS] |= 8; // nothing under the feet: fall
    mem[FALL_COUNTER] = (mem[FLAGS] & 0x20) === 0 ? 0x24 : 0x24 + 0x1a;
    return;
  }
  if (mem[CONTROL] !== 0) {
    if ((input.kempston & 8) === 0) return;
  } else {
    if (tileAt((y - 1) & 0xff, x) !== 0) return; // head room needed
    if (!pressed(KEY_UP)) return;
  }
  // start a jump
  mem[FLAGS] = (mem[FLAGS] | 4) & ~8;
  let a = below === 2 ? 0x24 : 0x12;
  if (mem[FLAGS] & 0x40) a += 0x12;
  mem[JUMP_COUNTER] = a & 0xff;
  mem[POSE] = 0x0c;
  sfx.jump();
}

/** $8EC8: the player is hit: lose a life, respawn at the room's entry point. Never returns normally. */
export function playerHit(): never {
  mem[INVULN] = 0x14;
  mem[LIVES]--;
  if (mem[LIVES] === 0) throw new GameEnd("lifeforce");
  drawLives();
  addEffect(mem[Y], mem[X]);
  const x = mem[RESPAWN], y = mem[RESPAWN + 1];
  mem[X] = x;
  mem[Y] = y;
  const n = blit(0, x, y, rw(OLD_ADDR));
  attrs(0, x, y);
  ww(OLD_ADDR, n);
  const mask = y === 0 || x === 0 || x === 0x3b ? 0xe0 : 0xe8;
  mem[FLAGS] &= mask;
  mem[POSE] = 5;
  mem[ENERGY] = 0x18;
  drawEnergy();
  throw new MainLoopRestart();
}

/** $9073: walk / jump / fall, collision, room changes at the edges, and draw the player. */
export function movePlayer(): void {
  let x = mem[X], y = mem[Y];
  let b = 0, c = 0, aprime = 0;
  type Label = "9148" | "9111" | "9116" | "9137" | "90BF" | "9179";
  let go: Label;
  const flags = mem[FLAGS];
  const pose = mem[POSE];
  if ((flags & 0x1f) === 0) {
    aprime = pose;
    if (pose === 5 || pose === 1) go = "9148";
    else if (pose === 2) go = "9116";
    else if (pose === 8) go = "9137";
    else if (pose < 5) go = "9137";
    else go = "9116";
  } else if (flags & 4) {
    if (pose === 0x0c) { aprime = 9; go = "9148"; }
    else if (pose === 5) go = "90BF";
    else if (((pose + 1) & 0xff) === 0x0c) go = "90BF";
    else { aprime = (pose + 1) & 0xff; go = "9148"; }
  } else if (flags & 8) {
    // falling
    b = 4;
    aprime = pose;
    const t = tileAt((y + 4) & 0xff, x);
    if (t === 0) {
      const f = mem[FALL_COUNTER];
      if (f !== 0) mem[FALL_COUNTER] = f - 1;
      go = "9111";
    } else {
      b = 0;
      if ((t & 3) === 0 && mem[FALL_COUNTER] === 0) playerHit();
      mem[FLAGS] &= ~8;
      go = "9179";
    }
  } else {
    go = "9111";
  }
  if (go === "90BF") {
    aprime = 5;
    b = 0xfc;
    const t = tileAt((y - 4) & 0xff, x);
    go = "9148";
    if (t === 0) {
      mem[JUMP_COUNTER] = (mem[JUMP_COUNTER] - 1) & 0xff;
      if (mem[JUMP_COUNTER] === 0) { b = 0; mem[FLAGS] &= ~4; go = "9111"; }
    } else {
      b = 0;
      mem[FLAGS] &= ~4;
      go = "9111";
    }
  }
  if (go === "9111") {
    if (mem[FLAGS] & 1) go = "9116";
    else if (mem[FLAGS] & 2) go = "9137";
    else go = "9148";
  }
  if (go === "9116") {
    const p = mem[POSE];
    c = -mem[0x9062 + p] & 0xff;
    aprime = ((p - 2) & 7) + 1;
    go = "9148";
  } else if (go === "9137") {
    const p = mem[POSE];
    c = mem[0x9063 + p];
    aprime = (p & 7) + 1;
    go = "9148";
  }
  if (go === "9148") {
    let e = (x + c) & 0xff;
    if (e === 0xff || e === 0x3c) {
      changeRoom(e === 0xff ? -1 : 1, e === 0xff ? 0x3b : 0, y);
      return;
    }
    if (tileAt(y, e) !== 0) e = x;
    let d = (y + b) & 0xff;
    if (d === 0) { changeRoom(-(mem[ROOM_STRIDE]), x, 0x80); return; }
    if (d >= 0x80) { changeRoom(mem[ROOM_STRIDE], x, 0); return; }
    if (tileAt(d, e) !== 0) d = y;
    mem[POSE] = aprime;
    mem[X] = e;
    mem[Y] = d;
  }
  drawPlayer();
}

/** $91C1: move to the neighbouring room, entering at (x, y); the player is shown standing. */
function changeRoom(delta: number, x: number, y: number): void {
  mem[ROOM] = (mem[ROOM] + delta) & 0xff;
  mem[RESPAWN] = x;
  mem[RESPAWN + 1] = y;
  mem[0x8c29] = 0xff; // projectile off
  loadRoom(mem[ROOM]);
  mem.copyWithin(0x6700, 0x5800, 0x5b00); // $9729
  advance(SNAPSHOT);
  clearEffects();
  mem[POSE] = 5;
  mem[X] = x;
  mem[Y] = y;
  drawPlayer();
}

/** $9179: draw the player sprite and trigger the step noise on the first frame-1 pose. */
export function drawPlayer(): void {
  const frame = mem[POSE];
  const n = blit(frame, mem[X], mem[Y], rw(OLD_ADDR));
  attrs(frame, mem[X], mem[Y]);
  ww(OLD_ADDR, n);
  if (frame !== 1) {
    mem[STEP_FLAG] = 0;
    return;
  }
  if (mem[STEP_FLAG] !== 0) return;
  mem[STEP_FLAG] = 1;
  sfx.step();
}
