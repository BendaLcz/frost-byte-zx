import { mem } from "./memory.ts";
import { attrs, blit } from "./sprites.ts";
import { advance, sfx } from "./sound.ts";

/** $8B89: 10 transient effects, 5 bytes each: frame ($FF = free), x, y, previous screen address (lo, hi). */
export const EFFECTS = 0x8b89;
export const FRAME_COUNTER = 0x80b6; // 16-bit down counter, decremented at the top of every main-loop pass

/** $8B75: free all effect slots. */
export function clearEffects(): void {
  for (let i = 0; i < 10; i++) mem[EFFECTS + i * 5] = 0xff;
}

/** $8BBB: start an effect (frame $16) at x=e, y=d in the first free slot. */
export function addEffect(d: number, e: number): void {
  sfx.appear();
  let hl = EFFECTS;
  while (mem[hl] !== 0xff) hl += 5;
  mem[hl] = 0x16;
  mem[hl + 1] = e;
  mem[hl + 2] = d;
}

/** $8BD5: every other frame advance the effects ($16..$19, then frame 0 once to erase, then free). */
export function updateEffects(): void {
  if (mem[FRAME_COUNTER] & 1) return;
  advance(950); // the slot loop (measured), plus 212 for every active slot below
  for (let i = 0; i < 10; i++) {
    const p = EFFECTS + i * 5;
    let a = mem[p];
    if (a === 0xff) continue;
    advance(212);
    const e = mem[p + 1], d = mem[p + 2];
    const old = mem[p + 3] | (mem[p + 4] << 8);
    const n = blit(a, e, d, old);
    attrs(a, e, d);
    mem[p + 3] = n & 0xff;
    mem[p + 4] = n >> 8;
    a = (a + 1) & 0xff;
    mem[p] = a;
    if (a === 0x1a) mem[p] = 0;
    else if (a === 1) mem[p] = 0xff;
  }
}
