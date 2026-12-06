// node tools/spritesheet.mjs <firstFrame> <count> <out.png> : frames at $A59C + n*$60 (16 rows x [3 mask, 3 pixel] bytes)
import { readFileSync } from "node:fs"; import { writePng } from "./png.mjs";
const m = readFileSync("work/game.bin"); const first = +process.argv[2] ?? 0, count = +process.argv[3] ?? 64;
const COLS = 16, CW = 28, CH = 20, W = COLS * CW, H = Math.ceil(count / COLS) * CH, px = new Uint8Array(W * H * 3).fill(40);
for (let i = 0; i < count; i++) {
  const base = 0xa59c + (first + i) * 0x60, ox = (i % COLS) * CW + 2, oy = Math.floor(i / COLS) * CH + 2;
  for (let r = 0; r < 16; r++) for (let b = 0; b < 3; b++) { const mask = m[base + r * 6 + b], dat = m[base + r * 6 + 3 + b];
    for (let k = 0; k < 8; k++) { const x = ox + b * 8 + k, y = oy + r, o = (y * W + x) * 3; const opaque = !((mask >> (7 - k)) & 1), on = (dat >> (7 - k)) & 1;
      const c = !opaque ? [40, 40, 40] : on ? [255, 255, 255] : [0, 0, 0]; px.set(c, o); } }
}
writePng(process.argv[4], W, H, px); console.log("ok", W, H);
