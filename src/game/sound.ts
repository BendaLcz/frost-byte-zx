import { mem } from "./memory.ts";

/**
 * Sound. The original drives the speaker (port $FE bit 4) from busy loops and blocks the CPU while a sound plays, so the sound
 * and the frame rate are one thing. The port keeps a virtual T-state clock: every sound routine appends the speaker edges it
 * would produce at the current clock and advances the clock by the time it would take. The host takes the edges and the
 * elapsed T-states after each step ({@link flush}), plays them with the beeper and paces the next step by the elapsed time.
 */
export const CLOCK_HZ = 3_500_000;

export const sound = {
  /** T-states elapsed since the last flush. */
  t: 0,
  /** Speaker level now (0 or 1). */
  level: 0,
  /** Level at the last flush. */
  level0: 0,
  /** Flat list [t, level, t, level, ...]: the speaker changes to `level` at T-state `t` since the last flush. */
  events: [] as number[],
  /** Record edges (the tests switch this off; times are always counted). */
  record: true,
  /** The ROM byte at $1000-$10FF that the noise effects read (the ROM is not available: a fixed pseudo-random byte). */
  romByte: (addr: number): number => {
    let x = (addr * 0x9e3779b1) >>> 0;
    x ^= x >>> 15;
    x = Math.imul(x, 0x2c1b3c6d) >>> 0;
    x ^= x >>> 12;
    return x & 0xff;
  },
};

/** Take what has been produced since the last call. */
export function flush(): { events: number[]; t: number; startLevel: number } {
  const r = { events: sound.events, t: sound.t, startLevel: sound.level0 };
  sound.events = [];
  sound.t = 0;
  sound.level0 = sound.level;
  return r;
}

/** `out ($FE),a`: set the speaker (bit 4 of the value) at the current clock. */
function out(a: number): void {
  const level = (a >> 4) & 1;
  if (level !== sound.level) {
    sound.level = level;
    if (sound.record) sound.events.push(sound.t, level);
  }
}
/** DJNZ loop with B = b: (13*b - 5) T-states, 256 iterations when b = 0. */
const djnz = (b: number): number => ((b || 256) * 13) - 5;

/** Let the CPU run for `t` T-states without touching the speaker (the host's own game-logic time). */
export const advance = (t: number): void => {
  sound.t += t;
};

// ---- the sound routines of the original ($CBD4..$CC48) ----

/** $CCA2: D half-cycles of 33 + 13*E T-states each; the speaker ends on the level of the last half-cycle. */
function beepTone(d: number, e: number): void {
  mem[0xccb1] = 0;
  sound.t += 4 + 13; // xor a, ld ($CCB1),a
  let a = 0;
  for (let i = d || 256; i > 0; i--) {
    out(a);
    sound.t += 11;
    a ^= 0x10;
    sound.t += 7 + 4 + djnz(e) + 4 + (i > 1 ? 12 : 7);
  }
  sound.t += 10;
}

/** $CBD4 (256 iterations) / $CBDB (50): noise read from ROM bytes $1000-$10FF; its length depends on the address low byte. */
function noise(c: number): void {
  sound.t += 33 + 7 + 10 + (c === 0 ? 12 : 0); // push x3, ld c, ld hl (and the jr at $CBD9)
  let l = 0x10;
  for (let n = c || 256; n > 0; n--) {
    const a = sound.romByte(0x1000 | l) & 0x10;
    sound.t += 7 + 4;
    out(a);
    sound.t += 11 + 4 + djnz(l) + 4 + 4 + (n > 1 ? 12 : 7);
    l = (l - 1) & 0xff;
  }
  sound.t += 30 + 10;
}

/** $CC0A: the shot: 30 steps of a sweep with e += d, d ^= e. */
function shootSweep(): void {
  sound.t += 33 + 10 + 7;
  let d = 0x19, e = 0xbc, c = 0x1e;
  for (;;) {
    sound.t += 7;
    out(0x10);
    sound.t += 11 + 4 + djnz(e) + 7;
    out(0);
    sound.t += 11 + 4 + djnz(d) + 4 + 4 + 4 + 4 + 4 + 4;
    e = (e + d) & 0xff;
    d = e ^ d;
    c--;
    if (c === 0) {
      sound.t += 7;
      break;
    }
    sound.t += 12;
  }
  sound.t += 30 + 10;
}

/** $CC2C: the jump: 75 half-waves, period E from $C8 with e = (e-1) ^ c. */
function jumpSweep(): void {
  sound.t += 33 + 7 + 7;
  let c = 0x4b, e = 0xc8;
  let level = 0x10;
  sound.t += 7; // ld a,$10
  for (;;) {
    out(level);
    sound.t += 11 + 7 + 4 + djnz(e) + 4 + 4 + 4 + 4 + 4 + 4 + 4;
    level ^= 0x10;
    e = ((e - 1) & 0xff) ^ c;
    c--;
    if (c === 0) {
      sound.t += 7;
      break;
    }
    sound.t += 12;
  }
  sound.t += 30 + 10;
}

/** $CC49: called from $9661 twice per frame: every armed slot plays one short beep. Returns true if something beeped. */
export function soundTick(): boolean {
  sound.t += 17 + 44 + 7 + 13; // call, four pushes, ld a,1, ld ($CCB1),a
  mem[0xccb1] = 1;
  let a = (mem[0xccb2] - 1) & 0xff;
  sound.t += 13 + 4;
  if (a === 0) sound.t += 12;
  else {
    sound.t += 7 + 13 + 4 + 7 + 10 + 11 + 7 + 7 + 4 + 7 + 17;
    mem[0xccb2] = a;
    beepTone(0x46, (mem[0xccb5 + a] + 0x28) & 0xff);
  }
  a = (mem[0xccb3] - 1) & 0xff;
  sound.t += 13 + 4;
  if (a === 0) sound.t += 12;
  else {
    sound.t += 7 + 13 + 7;
    mem[0xccb3] = a;
    if ((a & 0x10) === 0) sound.t += 12;
    else {
      sound.t += 7 + 7 + 7 + 17;
      beepTone(0x5a, 0x20);
    }
  }
  a = (mem[0xccb4] - 1) & 0xff;
  sound.t += 13 + 4;
  if (a === 0) sound.t += 12;
  else {
    sound.t += 7 + 13 + 4 + 7 + 12 + 4 + 4 + 7 + 4 + 8 + 7 + 4 + 7 + 17;
    mem[0xccb4] = a;
    const e = (a & 0xf8) >> 3;
    const v = ((((a & 7) + e) & 0xff) * 4) & 0xff;
    beepTone(0x46, (v + 0x32) & 0xff);
  }
  sound.t += 40 + 10; // four pops, ret
  return mem[0xccb1] === 0;
}

/** $9661: the pacing call: the sound tick, and when nothing beeped a ~42,000 T-state delay (ldir of 2000 bytes ROM to ROM). */
export function paceTick(): void {
  sound.t += 44; // four pushes
  const beeped = soundTick();
  sound.t += 13 + 4;
  if (beeped) sound.t += 12;
  else sound.t += 7 + 30 + 1999 * 21 + 16;
  sound.t += 40 + 10;
}

export const SLOT = { PICKUP: 0xccb2, LIFE: 0xccb3, RESCUE: 0xccb4 };

/** Sound hooks called by the game code. They do nothing until `installSound` connects them (the differential tests run silent). */
export const sfx = {
  /** $CC2C: jump sweep (blocking in the original). */
  jump: (): void => {},
  /** $CBDB: short noise at the first walking frame. */
  step: (): void => {},
  /** $CBD4: long noise when an effect appears. */
  appear: (): void => {},
  /** $CC0A: shot sweep (blocking in the original). */
  shoot: (): void => {},
  /** $CBF2: pickup-style sound slot 1. */
  slot1: (): void => {},
  /** $CBFA: slot 2 (extra life). */
  slot2: (): void => {},
  /** $CC02: slot 3 (rescue). */
  slot3: (): void => {},
};

/** Connect the hooks to the sound routines. */
export function installSound(): void {
  sfx.jump = jumpSweep;
  sfx.step = () => noise(0x32);
  sfx.appear = () => noise(0);
  sfx.shoot = shootSweep;
  sfx.slot1 = () => {
    mem[SLOT.PICKUP] = 0x10;
    sound.t += 36;
  };
  sfx.slot2 = () => {
    mem[SLOT.LIFE] = 0x80;
    sound.t += 36;
  };
  sfx.slot3 = () => {
    mem[SLOT.RESCUE] = 0x40;
    sound.t += 36;
  };
}

// ---- the title tune ($973D..$99CC) ----

export const TUNE = 0x978c;
export const PITCHES = 0x99cd;

/**
 * $99A8 (sounding) / $996F (rest): the two-voice tone routine, simulated instruction by instruction. Two counters (D from `d`,
 * E from `e`) each flip the speaker level when they wrap; H counts the length in blocks of 256 loops.
 */
let lastD = 1, lastE = 1; // D and E as the tone routine leaves them (a rest reuses them)
export function tone(dur: number, dd: number, ee: number, silent: boolean): void {
  if (silent) {
    dd = lastD;
    ee = lastE;
  }
  const outT = silent ? 12 : 11;
  const o = (a: number): void => {
    if (!silent) out(a);
    sound.t += outT;
  };
  let h = dur, ixl = ee, l = dd, d = dd, e = ee, b = 0, a = 0, a2 = 0;
  const c = 0x10;
  sound.t += 4 + 8 + 4 + 7 + 4 + 4 + 4 + 4;
  type L = "b2" | "b4" | "p9996" | "p99ba" | "p999d" | "p99c2" | "p99c8";
  let lbl: L = "b2";
  for (;;) {
    switch (lbl) {
      case "b2":
        sound.t += 8;
        lbl = "b4";
        break;
      case "b4": {
        [a, a2] = [a2, a];
        e = (e + 1) & 0xff;
        sound.t += 4 + 4;
        o(a);
        if (e !== 0) {
          sound.t += 12;
          lbl = "p9996";
        } else {
          sound.t += 7;
          lbl = "p99ba";
        }
        break;
      }
      case "p9996":
        sound.t += 7 + 4 + 4 + 10;
        [a, a2] = [a2, a];
        d = (d + 1) & 0xff;
        lbl = d !== 0 ? "p99c2" : "p999d";
        break;
      case "p99ba":
        a ^= c;
        e = ixl;
        [a, a2] = [a2, a];
        d = (d + 1) & 0xff;
        sound.t += 4 + 8 + 4 + 4 + 10;
        lbl = d === 0 ? "p999d" : "p99c2";
        break;
      case "p99c2":
        o(a);
        sound.t += 8;
        b = (b - 1) & 0xff;
        if (b !== 0) {
          sound.t += 13;
          lbl = "b2";
        } else {
          sound.t += 8;
          lbl = "p99c8";
        }
        break;
      case "p999d":
        o(a);
        a ^= c;
        d = l;
        sound.t += 4 + 4;
        b = (b - 1) & 0xff;
        if (b !== 0) {
          sound.t += 13;
          lbl = "b2";
        } else {
          sound.t += 8;
          lbl = "p99c8";
        }
        break;
      case "p99c8":
        h = (h - 1) & 0xff;
        sound.t += 4 + 10;
        if (h !== 0) lbl = "b4";
        else {
          sound.t += 10; // ret
          lastD = d;
          lastE = e;
          return;
        }
        break;
    }
  }
}

const anyKey = (rows: Uint8Array): boolean => rows.some((r) => (r & 0x1f) !== 0x1f);

/** $973D: the tune. Waits for all keys to be released, then plays note after note until the end or a key press (checked between notes). */
export function* playTune(rows: Uint8Array): Generator<string, void> {
  while (anyKey(rows)) yield "tune-wait";
  let hl = TUNE;
  for (;;) {
    if (anyKey(rows)) return;
    const dur = mem[hl];
    if (dur === 0) return;
    const c = mem[hl + 1], bb = mem[hl + 2];
    hl += 3;
    sound.t += 100;
    if ((c | bb) === 0) tone(dur, 0, 0, true);
    else tone(dur, mem[PITCHES + c], mem[PITCHES + bb], false);
    yield "tune";
  }
}
