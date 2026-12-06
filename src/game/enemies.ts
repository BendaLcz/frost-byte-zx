import { mem, rw, ww } from "./memory.ts";
import { attrs, blit } from "./sprites.ts";
import { playerHit, INVULN, POSE, X, Y, ROOM } from "./player.ts";
import { FRAME_COUNTER } from "./effects.ts";
import { advance } from "./sound.ts";

/** $C3A4: one pointer per room to its list of 17-byte enemy records ($FF in the first byte ends the list). */
export const ENEMY_TABLE = 0xc3a4;
export const RECORD_SIZE = 0x11;

// Record layout (offsets from the record start, "ix" in the original):
//  +0 x ($FE = dead, $FF = end of list)   +1 y         +2 dx ($80 = chase the player)   +3/+4 x range
//  +5 x edge mode (0 bounce, else warp)   +6 dy ($80 = chase)   +7/+8 y range   +9 y edge mode
//  +A/+B screen address of the last draw  +C frame   +D/+E frame range (first, end)   +F animation delay (hi = counter, lo = period)
//  +$10 flags: b5 respawns, b6 hurts on touch, b7 can be shot; the low 5 bits count the respawn delay
export const EN = { X: 0, Y: 1, DX: 2, XMIN: 3, XMAX: 4, XMODE: 5, DY: 6, YMIN: 7, YMAX: 8, YMODE: 9, OLD: 0x0a, FRAME: 0x0c, F0: 0x0d, F1: 0x0e, ANIM: 0x0f, FLAGS: 0x10 };

export const roomEnemies = (room: number): number => rw(ENEMY_TABLE + room * 2);

/** $8D7B: move, animate and draw the enemies of the current room; touching one hurts the player. */
export function updateEnemies(): void {
  if (mem[INVULN] !== 0) mem[INVULN]--;
  updateEnemyList(roomEnemies(mem[ROOM]));
}

/** $8D97: the loop of $8D7B for the record list at `ix` (the title screen runs it on its own list). */
export function updateEnemyList(ix: number): void {
  for (; mem[ix] !== 0xff; ix += RECORD_SIZE) {
    let x = mem[ix + EN.X];
    advance(x === 0xfe ? 150 : 690); // T-states of the record loop beyond the sprite drawing (measured)
    if (x === 0xfe) {
      // dead: count the respawn delay in the flag byte's low bits, every 8th frame
      if ((mem[ix + EN.FLAGS] & 0x20) === 0) continue;
      if ((mem[FRAME_COUNTER] & 7) !== 0) continue;
      mem[ix + EN.FLAGS]++;
      if ((mem[ix + EN.FLAGS] & 0x1f) !== 0x1f) continue;
      mem[ix + EN.FLAGS] &= 0xe0;
      x = (((mem[ix + EN.XMAX] - mem[ix + EN.XMIN]) & 0xff) >> 1) + mem[ix + EN.XMIN];
      mem[ix + EN.X] = x & 0xff;
    }
    let e = x;
    let d = mem[ix + EN.Y];
    if ((mem[ix + EN.FLAGS] & 0x40) !== 0 && mem[INVULN] === 0 && (((mem[Y] - d - 0x10) & 0xff) >= 0xe1)) {
      const pose = mem[POSE];
      let a = mem[X];
      if (pose === 5) a = (a + 1) & 0xff;
      a = (a - e - 5) & 0xff;
      if (a >= mem[INVULN + pose]) playerHit(); // $8D6E + pose: per-pose reach table
    }
    // horizontal
    const dx = mem[ix + EN.DX];
    if (dx === 0x80) {
      const px = mem[X];
      if (px !== e) e = px > e ? e + 1 : e - 1;
    } else {
      e = (dx + e) & 0xff;
      if (e === mem[ix + EN.XMIN] || e === mem[ix + EN.XMAX]) {
        const mode = mem[ix + EN.XMODE];
        if (mode === 0) mem[ix + EN.DX] = -dx & 0xff;
        else e = mode & 1 ? mem[ix + EN.XMIN] : mem[ix + EN.XMAX];
      }
    }
    // vertical
    const dy = mem[ix + EN.DY];
    if (dy === 0x80) {
      const py = mem[Y];
      if (py !== d) d = py > d ? d + 1 : d - 1;
    } else {
      d = (dy + d) & 0xff;
      if (d === mem[ix + EN.YMIN] || d === mem[ix + EN.YMAX]) {
        const mode = mem[ix + EN.YMODE];
        if (mode === 0) mem[ix + EN.DY] = -dy & 0xff;
        else d = mode & 1 ? mem[ix + EN.YMIN] : mem[ix + EN.YMAX];
      }
    }
    mem[ix + EN.X] = e;
    mem[ix + EN.Y] = d;
    // animation: high nibble of +F counts down, on underflow the frame advances and the counter reloads from the low nibble
    let a = mem[ix + EN.ANIM];
    if (a >= 0x10) {
      a -= 0x10;
    } else {
      const c = ((a & 0x0f) << 4) + (a & 0x0f);
      let f = (mem[ix + EN.FRAME] + 1) & 0xff;
      if (f === mem[ix + EN.F1]) f = mem[ix + EN.F0];
      mem[ix + EN.FRAME] = f;
      a = c;
    }
    mem[ix + EN.ANIM] = a;
    const frame = mem[ix + EN.FRAME];
    const n = blit(frame, e, d, rw(ix + EN.OLD));
    attrs(frame, e, d);
    ww(ix + EN.OLD, n);
  }
}

/** $836D: new game: bring every killed enemy back (centre of its x range) and clear the respawn counters. */
export function resetEnemies(): void {
  for (let room = 0; room < 50; room++) {
    for (let ix = roomEnemies(room); mem[ix] !== 0xff; ix += RECORD_SIZE) {
      if (mem[ix + EN.X] === 0xfe) {
        mem[ix + EN.X] = (((mem[ix + EN.XMAX] - mem[ix + EN.XMIN]) & 0xff) >> 1) + mem[ix + EN.XMIN] & 0xff;
      }
      if (mem[ix + EN.FLAGS] & 0x20) mem[ix + EN.FLAGS] &= 0xe0;
    }
  }
}
