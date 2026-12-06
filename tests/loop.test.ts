// Differential test: new game (initGame + start sequence of $8000) and full main-loop passes ($80B8..$80F3, with the
// pacing delay skipped) against the original.
// Run: node --experimental-strip-types tests/loop.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { sound } from "../src/game/sound.ts";
sound.record = false;
import { draw } from "../src/game/stream.ts";
import { input } from "../src/game/input.ts";
import { GameEnd, MainLoopRestart, WinScene } from "../src/game/flow.ts";
import { loopIteration, startGame } from "../src/game/game.ts";
import { drawWinScreen } from "../src/game/portals.ts";
import { FRAME_BASE } from "../src/game/sprites.ts";

const m = boot();
m.keys.fill(0xff);
frame(m, 100);
const snap = m.mem.slice();
resetMemory();

const RANGES: [number, number][] = [
  [0x4000, 0x6a00], [0x8026, 0x806e], [0x80b6, 0x80b8], [0x8105, 0x8106], [0x82ba, 0x82dc], [0x82ed, 0x82ee], [0x83d2, 0x83d5],
  [0x8414, 0x8415], [0x8466, 0x8467], [0x892e, 0x893e], [0x89f2, 0x89f5], [0x8aad, 0x8aae], [0x8b73, 0x8b75], [0x8b89, 0x8bbb],
  [0x8c29, 0x8c31], [0x8d6e, 0x8d80], [0x8f1f, 0x8f20], [0x8f87, 0x8f88], [0x9062, 0x9074], [0x96e9, 0x96eb], [0xc33c, 0xcb0c],
  [0xcb0c, 0xcbd4], [FRAME_BASE, FRAME_BASE + 0x60 * 100],
];
let bad = 0;
function compare(label: string): void {
  for (const [lo, hi] of RANGES) {
    for (let a = lo; a < hi; a++) {
      if (m.mem[a] !== mem[a]) {
        if (bad++ < 15) console.log(`${label}: $${a.toString(16)} ref ${m.mem[a].toString(16)} port ${mem[a].toString(16)}`);
        break;
      }
    }
  }
}
function syncAll(): void {
  mem.set(m.mem.subarray(0x4000, 0xdde0), 0x4000);
  draw.tileBase = m.mem[0x930f] | (m.mem[0x9310] << 8);
  draw.shadowValue = m.mem[0x9302];
}
// Run the original from `from` until pc reaches `stop` again; the pacing delay at $9661 is skipped (a plain return).
function runTo(stop: number, from: number): string {
  m.sp = 0;
  m.pc = from;
  for (let n = 0; n < 40_000_000; n++) {
    if (m.pc === 0x9661) {
      m.pc = m.mem[m.sp] | (m.mem[(m.sp + 1) & 0xffff] << 8);
      m.sp = (m.sp + 2) & 0xffff;
      continue;
    }
    if (m.pc === stop && n > 0) return "ok";
    if (m.pc === 0x85b9) return "lifeforce";
    if (m.pc === 0x85ad) return "time";
    if (m.pc === 0x828e) return "win";
    m.step();
  }
  return "timeout";
}

let seed = Number(process.env.SEED ?? 4242);
const rnd = (n: number): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
};
let frames = 0, games = 0;
const GAMES = Number(process.env.GAMES ?? 12), PASSES = Number(process.env.PASSES ?? 400);
for (let g = 0; g < GAMES && bad < 15; g++) {
  m.mem.set(snap);
  m.mem[0x892e] = 0;
  // scramble what a previous game may have left behind, to check the reset really resets
  if (g > 0) {
    // kill some enemies (x = $FE) the way the game does, record by record
    for (let room = 0; room < 50; room++) {
      for (let p = m.mem[0xc3a4 + room * 2] | (m.mem[0xc3a5 + room * 2] << 8); m.mem[p] !== 0xff; p += 17) if (rnd(4) === 0) m.mem[p] = 0xfe;
    }
    m.mem[0x82bc] |= 0x80;
    m.mem[0xcb0c + rnd(40)] = 0xff;
  }
  m.mem[0x80b6] = 0;
  m.mem[0x80b7] = 0;
  syncAll();
  const r = runTo(0x80b8, 0x8007); // the original from after the title screen to the main loop
  if (r !== "ok") { console.log("start:", r); bad++; break; }
  startGame();
  compare(`game ${g} start`);
  games++;
  let hL = false, hR = false, hU = false, hF = false, hD = false;
  for (let i = 0; i < PASSES && bad < 15; i++) {
    if (rnd(6) === 0) { hL = rnd(3) === 0; hR = !hL && rnd(3) !== 0; }
    if (rnd(5) === 0) hU = rnd(3) === 0;
    if (rnd(4) === 0) hF = rnd(3) === 0;
    if (rnd(4) === 0) hD = rnd(2) === 0;
    m.keys.fill(0xff);
    input.rows.fill(0xff);
    const set = (row: number, bit: number): void => { m.keys[row] &= ~(1 << bit); input.rows[row] &= ~(1 << bit); };
    if (hL) set(5, 1);
    if (hR) set(5, 0);
    if (hU) set(2, 0);
    if (hF) set(7, 2);
    if (hD) set(1, 0);
    input.kempston = 0;
    const ref = runTo(0x80b8, 0x80b8);
    let p = "ok";
    try { loopIteration(); } catch (e) {
      if (e instanceof MainLoopRestart) p = "ok"; // lands at $80B8 like the reference
      else if (e instanceof GameEnd) p = e.reason === "time" ? "time" : "lifeforce";
      else if (e instanceof WinScene) p = "win";
      else if (e instanceof Error && e.message.includes("does not exist")) break;
      else throw e;
    }
    if (ref === "timeout") break;
    if (ref !== p) { bad++; console.log(`game ${g} frame ${i}: ref ${ref} port ${p}`); break; }
    frames++;
    if (ref === "win") drawWinScreen();
    compare(`game ${g} frame ${i}`);
    if (ref !== "ok") break;
  }
}
console.log(bad ? `FAIL: ${bad} mismatches` : `ok: ${games} game starts, ${frames} loop passes identical`);
process.exit(bad ? 1 : 0);
