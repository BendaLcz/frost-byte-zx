// Differential test of the whole gameplay loop ported so far, in the original's order:
// input, enemies, shot, items, player (twice with the speed item), shot, portals, time bar, prisoners, effects.
// The player is dropped next to items, prisoners and portals so pickups, rescues, level changes and the win scene happen.
// Run: node --experimental-strip-types tests/world.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { draw } from "../src/game/stream.ts";
import { input } from "../src/game/input.ts";
import { GameEnd, MainLoopRestart, WinScene } from "../src/game/flow.ts";
import { movePlayer, readInput } from "../src/game/player.ts";
import { updateEnemies } from "../src/game/enemies.ts";
import { playerShot } from "../src/game/shot.ts";
import { updateEffects } from "../src/game/effects.ts";
import { checkPortals, drawWinScreen } from "../src/game/portals.ts";
import { roomItem, updateItems } from "../src/game/items.ts";
import { updatePrisoners } from "../src/game/prisoners.ts";
import { timeLimitTick } from "../src/game/timebar.ts";
import { FRAME_BASE } from "../src/game/sprites.ts";

type Outcome = "ok" | "restart" | "lifeforce" | "time" | "win" | "timeout";
function call(m: any, addr: number): Outcome {
  m.sp = 0xf000;
  m.mem[0xf000] = 0;
  m.mem[0xf001] = 0;
  m.pc = addr;
  for (let n = 0; n < 1_500_000; n++) {
    if (m.pc === 0) return "ok";
    if (m.pc === 0x80b8) return "restart";
    if (m.pc === 0x85b9) return "lifeforce";
    if (m.pc === 0x85ad) return "time";
    if (m.pc === 0x828e) return "win";
    m.step();
  }
  return "timeout";
}
let seed = 777001;
const rnd = (n: number): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
};

const RANGES: [number, number][] = [
  [0x4000, 0x6a00], [0x8026, 0x806e], [0x80b6, 0x80b8], [0x8105, 0x8106], [0x82ba, 0x82dc], [0x82ed, 0x82ee], [0x83d2, 0x83d5],
  [0x8414, 0x8415], [0x8466, 0x8467], [0x892e, 0x893e], [0x89f2, 0x89f5], [0x8aad, 0x8aae], [0x8b73, 0x8b75], [0x8b89, 0x8bbb],
  [0x8c29, 0x8c31], [0x8d6e, 0x8d80], [0x8f1f, 0x8f20], [0x8f87, 0x8f88], [0x9062, 0x9074], [0x96e9, 0x96eb], [0xc33c, 0xcb0c],
  [0xcb0c, 0xcbd4], [FRAME_BASE, FRAME_BASE + 0x60 * 100],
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
let bad = 0, steps = 0;
const cover = { pickups: 0, uses: 0, rescues: 0, portals: 0, wins: 0, timeEnds: 0, timeTicks: 0, hits: 0, lifeItems: 0, speedSteps: 0 };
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

// Interesting places: [room, x, y] of items, prisoners and portals, read from the original's tables.
const places: [number, number, number][] = [];
for (let room = 0; room < 50; room++) {
  const rec = roomItem(room);
  if (mem[rec] !== 0xff) places.push([room, mem[rec + 1], mem[rec + 2]]);
}
for (let i = 0; i < 5; i++) places.push([mem[0x82bc + i * 6] & 0x7f, mem[0x82bd + i * 6], mem[0x82be + i * 6]]);
for (let i = 0; i < 5; i++) places.push([mem[0x816c + i * 7], mem[0x816d + i * 7], mem[0x816e + i * 7]]);

const fns: [string, number, () => void][] = [
  ["input", 0x8aae, readInput], ["enemies", 0x8d7b, updateEnemies], ["shot", 0x8c31, playerShot], ["items", 0x8f88, updateItems],
  ["player", 0x9073, movePlayer],
];

for (let seg = 0; seg < 200 && bad < 15; seg++) {
  m.mem.set(snap);
  const kempston = seg % 6 === 5;
  m.mem[0x892e] = kempston ? 0xff : 0;
  const [room, px, py] = rnd(5) === 0 ? [rnd(50), 2 + rnd(55), 8 + rnd(110)] : places[rnd(places.length)];
  m.mem[0x8105] = room;
  m.mem[0x83d2] = 3;
  m.h = py;
  m.l = px;
  call(m, 0x96eb);
  call(m, 0x9729);
  call(m, 0x8b75);
  m.mem[0x906c] = rnd(4) === 0 ? 0x80 : 0;
  m.mem[0x906d] = 5;
  m.mem[0x906e] = Math.max(1, Math.min(58, px + rnd(5) - 2));
  m.mem[0x906f] = Math.max(8, Math.min(0x76, py + rnd(5) - 2));
  m.mem[0x9070] = 0;
  m.mem[0x9071] = 0x40;
  m.mem[0x9072] = 0;
  m.mem[0x8466] = 5;
  m.mem[0x83d4] = rnd(3) === 0 ? 0 : 0x18;
  m.mem[0x83d3] = 0;
  m.mem[0x8c29] = 0xff;
  m.mem[0x8c30] = 0;
  m.mem[0x8f87] = 0;
  m.mem[0x8f1f] = rnd(3) === 0 ? [0x10, 0x11, 0x12, 0x2c, 0x2d][rnd(5)] : 0xfe; // sometimes already holding an item
  m.mem[0x8414] = rnd(4) === 0 ? 1 + rnd(3) : 0x1c;
  m.mem[0x80b6] = 250 + rnd(5);
  m.mem[0x80b7] = 3;
  syncFromRef();
  compare(`seg ${seg} start`);
  let holdL = false, holdR = false, holdU = false, holdF = false, holdD = false;
  const len = 60 + rnd(200);
  let ended = false;
  for (let i = 0; i < len && bad < 15 && !ended; i++) {
    if (rnd(6) === 0) { holdL = rnd(3) === 0; holdR = !holdL && rnd(3) !== 0; }
    if (rnd(5) === 0) holdU = rnd(3) === 0;
    if (rnd(4) === 0) holdF = rnd(3) === 0;
    if (rnd(4) === 0) holdD = rnd(2) === 0;
    m.keys.fill(0xff);
    input.rows.fill(0xff);
    const set = (row: number, bit: number): void => { m.keys[row] &= ~(1 << bit); input.rows[row] &= ~(1 << bit); };
    if (holdL) set(5, 1);
    if (holdR) set(5, 0);
    if (holdU) set(2, 0);
    if (holdF) set(7, 2);
    if (holdD) set(1, 0);
    kemp = kempston ? (holdL ? 2 : 0) | (holdR ? 1 : 0) | (holdU ? 8 : 0) | (holdF ? 0x10 : 0) | (holdD ? 4 : 0) : 0;
    input.kempston = kemp;
    const fc = (m.mem[0x80b6] | (m.mem[0x80b7] << 8)) - 1;
    m.mem[0x80b6] = mem[0x80b6] = fc & 0xff;
    m.mem[0x80b7] = mem[0x80b7] = (fc >> 8) & 0xff;
    const before = { held: mem[0x8f1f], rescued: mem[0x82ed], room: mem[0x8105], time: mem[0x8414], lives: mem[0x8466], items: mem.slice(0xcb0c, 0xcbd4).join() };
    // the original's order; the speed item adds a second input+move pass after the sound call
    const seq: [string, number, () => void][] = [...fns];
    if (mem[0x906c] & 0x80) { cover.speedSteps++; seq.push(["input2", 0x8aae, readInput], ["player2", 0x9073, movePlayer]); }
    seq.push(["shot2", 0x8c31, playerShot], ["portals", 0x818f, checkPortals], ["time", 0x8405, timeLimitTick], ["prisoners", 0x82ee, updatePrisoners], ["effects", 0x8bd5, updateEffects]);
    let outcome: Outcome = "ok";
    for (const [name, addr, fn] of seq) {
      const r = call(m, addr);
      if (r === "timeout") { outcome = "timeout"; break; }
      let p: Outcome = "ok";
      try { fn(); } catch (e) {
        if (e instanceof MainLoopRestart) p = "restart";
        else if (e instanceof GameEnd) p = e.reason === "time" ? "time" : "lifeforce";
        else if (e instanceof WinScene) p = "win";
        else if (e instanceof Error && e.message.includes("does not exist")) { outcome = "timeout"; break; }
        else throw e;
      }
      if (r !== p) { bad++; console.log(`seg ${seg} step ${i} ${name}: outcome ref ${r} port ${p}`); }
      if (r !== "ok") { outcome = r; if (r === "win") drawWinScreen(); break; }
      if (name === "player" || name === "player2") { /* keep going */ }
    }
    if (outcome === "timeout") break;
    steps++;
    if (mem[0x8f1f] !== before.held) { if (before.held === 0xfe) cover.pickups++; else if (mem[0x8f1f] === 0xfe) cover.uses++; else cover.pickups++; }
    if (mem[0x8466] > before.lives) cover.lifeItems++;
    if (mem[0x82ed] > before.rescued) cover.rescues++;
    if (mem[0x8414] !== before.time) cover.timeTicks++;
    compare(`seg ${seg} step ${i} (room ${mem[0x8105]})`);
    if (outcome === "win") { cover.wins++; compare(`seg ${seg} win screen`); ended = true; }
    else if (outcome === "time") { cover.timeEnds++; ended = true; }
    else if (outcome === "lifeforce") ended = true;
    else if (outcome === "restart") {
      if (mem[0x8105] !== before.room) cover.portals++; else cover.hits++;
      syncFromRef();
    }
  }
}
console.log(bad ? `FAIL: ${bad} mismatches` : `ok: ${steps} frames identical`);
console.log("coverage:", JSON.stringify(cover));
process.exit(bad ? 1 : 0);
