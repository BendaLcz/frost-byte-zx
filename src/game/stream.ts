import { cellScreenAddr, mem, rw, ww } from "./memory.ts";

/**
 * Tile-stream interpreter ($9246) and the tile / text cell drawers ($92DF, $9331).
 * The original patches its own code for the tile base ($930F/$9310), the shadow value ($9302) and the drawer
 * ($92DF is `jp $9331` while text is printed); here those are explicit state.
 */
export const draw = {
  /** $930F/$9310: address of tile 0's 8 bytes; tile n lives at base + n*8. */
  tileBase: 0,
  /** $9302: value written into the shadow cell buffer ($5B00) for each drawn tile (0 = free space, non-zero = solid etc.). */
  shadowValue: 0,
  /** $92DF patched to `jp $9331`: draw double-height text glyphs from the font at $DB15. */
  text: false,
};

export const SHADOW = 0x5b00; // cell type buffer, 768 bytes
export const CELL_SRC = 0x6100; // tile graphics address per cell, 768 words
export const FONT = 0xdb15; // 8 bytes per glyph; top 4 and bottom 4 rows are each doubled vertically

/** $92DF: draw tile `tile` with attribute `attr` at character cell (row d, column e). */
function drawTile(tile: number, d: number, e: number, attr: number): void {
  let dst = cellScreenAddr(d, e);
  const attrAddr = 0x5800 + (((dst >> 8) >> 3) & 3) * 256 + (dst & 0xff);
  mem[attrAddr] = attr;
  const cell = attrAddr + 0x300; // $5Bxx shadow cell
  mem[cell] = draw.shadowValue;
  let src = (draw.tileBase + ((tile << 1) & 0xff) * 4) & 0xffff;
  const srcStart = src;
  for (let i = 0; i < 8; i++) {
    mem[dst] = mem[src++ & 0xffff];
    dst += 0x100;
  }
  ww(CELL_SRC + (cell - SHADOW) * 2, srcStart);
}

/** $9331: text glyph (8x16: two cells, each line of the 4-line halves doubled). */
function drawGlyph(tile: number, d: number, e: number, attr: number): void {
  let dst = cellScreenAddr(d, e);
  const attrAddr = 0x5800 + (((dst >> 8) >> 3) & 3) * 256 + (dst & 0xff);
  mem[attrAddr] = attr;
  mem[(attrAddr + 0x20) & 0xffff] = attr;
  let src = (FONT + ((tile << 1) & 0xff) * 4) & 0xffff;
  for (let half = 0; half < 2; half++) {
    for (let i = 0; i < 4; i++) {
      const v = mem[src++];
      mem[dst] = v;
      dst += 0x100;
      mem[dst] = v;
      dst += 0x100;
    }
    if (half === 0) {
      // next cell row: e += $20; same third unless the add carries
      let lo = (dst & 0xff) + 0x20;
      let hi = dst >> 8;
      const carry = lo > 0xff;
      lo &= 0xff;
      if (!carry) hi = (hi - 8) & 0xff;
      dst = (hi << 8) | lo;
    }
  }
}

export const drawCell = (tile: number, d: number, e: number, attr: number): void =>
  draw.text ? drawGlyph(tile, d, e, attr) : drawTile(tile, d, e, attr);

/** Registers D (row), E (column), C (attribute) are shared between a stream and the streams it calls ($9A). */
const regs = { d: 0, e: 0, c: 0 };
/** The Z80 stack used by loops ($8A-$98 push, $7F pops); shared by nested calls like the original. */
const loops: [number, number][] = [];

function run(hl: number): void {
  for (;;) {
    const a = mem[hl++ & 0xffff];
    if (a < 0x7c) {
      drawCell(a, regs.d, regs.e, regs.c);
      regs.e = (regs.e + 1) & 0xff;
    } else if (a === 0xff) {
      return;
    } else if (a >= 0xbe) {
      regs.e = (regs.e + a - 0xde) & 0xff;
      regs.d = (regs.d + mem[hl & 0xffff]) & 0xff;
      hl++;
    } else if (a === 0xbd) {
      regs.c = mem[hl++ & 0xffff];
    } else if (a >= 0x9c) {
      const tile = mem[hl++ & 0xffff];
      for (let i = 0; i < a - 0x9c; i++) {
        drawCell(tile, regs.d, regs.e, regs.c);
        regs.e = (regs.e + 1) & 0xff;
      }
    } else if (a === 0x9b) {
      const n = mem[hl++ & 0xffff];
      const tile = mem[hl++ & 0xffff];
      for (let i = 0; i < n; i++) {
        drawCell(tile, regs.d, regs.e, regs.c);
        regs.d = (regs.d + 1) & 0xff;
      }
    } else if (a === 0x9a) {
      const target = rw(hl);
      hl += 2;
      run(target);
    } else if (a === 0x99) {
      hl = rw(hl);
    } else if (a >= 0x8a) {
      loops.push([hl, a - 0x8a]);
    } else if (a === 0x7f) {
      const top = loops[loops.length - 1];
      top[1] = (top[1] - 1) & 0xff;
      if (top[1] === 0) loops.pop();
      else hl = top[0];
    } else if (a === 0x7e) {
      draw.shadowValue = mem[hl++ & 0xffff];
    } else if (a === 0x7d) {
      draw.tileBase = rw(hl);
      hl += 2;
    } else {
      regs.e = (regs.e + 1) & 0xff; // $7C: skip a column
    }
  }
}

/**
 * $9246: run the stream at `hl` starting at cell (row d, column e) with attribute c. Commands:
 * $00-$7B tile, $7C skip, $7D base lo hi, $7E shadow value, $7F end loop, $8A-$98 begin loop (n = op-$8A),
 * $99 jump, $9A call, $9B n tile (down), $9C-$BC tile (op-$9C) times (right), $BD attr, $BE-$FE move (e += op-$DE, d += next), $FF end.
 * Returns the final D/E/C like the registers on return.
 */
export function drawStream(hl: number, d: number, e: number, c: number): { d: number; e: number; c: number } {
  regs.d = d;
  regs.e = e;
  regs.c = c;
  run(hl);
  return { d: regs.d, e: regs.e, c: regs.c };
}

/** $9227: print a stream with the text drawer (double-height glyphs). */
export function drawText(hl: number, d: number, e: number, c: number): { d: number; e: number; c: number } {
  draw.text = true;
  const r = drawStream(hl, d, e, c);
  draw.text = false;
  return r;
}
