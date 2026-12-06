// Timing model test: the T-states the port charges for every main-loop pass (sprite blits, collision tests, sounds, pacing calls and the
// per-routine GLUE) against the T-states the original really takes, per routine and per pass, with random keys in random games.
// CAL=1 sets GLUE to zero and prints the mean error per routine, i.e. the values GLUE should have.
// Run: node --experimental-strip-types tests/cost.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { draw } from "../src/game/stream.ts";
import { input } from "../src/game/input.ts";
import { GameEnd, MainLoopRestart, WinScene } from "../src/game/flow.ts";
import { GLUE, loopIteration, marks, startGame } from "../src/game/game.ts";
import { roomItem } from "../src/game/items.ts";
import { flush, installSound, sound } from "../src/game/sound.ts";

const CAL = process.env.CAL === "1";
const m = boot();
m.keys.fill(0xff);
frame(m, 100);
const snap = m.mem.slice();
resetMemory();
installSound();
sound.record = false;
if (CAL) for (const k in GLUE) GLUE[k] = 0;

function syncAll(): void {
  mem.set(m.mem.subarray(0x4000, 0xdde0), 0x4000);
  draw.tileBase = m.mem[0x930f] | (m.mem[0x9310] << 8);
  draw.shadowValue = m.mem[0x9302];
}
// the end of each routine in the original (return addresses in the main loop)
const MARKS: Record<number, string> = {
  0x80c2: "input", 0x80c5: "enemies", 0x80c8: "shot", 0x80cb: "items", 0x80ce: "player", 0x80d1: "tick1", 0x80de: "second",
  0x80e1: "shot2", 0x80e4: "portals", 0x80e7: "restart", 0x80ea: "time", 0x80ed: "prisoners", 0x80f0: "effects",
};
const ORDER = ["input", "enemies", "shot", "items", "player", "tick1", "second", "shot2", "portals", "restart", "time", "prisoners", "effects", "end"];
/** Run one pass of the original; returns the cumulative T-states at each routine end and the outcome. */
function emuPass(): { at: Record<string, number>; outcome: string } {
  m.sp = 0;
  m.pc = 0x80b8;
  const at: Record<string, number> = {};
  const t0 = m.t;
  for (let n = 0; n < 5_000_000; n++) {
    const pc = m.pc;
    if (n > 0 && pc === 0x80b8) {
      at.end = m.t - t0;
      return { at, outcome: "ok" };
    }
    if (pc === 0x85b9 || pc === 0x85ad) return { at, outcome: "end" };
    if (pc === 0x828e) return { at, outcome: "win" };
    const name = MARKS[pc];
    if (name && !(name in at)) at[name] = m.t - t0;
    m.step();
  }
  return { at, outcome: "timeout" };
}

function callEmu(addr: number): void {
  m.sp = 0xf000;
  m.mem[0xf000] = 0;
  m.mem[0xf001] = 0;
  m.pc = addr;
  for (let n = 0; n < 3_000_000 && m.pc !== 0; n++) m.step();
}
/** Put the player in a random room at a random place (in the original, then copy to the port): the test then covers every room's enemies. */
function teleport(): void {
  const room = rnd(50), px = 2 + rnd(55), py = 8 + rnd(110);
  m.mem[0x8105] = room;
  m.mem[0x83d2] = 3;
  m.h = py;
  m.l = px;
  callEmu(0x96eb);
  callEmu(0x9729);
  callEmu(0x8b75);
  m.mem[0x906c] = 0;
  m.mem[0x906d] = 5;
  m.mem[0x906e] = px;
  m.mem[0x906f] = py;
  m.mem[0x8c29] = 0xff;
  m.mem[0x83d4] = rnd(3) === 0 ? 0 : 0x18; // ammo: sometimes none
  syncAll();
}
let seed = Number(process.env.SEED ?? 31);
const rnd = (n: number): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
};
const GAMES = Number(process.env.GAMES ?? 8), PASSES = Number(process.env.PASSES ?? 1200);
const segDiff: Record<string, number[]> = {};
const rowsByName: Record<string, Record<string, number>[]> = {};
const totals: { emu: number; port: number; restart: boolean }[] = [];
let totalEmu = 0, totalPort = 0, diverged = 0;
for (let g = 0; g < GAMES; g++) {
  m.mem.set(snap);
  m.mem[0x892e] = 0;
  m.mem[0x80b6] = 0;
  m.mem[0x80b7] = 0;
  for (let room = 0; room < 50; room++) {
    for (let p = m.mem[0xc3a4 + room * 2] | (m.mem[0xc3a5 + room * 2] << 8); m.mem[p] !== 0xff; p += 17) if (g > 0 && rnd(4) === 0) m.mem[p] = 0xfe;
  }
  // new game in the original (from after the title), then the port
  m.sp = 0;
  m.pc = 0x8007;
  for (let n = 0; n < 5_000_000; n++) {
    if (m.pc === 0x80b8 && n > 0) break;
    m.step();
  }
  syncAll();
  startGame();
  flush();
  if (process.env.ROAM !== "0") teleport();
  let hL = false, hR = false, hU = false, hF = false, hD = false;
  for (let i = 0; i < PASSES; i++) {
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
    if (process.env.ROAM && i % 250 === 249) teleport();
    // features of the state at the start of the pass, to explain what the primitives do not
    const room = mem[0x8105];
    let alive = 0, dead = 0;
    for (let p = mem[0xc3a4 + room * 2] | (mem[0xc3a5 + room * 2] << 8); mem[p] !== 0xff; p += 17) mem[p] === 0xfe ? dead++ : alive++;
    let nEff = 0;
    for (let k = 0; k < 10; k++) if (mem[0x8b89 + k * 5] !== 0xff) nEff++;
    const rec = 0; void rec;
    const itemRec = roomItem(room);
    let prisoner = 0;
    for (let p = 0x82bc; mem[p] !== 0xff; p += 6) if (mem[p] === room) prisoner = 1;
    const feat = { itemHere: mem[itemRec] !== 0xff ? 1 : 0, held: mem[0x8f1f] === 0xfe ? 0 : 1, down: (input.rows[1] & 1) === 0 ? 1 : 0, prisoner, room, speed: (mem[0x906c] & 0x80) ? 1 : 0, alive, dead, nEff, shot: mem[0x8c29] !== 0xff ? 1 : 0, ctr: ((mem[0x80b6] | (mem[0x80b7] << 8)) - 1) & 0xffff, fire: (input.rows[7] & 4) === 0 ? 1 : 0, latch: mem[0x8c30], en: mem[0x83d4] > 0 ? 1 : 0, pose: mem[0x9066] };
    const ref = emuPass();
    if (ref.outcome === "timeout") break;
    marks.on = true;
    let outcome = "ok";
    try { loopIteration(); } catch (e) {
      if (e instanceof MainLoopRestart) outcome = "restart";
      else if (e instanceof GameEnd || e instanceof WinScene) outcome = "end";
      else throw e;
    }
    marks.on = false;
    const f = flush();
    if (ref.outcome !== "ok" && ref.outcome !== "end" && ref.outcome !== "win") break;
    if (outcome === "end" || ref.outcome !== "ok") break;
    // the original ends a pass at $80B8 both when it ran to the end and when it restarted (hit, room change)
    totals.push({ emu: ref.at.end ?? 0, port: f.t, restart: outcome === "restart" });
    totalEmu += ref.at.end ?? 0;
    totalPort += f.t;
    if (outcome === "ok") {
      let prevE = 0, prevP = 0;
      for (const name of ORDER) {
        const e = ref.at[name] ?? (name === "end" ? ref.at.end : undefined);
        const p = name === "end" ? f.t : marks.at[name];
        if (e === undefined || p === undefined) continue;
        (segDiff[name] ??= []).push(e - prevE - (p - prevP));
        rowsByName[name] ??= [];
        rowsByName[name].push({ res: e - prevE - (p - prevP), changed: mem[0x8105] !== feat.room ? 1 : 0, ...feat });
        prevE = e;
        prevP = p;
      }
    }
    // keep the port and the original in step if the pass restarted (state is verified by loop.test.ts)
    if (outcome === "restart") syncAll();
  }
}

const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / (a.length || 1);
console.log(CAL ? "calibration (original minus port, per routine, T-states):" : "remaining error per routine (original minus port):");
for (const name of ORDER) {
  const a = segDiff[name] ?? [];
  if (!a.length) continue;
  const mu = mean(a);
  const sd = Math.sqrt(mean(a.map((v) => (v - mu) ** 2)));
  console.log(`  ${name.padEnd(10)} mean ${mu.toFixed(0).padStart(7)}  sd ${sd.toFixed(0).padStart(6)}  n ${a.length}`);
}
if (process.env.FEAT) {
  const group = (name: string, keyf: (r: Record<string, number>) => string): void => {
    const g: Record<string, number[]> = {};
    for (const r of rowsByName[name] ?? []) (g[keyf(r)] ??= []).push(r.res);
    console.log(`  ${name} by ${keyf.toString().replace(/s+/g, ' ').slice(0, 60)}`);
    for (const k of Object.keys(g).sort()) { const a = g[k]; const mu = mean(a); console.log(`    ${k.padEnd(12)} n ${String(a.length).padStart(5)} mean ${mu.toFixed(0).padStart(6)} sd ${Math.sqrt(mean(a.map((v) => (v - mu) ** 2))).toFixed(0)}`); }
  };
  group('enemies', (r) => `${r.alive}a${r.dead}d`);
  group('shot', (r) => r.shot ? 'act' : `f${r.fire}l${r.latch}e${r.en}`);
  group('shot2', (r) => `${r.shot}f${r.fire}`);
  group('effects', (r) => `par${r.ctr & 1} n${r.nEff}`);
  group('shot', (r) => r.shot ? `act a${r.alive}d${r.dead}` : 'idle');
  group('shot2', (r) => r.shot ? `act a${r.alive}d${r.dead}` : 'idle');
  group('items', (r) => String(r.room).padStart(2, '0'));
  group('prisoners', (r) => `pr${r.prisoner}`);
  group('player', (r) => `chg${r.changed}`);
  group('second', (r) => `speed${r.speed}`);
  group('time', (r) => ((r.ctr & 255) === 0 ? 'tick' : 'none'));
}
const rel = totals.map((t) => Math.abs(t.port - t.emu) / t.emu).sort((a, b) => a - b);
const full = totals.filter((t) => !t.restart);
const relFull = full.map((t) => Math.abs(t.port - t.emu) / t.emu).sort((a, b) => a - b);
console.log(`passes ${totals.length} (${totals.length - full.length} aborted by a hit / room change); total time original ${(totalEmu / 3.5e6).toFixed(1)} s, port ${(totalPort / 3.5e6).toFixed(1)} s (${(((totalPort - totalEmu) / totalEmu) * 100).toFixed(2)} %)`);
console.log(`per-pass error (complete passes): median ${(relFull[relFull.length >> 1] * 100).toFixed(2)} %, p99 ${(relFull[Math.floor(relFull.length * 0.99)] * 100).toFixed(2)} %, max ${(relFull[relFull.length - 1] * 100).toFixed(2)} %`);
void rel;
void diverged;
if (!CAL) {
  const ok = Math.abs(totalPort - totalEmu) / totalEmu < 0.01 && relFull[Math.floor(relFull.length * 0.99)] < 0.03;
  console.log(ok ? "ok: timing model within 1 % overall, 3 % per pass (p99)" : "FAIL: timing model too far off");
  process.exit(ok ? 0 : 1);
}
