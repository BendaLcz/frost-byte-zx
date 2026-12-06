import { mem } from "./memory.ts";
import { input } from "./input.ts";
import { attrs, blit } from "./sprites.ts";
import { advance, sfx } from "./sound.ts";
import { drawEnergy, drawLives, ENERGY, LIVES } from "./hud.ts";
import { CONTROL, FLAGS, KEYS, ROOM, X, Y, pressed } from "./player.ts";

/** $CB0C: one entry per room, in room order: either a single $FF (no item) or a 6-byte record
 *  (type = sprite frame, x, y, screen address lo, hi, original type). Type $FE/$FF in a record = taken. */
export const ITEMS = 0xcb0c;
export const HELD = 0x8f1f; // $FE = nothing held; otherwise the item type
export const USE_LATCH = 0x8f87; // use key held (no auto-repeat)
const KEY_DOWN = KEYS + 9; // $8938: the "down" key doubles as "use item"
const HUD_X = 2, HUD_Y = 0xa0, HUD_OLD = 0x5081; // the held-item slot on screen ($A002, $5081)
export const ITEM_TYPES = { SPEED: 0x10, JUMP: 0x11, FALL: 0x12, LIFE: 0x2c, ENERGY: 0x2d };

/** $8F20: put every room's item back (restores the type byte from the copy at +5) and drop the held item. */
export function initItems(): void {
  mem[HELD] = 0xfe;
  let hl = ITEMS;
  for (let i = 0; i < 50; i++) {
    const a = mem[hl++];
    if (a === 0xff) continue;
    mem[hl - 1] = mem[hl + 4];
    hl += 5;
  }
}

/** T-states the original spends walking the item table up to the room's entry (measured: 41 per empty entry, 55 per record, 88 more when this room has one). */
function itemScanCost(room: number, here: boolean): number {
  let hl = ITEMS, t = here ? 88 : 0;
  for (let i = 0; i < room; i++) {
    if (mem[hl] === 0xff) {
      hl += 1;
      t += 41;
    } else {
      hl += 6;
      t += 55;
    }
  }
  return t;
}

/** Start of the current room's entry in the item table (each room has exactly one entry). */
export function roomItem(room: number): number {
  let hl = ITEMS;
  for (let i = 0; i < room; i++) hl += mem[hl] === 0xff ? 1 : 6;
  return hl;
}

/** Effects of using each item ($8F4C.. handlers). Using an item first clears the active power-up bits (flags & $1F). */
function applyItem(type: number): void {
  switch (type) {
    case ITEM_TYPES.LIFE: // $8F4C
      mem[LIVES]++;
      drawLives();
      sfx.slot2();
      break;
    case ITEM_TYPES.SPEED: // $8F57: double speed (second input/move pass per frame)
      mem[FLAGS] |= 0x80;
      sfx.slot1();
      break;
    case ITEM_TYPES.JUMP: // $8F63: higher jump
      mem[FLAGS] |= 0x40;
      sfx.slot1();
      break;
    case ITEM_TYPES.FALL: // $8F6F: survive longer falls
      mem[FLAGS] |= 0x20;
      sfx.slot1();
      break;
    case ITEM_TYPES.ENERGY: // $8F7B: refill the energy bar
      mem[ENERGY] = 0x18;
      drawEnergy();
      sfx.slot1();
      break;
    default:
      throw new Error(`unknown item type ${type.toString(16)}`);
  }
}

/** $8F88: draw the room's item; the "down" key picks it up (swapping with the held item) when touching it, otherwise uses the held item. */
export function updateItems(): void {
  const rec = roomItem(mem[ROOM]);
  const type = mem[rec];
  advance(itemScanCost(mem[ROOM], type < 0xfd));
  if (type < 0xfd) {
    const x = mem[rec + 1], y = mem[rec + 2];
    const n = blit(type, x, y, mem[rec + 3] | (mem[rec + 4] << 8));
    attrs(type, x, y);
    mem[rec + 3] = n & 0xff;
    mem[rec + 4] = n >> 8;
  }
  const down = mem[CONTROL] !== 0 ? (input.kempston & 4) !== 0 : pressed(KEY_DOWN);
  if (!down) {
    mem[USE_LATCH] = 0;
    return;
  }
  if (mem[USE_LATCH] !== 0) return;
  mem[USE_LATCH] = 1;
  if (type < 0xfd) {
    const x = mem[rec + 1], y = mem[rec + 2];
    if (((mem[X] - x - 5) & 0xff) >= 0xf7 && ((mem[Y] - y - 0x10) & 0xff) >= 0xe1) {
      // pick up (and drop what we hold into the room)
      const held = mem[HELD];
      mem[rec] = held;
      mem[HELD] = type;
      if (held === 0xfe) {
        blit(0, x, y, mem[rec + 3] | (mem[rec + 4] << 8));
        attrs(0, x, y);
      }
      blit(type, HUD_X, HUD_Y, HUD_OLD);
      attrs(type, HUD_X, HUD_Y);
      sfx.slot1();
      return;
    }
  }
  const held = mem[HELD];
  if (held === 0xfe) return;
  blit(0, HUD_X, HUD_Y, HUD_OLD);
  attrs(0, HUD_X, HUD_Y);
  mem[HELD] = 0xfe;
  mem[FLAGS] &= 0x1f;
  applyItem(held);
}
