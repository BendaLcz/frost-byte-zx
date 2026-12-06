// Differential test: read_input ($8AAE) + move_player ($9073) against the original, with random key presses in random rooms.
// Run: node --experimental-strip-types tests/player.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { draw } from "../src/game/stream.ts";
import { input } from "../src/game/input.ts";
import { GameEnd, MainLoopRestart } from "../src/game/flow.ts";
import { movePlayer, readInput } from "../src/game/player.ts";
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
  return "timeout"; // e.g. the original scanning for a room that does not exist
}
let seed = 987654321;
const rnd = (n: number): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
};

// Variable ranges and tables the player code reads or writes (the rest of $8000-$99FF is code).
const RANGES: [number, number][] = [
  [0x4000, 0x6a00], [0x8026, 0x806e], [0x8105, 0x8106], [0x83d2, 0x83d5], [0x8466, 0x8467], [0x892e, 0x893e],
  [0x8aad, 0x8aae], [0x8b73, 0x8b75], [0x8b89, 0x8bbb], [0x8c29, 0x8c30], [0x8d6e, 0x8d6f], [0x9062, 0x9074],
  [0x96e9, 0x96eb], [FRAME_BASE, FRAME_BASE + 0x60 * 100],
];

const m = boot();
// Start a real game in the original so every variable has its in-game value.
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
draw.tileBase = 0;

function syncFromRef(): void {
  for (const [lo, hi] of RANGES) mem.set(m.mem.subarray(lo, hi), lo);
  draw.tileBase = m.mem[0x930f] | (m.mem[0x9310] << 8);
}
let bad = 0, steps = 0, aborts = 0, timeouts = 0;
const cover = { jumping: 0, falling: 0, left: 0, right: 0, roomChanges: 0, kempstonSteps: 0, oddX: 0 };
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

for (let seg = 0; seg < 120 && bad < 15; seg++) {
  m.mem.set(snap);
  const kempston = seg % 4 === 3;
  m.mem[0x892e] = kempston ? 0xff : 0;
  const room = seg === 0 ? 7 : rnd(50);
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
  if (seg % 5 === 4) m.mem[0x906c] |= 0x40; // high jump variant
  syncFromRef();
  compare(`seg ${seg} start`);
  let holdL = false, holdR = false, holdU = false;
  for (let i = 0; i < 160 && bad < 15; i++) {
    if (rnd(6) === 0) {
      holdL = rnd(3) === 0;
      holdR = !holdL && rnd(3) !== 0;
    }
    if (rnd(5) === 0) holdU = rnd(2) === 0;
    m.keys.fill(0xff);
    input.rows.fill(0xff);
    const set = (row: number, bit: number): void => {
      m.keys[row] &= ~(1 << bit);
      input.rows[row] &= ~(1 << bit);
    };
    if (holdL) set(5, 1); // O
    if (holdR) set(5, 0); // P
    if (holdU) set(2, 0); // Q
    kemp = kempston ? (holdL ? 2 : 0) | (holdR ? 1 : 0) | (holdU ? 8 : 0) : 0;
    input.kempston = kemp;
    const roomBefore = m.mem[0x8105];
    const r1 = call(m, 0x8aae);
    let r2: Outcome = r1;
    if (r1 === "ok") r2 = call(m, 0x9073);
    if (r2 === "timeout") { timeouts++; break; }
    let p: Outcome = "ok";
    try {
      readInput();
      movePlayer();
    } catch (e) {
      if (e instanceof MainLoopRestart) p = "restart";
      else if (e instanceof GameEnd) p = "lifeforce";
      else if (e instanceof Error && e.message.includes("does not exist")) { timeouts++; break; } // left the 50-room map
      else throw e;
    }
    steps++;
    if (r2 !== p) {
      bad++;
      console.log(`seg ${seg} step ${i}: outcome ref ${r2} port ${p}`);
    }
    if (p !== "ok") aborts++;
    { const f = mem[0x906c]; if (f & 4) cover.jumping++; if (f & 8) cover.falling++; if (f & 1) cover.left++; if (f & 2) cover.right++; if (mem[0x8105] !== roomBefore) cover.roomChanges++; if (kempston) cover.kempstonSteps++; if (mem[0x906e] & 1) cover.oddX++; }
    compare(`seg ${seg} step ${i} (room ${mem[0x8105]})`);
    if (p === "lifeforce") break;
    if (p === "restart") syncFromRef();
  }
}
console.log(bad ? `FAIL: ${bad} mismatches` : `ok: ${steps} player steps identical (${aborts} hits/respawns, ${timeouts} segments ended by leaving the map)`);
console.log("coverage (steps):", JSON.stringify(cover));
process.exit(bad ? 1 : 0);
