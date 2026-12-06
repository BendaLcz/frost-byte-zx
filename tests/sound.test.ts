// Differential test of the sound routines: speaker edges and elapsed T-states of the port against the original in the emulator.
// Run: node --experimental-strip-types tests/sound.test.ts
import { boot, frame } from "../tools/machine.mjs";
import { mem, resetMemory } from "../src/game/memory.ts";
import { flush, installSound, sfx, sound, soundTick, tone } from "../src/game/sound.ts";

const m = boot();
m.keys.fill(0xff);
frame(m, 20);
const snap = m.mem.slice();
resetMemory();
installSound();

// fill the ROM bytes the noise reads with random data in the emulator and let the port read the same
let seed = 99;
const rnd = (n: number): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
};
const rom = new Uint8Array(256).map(() => rnd(256));
sound.romByte = (a: number) => rom[a & 0xff];

type Ev = [number, number];
let bad = 0, checks = 0;
/** Run the original from `pc` until it returns to 0 and collect the speaker changes and the elapsed T-states. */
function emu(pc: number, setup?: () => void): { ev: Ev[]; t: number } {
  m.mem.set(snap);
  for (let i = 0; i < 256; i++) m.mem[0x1000 + i] = rom[i];
  setup?.();
  m.sp = 0xf000;
  m.mem[0xf000] = 0;
  m.mem[0xf001] = 0;
  m.pc = pc;
  const ev: Ev[] = [];
  let level = 0;
  const t0 = m.t;
  m.onEar = (t: number, ear: number) => {
    if (ear !== level) {
      level = ear;
      ev.push([t - t0, ear]);
    }
  };
  for (let n = 0; n < 50_000_000 && m.pc !== 0; n++) m.step();
  m.onEar = null;
  return { ev, t: m.t - t0 };
}
function port(fn: () => void): { ev: Ev[]; t: number } {
  flush();
  sound.level = 0;
  sound.level0 = 0;
  fn();
  const r = flush();
  const ev: Ev[] = [];
  for (let i = 0; i < r.events.length; i += 2) ev.push([r.events[i], r.events[i + 1]]);
  return { ev, t: r.t };
}
/** Compare: same edges and levels, gaps between edges equal, total time equal; `off` = fixed call overhead the port counts. */
function check(name: string, a: { ev: Ev[]; t: number }, b: { ev: Ev[]; t: number }, off = 0, tol = 0): void {
  checks++;
  let ok = a.ev.length === b.ev.length;
  let worst = 0;
  if (ok) {
    for (let i = 0; i < a.ev.length; i++) {
      if (a.ev[i][1] !== b.ev[i][1]) ok = false;
      const gap = i ? a.ev[i][0] - a.ev[i - 1][0] : 0;
      const gap2 = i ? b.ev[i][0] - b.ev[i - 1][0] : 0;
      worst = Math.max(worst, Math.abs(gap - gap2));
    }
  }
  const dt = Math.abs(a.t - (b.t - off));
  if (!ok || worst > tol || dt > tol) {
    bad++;
    console.log(`${name}: ref ${a.ev.length} edges, ${a.t} T; port ${b.ev.length} edges, ${b.t - off} T; worst gap diff ${worst}`);
  }
}

// blocking effects (the original's routines $CC2C jump, $CC0A shoot, $CBDB step noise, $CBD4 appear noise)
check("jump", emu(0xcc2c), port(() => sfx.jump()));
check("shoot", emu(0xcc0a), port(() => sfx.shoot()));
check("step noise", emu(0xcbdb), port(() => sfx.step()));
check("appear noise", emu(0xcbd4), port(() => sfx.appear()));

// the per-frame tick with random armed slots; the port counts the call (17 T-states) that the emulator run starts after
for (let i = 0; i < 300; i++) {
  const s1 = rnd(3) === 0 ? 1 : 1 + rnd(0x10), s2 = rnd(3) === 0 ? 1 : 1 + rnd(0x80), s3 = rnd(3) === 0 ? 1 : 1 + rnd(0x40);
  const setup = (): void => {
    m.mem[0xccb2] = s1;
    m.mem[0xccb3] = s2;
    m.mem[0xccb4] = s3;
  };
  const refRun = emu(0xcc49, setup);
  mem[0xccb2] = s1;
  mem[0xccb3] = s2;
  mem[0xccb4] = s3;
  const portRun = port(() => {
    soundTick();
  });
  check(`tick ${s1}/${s2}/${s3}`, refRun, portRun, 17, 0);
  if (m.mem[0xccb1] !== mem[0xccb1] || m.mem[0xccb2] !== mem[0xccb2] || m.mem[0xccb3] !== mem[0xccb3] || m.mem[0xccb4] !== mem[0xccb4]) {
    bad++;
    console.log("tick state differs");
  }
}

// the tune's tone routine: sounding notes with the pitches of the tune, and silent rests
for (let i = 0; i < 40; i++) {
  const dur = [0x06, 0x0e, 0x14, 0x28, 0x3c][rnd(5)];
  const d = mem[0x99cd + rnd(0x40)], e = mem[0x99cd + rnd(0x40)];
  const refRun = emu(0x99a8, () => {
    m.a = dur;
    m.d = d;
    m.e = e;
  });
  const portRun = port(() => tone(dur, d, e, false));
  check(`tone ${dur} ${d} ${e}`, refRun, portRun, 0, 0);
}
console.log(bad ? `FAIL: ${bad} of ${checks} checks differ` : `ok: ${checks} checks identical`);
process.exit(bad ? 1 : 0);
