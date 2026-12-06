// Differential test: enemies ($8D7B), projectile ($8C31), kill scoring and effects ($8BD5), run together with the player
// routines in the original's main-loop order, with random keys in random rooms.
// Run: node --experimental-strip-types tests/enemies.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { draw } from "../src/game/stream.ts";
import { input } from "../src/game/input.ts";
import { GameEnd, MainLoopRestart } from "../src/game/flow.ts";
import { movePlayer, readInput } from "../src/game/player.ts";
import { updateEnemies } from "../src/game/enemies.ts";
import { playerShot } from "../src/game/shot.ts";
import { updateEffects } from "../src/game/effects.ts";
import { FRAME_BASE } from "../src/game/sprites.ts";

type Outcome = "ok" | "restart" | "lifeforce" | "timeout";
function call(m: any, addr: number): Outcome {
  m.sp = 0xf000;
  m.mem[0xf000] = 0;
  m.mem[0xf001] = 0;
  m.pc = addr;
  for (let n = 0; n < 1_500_000; n++) {
    if (m.pc === 0) return "ok";
    if (m.pc === 0x80b8) return "restart";
    if (m.pc === 0x85b9) return "lifeforce";
    m.step();
  }
  return "timeout";
}
let seed = 20240607;
const rnd = (n: number): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
};

const RANGES: [number, number][] = [
  [0x4000, 0x6a00], [0x8026, 0x806e], [0x80b6, 0x80b8], [0x8105, 0x8106], [0x83d2, 0x83d5], [0x8466, 0x8467], [0x892e, 0x893e],
  [0x89f2, 0x89f5], [0x8aad, 0x8aae], [0x8b73, 0x8b75], [0x8b89, 0x8bbb], [0x8c29, 0x8c31], [0x8d6e, 0x8d80], [0x9062, 0x9074],
  [0x96e9, 0x96eb], [0xc33c, 0xcb0c], [0xcadc, 0xcb0c], [FRAME_BASE, FRAME_BASE + 0x60 * 100],
];

const m = boot();
m.keys.fill(0xff);
frame(m, 100);
m.keys[7] &= ~4;
frame(m, 60);
m.keys.fill(0xff);
frame(m, 10);
const snap = m.mem.slice();
let kemp = 0;
m.portIn = (p: number) => ((p & 0xff) === 0x1f ? kemp : undefined);
resetMemory();

function syncFromRef(): void {
  for (const [lo, hi] of RANGES) mem.set(m.mem.subarray(lo, hi), lo);
  draw.tileBase = m.mem[0x930f] | (m.mem[0x9310] << 8);
  draw.shadowValue = m.mem[0x9302];
}
let bad = 0, steps = 0, restarts = 0, timeouts = 0;
const cover = { shots: 0, kills: 0, hits: 0, respawns: 0, effects: 0, scoreChanges: 0, kempst: 0 };
function compare(label: string): void {
  for (const [lo, hi] of RANGES) {
    for (let a = lo; a < hi; a++) {
      if (m.mem[a] !== mem[a]) {
        if (bad++ < 15) console.log(`${label}: $${a.toString(16)} ref ${m.mem[a].toString(16)} port ${mem[a].toString(16)}`);
        break;
      }
    }
  }
  const tb = m.mem[0x930f] | (m.mem[0x9310] << 8);
  if (tb !== draw.tileBase || m.mem[0x9302] !== draw.shadowValue) {
    if (bad++ < 15) console.log(`${label}: draw state ref base ${tb.toString(16)} shadow ${m.mem[0x9302]} port ${draw.tileBase.toString(16)} ${draw.shadowValue}`);
  }
}
const countDead = (): number => { let n = 0; for (let a = 0xc3a4 + 100; a < 0xcadc; a++) if (mem[a] === 0xfe) n++; return n; };

for (let seg = 0; seg < 160 && bad < 15; seg++) {
  m.mem.set(snap);
  const kempston = seg % 5 === 4;
  m.mem[0x892e] = kempston ? 0xff : 0;
  const room = rnd(50);
  m.mem[0x8105] = room;
  m.mem[0x83d2] = 3;
  m.h = 0x48;
  m.l = 0x24;
  call(m, 0x96eb);
  call(m, 0x9729);
  call(m, 0x8b75);
  m.mem[0x906c] = 0;
  m.mem[0x906d] = 5;
  m.mem[0x906e] = 2 + rnd(55);
  m.mem[0x906f] = 8 + rnd(110);
  m.mem[0x9070] = 0;
  m.mem[0x9071] = 0x40;
  m.mem[0x9072] = 0;
  m.mem[0x8466] = 5;
  m.mem[0x83d4] = 0x18;
  m.mem[0x83d3] = 0;
  m.mem[0x8c29] = 0xff;
  m.mem[0x8c30] = 0;
  m.mem[0x80b6] = rnd(256);
  m.mem[0x80b7] = 3;
  syncFromRef();
  compare(`seg ${seg} start`);
  let holdL = false, holdR = false, holdU = false, holdF = false;
  const len = seg % 4 === 0 ? 700 : 160;
  for (let i = 0; i < len && bad < 15; i++) {
    if (rnd(6) === 0) { holdL = rnd(3) === 0; holdR = !holdL && rnd(3) !== 0; }
    if (rnd(5) === 0) holdU = rnd(3) === 0;
    if (rnd(3) === 0) holdF = rnd(2) === 0;
    m.keys.fill(0xff);
    input.rows.fill(0xff);
    const set = (row: number, bit: number): void => { m.keys[row] &= ~(1 << bit); input.rows[row] &= ~(1 << bit); };
    if (holdL) set(5, 1);
    if (holdR) set(5, 0);
    if (holdU) set(2, 0);
    if (holdF) set(7, 2);
    kemp = kempston ? (holdL ? 2 : 0) | (holdR ? 1 : 0) | (holdU ? 8 : 0) | (holdF ? 0x10 : 0) : 0;
    input.kempston = kemp;
    // top of the main loop: decrement the frame counter, then the routines in the original's order (items etc. not ported yet)
    const fc = (m.mem[0x80b6] | (m.mem[0x80b7] << 8)) - 1;
    m.mem[0x80b6] = mem[0x80b6] = fc & 0xff;
    m.mem[0x80b7] = mem[0x80b7] = (fc >> 8) & 0xff;
    const deadBefore = countDead();
    const scoreBefore = (mem[0x89f2] << 16) | (mem[0x89f3] << 8) | mem[0x89f4];
    const shotBefore = mem[0x8c29];
    const portFns: (() => void)[] = [readInput, updateEnemies, playerShot, movePlayer, playerShot, updateEffects];
    const refAddrs = [0x8aae, 0x8d7b, 0x8c31, 0x9073, 0x8c31, 0x8bd5];
    let outcome: Outcome = "ok", portOutcome: Outcome = "ok";
    for (let k = 0; k < refAddrs.length; k++) {
      const r = call(m, refAddrs[k]);
      let p: Outcome = "ok";
      if (r === "timeout") { outcome = "timeout"; break; }
      try { portFns[k](); } catch (e) {
        if (e instanceof MainLoopRestart) p = "restart";
        else if (e instanceof GameEnd) p = "lifeforce";
        else if (e instanceof Error && e.message.includes("does not exist")) { outcome = "timeout"; break; }
        else throw e;
      }
      if (r !== p) { bad++; console.log(`seg ${seg} step ${i} fn ${k}: outcome ref ${r} port ${p}`); }
      if (r !== "ok") { outcome = r; portOutcome = p; break; }
    }
    void portOutcome;
    if (outcome === "timeout") { timeouts++; break; }
    steps++;
    if (mem[0x8c29] !== 0xff && shotBefore === 0xff) cover.shots++;
    const dead = countDead();
    if (dead > deadBefore) cover.kills++;
    if (dead < deadBefore) cover.respawns++;
    const scoreAfter = (mem[0x89f2] << 16) | (mem[0x89f3] << 8) | mem[0x89f4];
    if (scoreAfter !== scoreBefore) cover.scoreChanges++;
    if (kempston) cover.kempst++;
    for (let k = 0; k < 10; k++) if (mem[0x8b89 + k * 5] !== 0xff) { cover.effects++; break; }
    compare(`seg ${seg} step ${i} (room ${mem[0x8105]})`);
    if (outcome === "lifeforce") break;
    if (outcome === "restart") { restarts++; cover.hits++; syncFromRef(); }
  }
}
console.log(bad ? `FAIL: ${bad} mismatches` : `ok: ${steps} frames identical (${restarts} hits, ${timeouts} segments ended by leaving the map)`);
console.log("coverage:", JSON.stringify(cover));
process.exit(bad ? 1 : 0);
