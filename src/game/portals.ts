import { advance } from "./sound.ts";
import { mem } from "./memory.ts";
import { blit } from "./sprites.ts";
import { drawStream } from "./stream.ts";
import { loadRoom, clearScreenAndHud } from "./room.ts";
import { MainLoopRestart, WinScene } from "./flow.ts";
import { ENERGY } from "./hud.ts";
import { FLAGS, INVULN, RESPAWN, ROOM, ROOM_STRIDE, X, Y } from "./player.ts";
import { HELD } from "./items.ts";
import { updateEnemyList } from "./enemies.ts";

/** $816C: 5 portals, 7 bytes each: room, x, y, new room (0 = the way out), room stride, new x, new y. */
export const PORTALS = 0x816c;
export const PARTY_ENEMY = 0xc35f; // the dancing enemy record of the win scene
export const PARTY_FRAMES = 1000;

/** $818F: touching a portal in its room moves the player to the next level (the held item and the energy bar are lost). */
export function checkPortals(): void {
  for (let i = 0; i < 5; i++) {
    const p = PORTALS + i * 7;
    if (mem[ROOM] !== mem[p]) continue;
    if (((mem[X] - mem[p + 1] - 5) & 0xff) < 0xf7) return;
    if (((mem[Y] - mem[p + 2] - 0x10) & 0xff) < 0xe1) return;
    const room = mem[p + 3];
    if (room === 0) throw new WinScene();
    mem[ROOM] = room;
    mem[ROOM_STRIDE] = mem[p + 4];
    const x = mem[p + 5], y = mem[p + 6];
    mem[X] = x;
    mem[Y] = y;
    mem[RESPAWN] = x;
    mem[RESPAWN + 1] = y;
    mem[0x8c29] = 0xff;
    loadRoom(room);
    mem.copyWithin(0x6700, 0x5800, 0x5b00);
    mem[HELD] = 0xfe;
    mem[ENERGY] = 0;
    mem[FLAGS] = 0;
    blit(0, 2, 0xa0, 0x5081);
    drawStream(0x82ac, 0x13, 0x18, 0);
    throw new MainLoopRestart();
  }
}

const WIN_STREAMS: [number, number, number][] = [
  [0x9cf8, 0x00, 0x00], [0x9cf8, 0x17, 0x00], [0x9a69, 0x0e, 0x05], [0x9a69, 0x0e, 0x13], [0x9fbd, 0x09, 0x06], [0x9fbd, 0x09, 0x14],
  [0x9cfe, 0x01, 0x04], [0x9d1b, 0x01, 0x13], [0x9d3f, 0x14, 0x07], [0x9d5b, 0x15, 0x14], [0x9ef0, 0x00, 0x00], [0x9ef8, 0x00, 0x1e],
  [0x9ede, 0x12, 0x00], [0x9ede, 0x15, 0x00], [0x9ecc, 0x12, 0x1e], [0x9ecc, 0x15, 0x1e],
];

/** $81F5: draw the scenery of the win scene (the cave frame, hills, flowers...). The caller then runs `winPartyStep` PARTY_FRAMES times. */
export function drawWinScreen(): void {
  clearScreenAndHud();
  let c = 0; // C is left at 0 by the screen clear and then carried from stream to stream
  for (const [hl, d, e] of WIN_STREAMS) c = drawStream(hl, d, e, c).c;
  mem.copyWithin(0x6700, 0x5800, 0x5b00);
}

/** One pass of the win-scene loop at $828E: the party enemy dances (the original then waits ~17 ms). */
export function winPartyStep(): void {
  mem[INVULN] = 0x14;
  updateEnemyList(PARTY_ENEMY);
  advance(62395 - 442); // $829B: count $0960 down (the pacing delay), less what the enemy record charge overstates (measured: 110,474 T in all)
}
