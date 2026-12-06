import { mem, rw, ww } from "./memory.ts";
import { input } from "./input.ts";
import { attrs, blit } from "./sprites.ts";
import { advance, sfx } from "./sound.ts";
import { addEffect } from "./effects.ts";
import { drawEnergy, ENERGY } from "./hud.ts";
import { addScore } from "./score.ts";
import { CONTROL, KEYS, LAST_DIR, POSE, ROOM, X, Y } from "./player.ts";
import { EN, RECORD_SIZE, roomEnemies } from "./enemies.ts";

export const SHOT = 0x8c29; // x ($FF = no shot), y
export const SHOT_VEL = 0x8c2b; // dx (signed), dy (upwards, positive)
export const SHOT_OLD = 0x8c2d; // screen address of the last draw
export const FIRE_LATCH = 0x8c30; // fire key held (no auto-repeat)
export const AMMO = 0x83d3; // 16-bit: the high byte is the energy bar length ($83D4); a shot costs $80
export const SHOT_FRAME = 0x1a;
const KEY_FIRE = KEYS + 12; // $893B
/** $CADC: kill scores, 3 bytes per enemy type: type, BCD lo, BCD hi. */
export const KILL_SCORES = 0xcadc;

const fireKey = (): boolean => (mem[KEY_FIRE + 2] & mem[rw(KEY_FIRE)]) === 0;

/** $8D51: award the score for killing an enemy of `type` and redraw the score at row $13, column 6. */
export function enemyScore(type: number): void {
  let hl = KILL_SCORES;
  while (mem[hl] !== type) hl += 3;
  addScore(mem[hl + 1] | (mem[hl + 2] << 8), 0x13, 6);
}

/** $8CBF: erase the shot. */
function endShot(e: number, d: number): void {
  blit(0, e, d, rw(SHOT_OLD));
  attrs(0, e, d);
  mem[SHOT] = 0xff;
}

/** $8C31: fire (consumes ammo) and move the shot; it kills killable enemies it touches. */
export function playerShot(): void {
  let e = mem[SHOT], d = mem[SHOT + 1];
  if (e === 0xff) {
    if (mem[ENERGY] === 0) {
      advance(86); // measured T-states of the paths (beyond the sprite/HUD primitives)
      return;
    }
    const fire = mem[CONTROL] !== 0 ? (input.kempston & 0x10) !== 0 : fireKey();
    if (!fire) {
      mem[FIRE_LATCH] = 0;
      advance(179);
      return;
    }
    if (mem[FIRE_LATCH] !== 0) {
      advance(185);
      return;
    }
    mem[FIRE_LATCH] = 1;
    advance(1840); // mean of the start path (varies 400..3500 with the energy bar redraw and the early exits)
    sfx.shoot();
    const before = mem[ENERGY];
    ww(AMMO, (rw(AMMO) + 0xff80) & 0xffff);
    if (mem[ENERGY] !== before) drawEnergy();
    e = mem[X];
    d = mem[Y];
    const pose = mem[POSE];
    let dx = 0, dy = 0;
    if (pose < 4 || (pose >= 7 && pose < 9)) {
      dx = mem[LAST_DIR];
      if (dx === 1) {
        e = (e + 5) & 0xff;
        if (e >= 0x3c) return;
      } else {
        if (e < 5) return;
        e -= 5;
      }
    } else {
      if (d < 0x10) return;
      d -= 0x10;
      dy = 4;
    }
    mem[SHOT] = e;
    mem[SHOT + 1] = d;
    mem[SHOT_VEL] = dx;
    mem[SHOT_VEL + 1] = dy;
    return;
  }
  const dx = mem[SHOT_VEL], dy = mem[SHOT_VEL + 1];
  if (d - dy < 0) return endShot(e, d);
  d -= dy;
  const nx = (e + dx) & 0xff;
  if (nx === 0xff || nx === 0x3c) return endShot(e, d);
  e = nx;
  mem[SHOT] = e;
  mem[SHOT + 1] = d;
  advance(406); // moving shot: path cost (measured) plus 120 per live / 75 per dead enemy record tested
  for (let ix = roomEnemies(mem[ROOM]); mem[ix] !== 0xff; ix += RECORD_SIZE) {
    const ex = mem[ix + EN.X];
    advance(ex === 0xfe ? 75 : 120);
    if (ex === 0xfe) continue;
    if (((ex - e - 5) & 0xff) < 0xf7) continue;
    if (((mem[ix + EN.Y] - d - 0x10) & 0xff) < 0xe1) continue;
    if (mem[ix + EN.FLAGS] & 0x80) {
      mem[ix + EN.X] = 0xfe;
      addEffect(mem[ix + EN.Y], ex);
      enemyScore(mem[ix + EN.F0]);
    } else {
      addEffect(mem[ix + EN.Y], ex);
    }
    return endShot(e, d);
  }
  const n = blit(SHOT_FRAME, e, d, rw(SHOT_OLD));
  attrs(SHOT_FRAME, e, d);
  ww(SHOT_OLD, n);
}
