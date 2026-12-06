import { DATA_B64, DATA_BASE } from "../data/gameData.ts";

/**
 * The Spectrum's 64 KB address space. Like the original the port keeps the screen ($4000-$5AFF), the cell shadow
 * buffer ($5B00), the cell source-address table ($6100) and the attribute snapshot ($6700) in memory, because the
 * sprite blitter, the collision test and the room drawing all work on those. The data image ($8000-$DDFF: tables,
 * tiles, sprites, font, room streams) is loaded read-only from the generated gameData.ts.
 */
export const mem = new Uint8Array(0x10000);

const bin = atob(DATA_B64);
export const dataImage = new Uint8Array(bin.length);
for (let i = 0; i < bin.length; i++) dataImage[i] = bin.charCodeAt(i);

/** Reset RAM to the pristine state of the original after loading: data image in place, everything else zero. */
export function resetMemory(): void {
  mem.fill(0);
  mem.set(dataImage, DATA_BASE);
}
resetMemory();

export const rw = (a: number): number => mem[a & 0xffff] | (mem[(a + 1) & 0xffff] << 8);
export const ww = (a: number, v: number): void => {
  mem[a & 0xffff] = v & 0xff;
  mem[(a + 1) & 0xffff] = (v >> 8) & 0xff;
};

/** Screen address of the first pixel line of character cell (row d, column e), as the original computes it. */
export const cellScreenAddr = (d: number, e: number): number =>
  (0x40 | (d & 0x18)) << 8 | ((((d & 7) << 5) + e) & 0xff);
