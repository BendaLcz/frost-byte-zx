// Differential test: the three end screens ($85A1, $85AD, $85B9 -> $85C2) and the win scene ($81F5..$82A9) against the original.
// Run: node --experimental-strip-types tests/endscreens.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { sound } from "../src/game/sound.ts";
sound.record = false;
import { draw } from "../src/game/stream.ts";
import { input } from "../src/game/input.ts";
import { endScreen, winScene } from "../src/game/endscreens.ts";
import type { EndKind } from "../src/game/endscreens.ts";
import { FRAME_BASE } from "../src/game/sprites.ts";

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

const RANGES: [number, number][] = [
  [0x4000, 0x6a00], [0x82ed, 0x82ee], [0x892e, 0x893e], [0x89f2, 0x89f5], [0x8d6e, 0x8d80], [0x9206, 0x920e], [0xc33c, 0xcb0c],
  [FRAME_BASE, FRAME_BASE + 0x60 * 100],
];
let bad = 0, compares = 0;
function compare(label: string): void {
  compares++;
  for (const [lo, hi] of RANGES) {
    for (let a = lo; a < hi; a++) {
      if (m.mem[a] !== mem[a]) {
        if (bad++ < 15) console.log(`${label}: $${a.toString(16)} ref ${m.mem[a].toString(16)} port ${mem[a].toString(16)}`);
        break;
      }
    }
  }
}
function setKey(k: [number, number] | null, side: "both" | "emu" | "port" = "both"): void {
  const set = (rows: Uint8Array): void => {
    rows.fill(0xff);
    if (k) rows[k[0]] &= ~(1 << k[1]);
  };
  if (side !== "port") set(m.keys);
  if (side !== "emu") set(input.rows);
}
function emuRun(stops: number[]): number {
  for (let n = 0; n < 80_000_000; n++) {
    const pc = m.pc;
    if (n > 0 && stops.includes(pc)) return pc;
    if (pc === 0x8641) setKey(null, "emu");
    m.step();
  }
  throw new Error("emulator timeout");
}
let gen: Generator<string, void>;
function portRun(label: string): string {
  for (let n = 0; n < 100000; n++) {
    const r = gen.next();
    if (r.done) return "done";
    if (r.value === "end-release") setKey(null, "port");
    if (r.value === label) return r.value;
  }
  throw new Error("port timeout");
}
function begin(pc: number, rescued: number, kempston: boolean): void {
  m.mem.set(snap);
  m.mem[0x82ed] = rescued;
  m.mem[0x892e] = kempston ? 0xff : 0;
  m.mem[0x89f2] = 0x12;
  m.mem[0x89f3] = 0x34;
  m.mem[0x89f4] = 0x56;
  m.sp = 0xf000;
  m.mem[0xf000] = 0;
  m.mem[0xf001] = 0;
  m.pc = pc;
  mem.set(m.mem.subarray(0x4000, 0xdde0), 0x4000);
  draw.tileBase = m.mem[0x930f] | (m.mem[0x9310] << 8);
  draw.shadowValue = m.mem[0x9302];
  setKey(null);
  kemp = 0;
  input.kempston = 0;
}

const entries: [EndKind, number][] = [["lifeforce", 0x85b9], ["time", 0x85ad], ["escaped", 0x85a1]];
let i = 0;
for (const [kind, pc] of entries) {
  for (const rescued of [0, 1, 3, 5]) {
    const kempston = i++ % 2 === 1;
    begin(pc, rescued, kempston);
    gen = endScreen(kind);
    emuRun([0x861c]);
    portRun("end-wait");
    compare(`${kind} rescued ${rescued}`);
    if (kempston) {
      kemp = 0x10;
      input.kempston = 0x10;
      // the original releases on its own loop: hold fire until the debounce, then let go
      const stopPc = emuRun([0x8634]);
      void stopPc;
      kemp = 0;
      emuRun([0x8000]);
      input.kempston = 0x10;
      const r1 = portRun("end-release");
      input.kempston = 0;
      const r2 = gen.next();
      if (!(r1 === "end-release" && r2.done)) { bad++; console.log("kempston exit mismatch"); }
    } else {
      setKey([2, 1]); // W
      emuRun([0x8000]);
      const r = portRun("never");
      if (r !== "done") { bad++; console.log("key exit mismatch"); }
    }
  }
}

// the win scene: all 1000 passes
begin(0x81f5, 2, false);
gen = winScene();
emuRun([0x829b]);
portRun("party");
compare("win scene first pass");
for (let p = 1; p < 1000; p++) {
  emuRun([0x829b]);
  portRun("party");
  if (p % 25 === 0 || p > 990) compare(`win scene pass ${p}`);
}
emuRun([0x861c]);
portRun("end-wait");
compare("win scene end screen");

console.log(bad ? `FAIL: ${bad} mismatches` : `ok: ${compares} comparisons identical`);
process.exit(bad ? 1 : 0);
