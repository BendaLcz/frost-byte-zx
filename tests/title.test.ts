// Differential test: title screen ($867F), key definition menu ($8738) and demo mode ($883E) against the original.
// The tune ($973D) and the pacing sound call ($9661) are skipped in the original. Keys are scripted identically on both sides.
// Run: node --experimental-strip-types tests/title.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { sound } from "../src/game/sound.ts";
sound.record = false;
import { draw } from "../src/game/stream.ts";
import { input } from "../src/game/input.ts";
import { titleScreen } from "../src/game/title.ts";
import { FRAME_BASE } from "../src/game/sprites.ts";

const m = boot();
m.keys.fill(0xff);
frame(m, 100);
m.mem[0x892e] = 0;
let kemp = 0;
m.portIn = (p: number) => ((p & 0xff) === 0x1f ? kemp : undefined);
resetMemory();

const RANGES: [number, number][] = [
  [0x4000, 0x6a00], [0x80b6, 0x80b8], [0x8105, 0x8106], [0x82ba, 0x82dc], [0x82ed, 0x82ee], [0x83d2, 0x83d5],
  [0x8414, 0x8415], [0x8466, 0x8467], [0x892e, 0x893e], [0x883a, 0x883e], [0x9206, 0x920e], [0x89f2, 0x89f5], [0x8b89, 0x8bbb],
  [0x8d6e, 0x8d80], [0x8f1f, 0x8f20], [0xc33c, 0xcb0c], [0xcb0c, 0xcbd4], [FRAME_BASE, FRAME_BASE + 0x60 * 100],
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
const RELEASE_PCS = new Set([0x8738, 0x89e6, 0x88a1]);
const RELEASE_LABELS = new Set(["menu-release", "wait-release", "demo-release"]);
function emuRun(stops: number[]): number {
  for (let n = 0; n < 60_000_000; n++) {
    const pc = m.pc;
    if (pc === 0x9661 || pc === 0x973d) {
      m.pc = m.mem[m.sp] | (m.mem[(m.sp + 1) & 0xffff] << 8);
      m.sp = (m.sp + 2) & 0xffff;
      continue;
    }
    if (n > 0 && stops.includes(pc)) return pc;
    if (RELEASE_PCS.has(pc)) setKey(null, "emu");
    m.step();
  }
  throw new Error("emulator timeout");
}
const gen = titleScreen();
function portRun(labels: string[]): string {
  for (let n = 0; n < 100000; n++) {
    const r = gen.next();
    if (r.done) return "done";
    if (RELEASE_LABELS.has(r.value)) setKey(null, "port");
    if (labels.includes(r.value)) return r.value;
  }
  throw new Error("port timeout");
}

// start: the original at $867F with an empty stack ("ret" ends at pc 0)
m.sp = 0xf000;
m.mem[0xf000] = 0;
m.mem[0xf001] = 0;
m.pc = 0x867f;
mem.set(m.mem.subarray(0x4000, 0xdde0), 0x4000);
draw.tileBase = m.mem[0x930f] | (m.mem[0x9310] << 8);
draw.shadowValue = m.mem[0x9302];
setKey(null);

// A: title passes
emuRun([0x86ff]);
portRun(["title"]);
compare("title first pass");
for (let i = 0; i < 12; i++) {
  emuRun([0x86ff]);
  portRun(["title"]);
  compare(`title pass ${i}`);
}
// B: K -> menu. The port skips the original's "KEMPSTON JOYSTICK ?" question (a deliberate deviation): the original is
// answered N, and the screens are compared from the first defined key on (the original blanks the question by then).
setKey([6, 2]);
emuRun([0x8764]);
portRun(["wait-press"]);
setKey([7, 3]);
emuRun([0x89f1]);
// C: five keys
const script: [number, number][] = [[5, 1], [2, 2], [0, 0], [3, 4], [7, 2]]; // O? -> varied keys: O, E, Caps Shift, 5, M
for (let i = 0; i < script.length; i++) {
  setKey(script[i]);
  emuRun([0x89f1]);
  portRun(["key-done"]);
  compare(`key ${i} defined`);
}
// back at the title with the new keys
emuRun([0x86ff]);
portRun(["title"]);
compare("title after menu");
// D: demo mode after a short countdown
for (const a of [0x883a, 0x883b]) { m.mem[a] = a === 0x883a ? 3 : 0; mem[a] = m.mem[a]; }
for (let i = 0; i < 3; i++) {
  emuRun([0x86ff, 0x886e]);
  portRun(["title", "demo"]);
}
compare("demo first pass");
for (let i = 0; i < 260; i++) {
  emuRun([0x886e]);
  portRun(["demo"]);
  compare(`demo pass ${i}`);
  if (bad >= 15) break;
}
// any key leaves the demo, then the title is drawn again
setKey([1, 0]);
emuRun([0x86ff]);
portRun(["title"]);
compare("title after demo");
// E: start with the (new) fire key M
setKey(script[4]);
const pcEnd = emuRun([0, 0x86ff]);
const r = portRun(["title"]);
console.log(pcEnd === 0 && r === "done" ? "start pressed: both return" : `start mismatch: ref pc ${pcEnd.toString(16)}, port ${r}`);
if (!(pcEnd === 0 && r === "done")) bad++;
console.log(bad ? `FAIL: ${bad} mismatches` : `ok: ${compares} comparisons identical`);
process.exit(bad ? 1 : 0);
