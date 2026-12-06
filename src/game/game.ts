import { mem } from "./memory.ts";
import { clearScreenAndHud, loadRoom } from "./room.ts";
import { drawStream } from "./stream.ts";
import { drawEnergy, drawLives, ENERGY, LIVES } from "./hud.ts";
import { drawTimeBar, timeLimitTick, TIME, TIME_START } from "./timebar.ts";
import { drawScore, SCORE } from "./score.ts";
import { initItems, updateItems } from "./items.ts";
import { resetEnemies, updateEnemies } from "./enemies.ts";
import { resetPrisoners, updatePrisoners, RESCUED } from "./prisoners.ts";
import { clearEffects, FRAME_COUNTER, updateEffects } from "./effects.ts";
import { checkPortals } from "./portals.ts";
import { playerShot } from "./shot.ts";
import { drawPlayer, FLAGS, INVULN, movePlayer, POSE, readInput, RESPAWN, ROOM, ROOM_STRIDE, X, Y } from "./player.ts";
import { input } from "./input.ts";
import { advance, paceTick, sound } from "./sound.ts";
import { GameRestart } from "./flow.ts";

/** $8106: reset the game state and draw the HUD (room 7, five lives, full time, empty energy bar). */
export function initGame(): void {
  clearScreenAndHud();
  mem[SCORE] = mem[SCORE + 1] = mem[SCORE + 2] = 0;
  mem[FLAGS] = 0;
  mem[ROOM] = 7;
  mem[LIVES] = 5;
  mem[ROOM_STRIDE] = 3;
  drawLives();
  mem[TIME] = TIME_START;
  drawTimeBar();
  mem[ENERGY] = 0;
  mem[INVULN] = 0;
  mem[RESCUED] = 0;
  drawEnergy();
  drawStream(0x84a1, 0x12, 0x00, 0x43);
  drawScore(0x13, 0x06);
  drawStream(0x83c9, 0x14, 0x0d, 0x47);
  drawStream(0x82ac, 0x13, 0x18, 0x46);
  initItems();
  resetEnemies();
  resetPrisoners();
  clearEffects();
}

/** $8000 after the title screen: new game, draw room 7 and the standing player at (x $24, y $48). */
export function startGame(): void {
  initGame();
  mem[RESPAWN] = 0x24;
  mem[RESPAWN + 1] = 0x48;
  loadRoom(mem[ROOM]);
  mem.copyWithin(0x6700, 0x5800, 0x5b00);
  mem[X] = 0x24;
  mem[Y] = 0x48;
  mem[POSE] = 1;
  drawPlayer();
}

/** Timing probes: with `marks.on` the elapsed T-states are recorded at the end of every routine of a pass (see tests/cost.test.ts). */
export const marks = { on: false, at: {} as Record<string, number> };
const mark = (name: string): void => {
  if (marks.on) marks.at[name] = sound.t;
};

/**
 * One pass of the main loop ($80B8..$80F3) in the original's order. May throw MainLoopRestart (caller just goes on), GameEnd or
 * WinScene. The sound clock is advanced by what each routine costs in the original, so the sound effects and the two pacing
 * calls ($9661) land where they do there and the elapsed T-states of the pass (`sound.t` afterwards) match: the sprite blitter,
 * attribute painter and collision test charge their own measured costs, `GLUE` is the rest of each routine.
 */
export function loopIteration(): void {
  const fc = (mem[FRAME_COUNTER] | (mem[FRAME_COUNTER + 1] << 8)) - 1;
  mem[FRAME_COUNTER] = fc & 0xff;
  mem[FRAME_COUNTER + 1] = (fc >> 8) & 0xff;
  if (marks.on) marks.at = {};
  advance(GLUE.start);
  advance(GLUE.input);
  readInput();
  mark("input");
  advance(GLUE.enemies);
  updateEnemies();
  mark("enemies");
  advance(GLUE.shot);
  playerShot();
  mark("shot");
  advance(GLUE.items);
  updateItems();
  mark("items");
  advance(GLUE.player);
  movePlayer();
  mark("player");
  paceTick();
  advance(GLUE.tick1);
  mark("tick1");
  if (mem[FLAGS] & 0x80) {
    advance(GLUE.input + GLUE.player);
    readInput();
    movePlayer();
  } else advance(GLUE.noSecond);
  mark("second");
  advance(GLUE.shot);
  playerShot();
  mark("shot2");
  advance(GLUE.portals);
  checkPortals();
  mark("portals");
  advance(GLUE.restart);
  if (restartPressed()) throw new GameRestart(); // $80F6 jumps to $8000
  mark("restart");
  advance(GLUE.time);
  timeLimitTick();
  mark("time");
  advance(GLUE.prisoners);
  updatePrisoners();
  mark("prisoners");
  advance(GLUE.effects);
  updateEffects();
  mark("effects");
  paceTick();
  advance(GLUE.end);
}

/** Routine costs the primitives do not account for (T-states; calibrated against the original with tests/cost.test.ts). */
export const GLUE: Record<string, number> = { start: 0, noSecond: 32, input: 868, enemies: 130, shot: 0, items: 198, player: 636, portals: 302, restart: 50, time: 45, prisoners: 562, effects: 48, tick1: 17, end: 27 };

/** $80F6: Caps Shift + Space (both rows read low) restarts the game. */
function restartPressed(): boolean {
  return (input.rows[0] & 1) === 0 && (input.rows[7] & 1) === 0;
}
