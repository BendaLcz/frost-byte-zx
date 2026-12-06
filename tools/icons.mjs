// Draws the PWA icons (public/icons) the way the sibling remakes do: a 136x136 piece of the game's own scenery, scaled up.
// The frost levels' cave (rock ceiling, walls and floor, snow) frames the caged yellow creature from room 0; the maskable icon is the
// same picture (the cage sits well inside the safe circle).
// node --experimental-strip-types tools/icons.mjs [outDir]   (default public/icons)
import { mkdirSync } from "node:fs";
import { mem } from "../src/game/memory.ts";
import { loopIteration, startGame } from "../src/game/game.ts";
import { ROOM } from "../src/game/player.ts";
import { loadRoom } from "../src/game/room.ts";
import { drawSprite } from "../src/game/sprites.ts";
import { writePng } from "./png.mjs";

const PAL = [[0,0,0],[0,0,205],[205,0,0],[205,0,205],[0,205,0],[0,205,205],[205,205,0],[205,205,205],[0,0,0],[0,0,255],[255,0,0],[255,0,255],[0,255,0],[0,255,255],[255,255,0],[255,255,255]];
const snapshot = () => {
  const s = [];
  for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) {
    const a = mem[0x5800 + (y >> 3) * 32 + (x >> 3)];
    const addr = 0x4000 | ((y & 0xc0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | (x >> 3);
    const bit = (mem[addr] >> (7 - (x & 7))) & 1, br = (a & 64) >> 3;
    s.push(PAL[bit ? (a & 7) | br : ((a >> 3) & 7) | br]);
  }
  return s;
};
const at = (s, x, y) => s[y * 256 + x];

// room 0: the cage block is 80x56 pixels at (160,24). The room's prisoner is marked as already rescued so the cage is drawn empty, then the
// yellow creature (sprite frame 1, as in the game) is drawn in front of the bars at x 45 (x4 px), y 64.
startGame();
mem[0x82bc] |= 0x80;
mem[ROOM] = 0;
loadRoom(0);
for (let i = 0; i < 40; i++) try { loopIteration(); } catch { break; }
const room0 = snapshot();
drawSprite(1, 45, 64, 0x4000);
const room0c = snapshot(); // with the creature
// the cage block lacks its bottom-left corner in the room: repeat the bar, foot and rail of the column four bars to the right (pitch 12 px,
// clear of the creature) over it
for (let y = 60; y < 80; y++) for (let x = 160; x < 171; x++) room0c[y * 256 + x] = room0c[y * 256 + x + 48];

// 128x128 picture (4x for the 512 icon): rock frame (29 rows top and bottom, 16 columns each side) round the 80x69 cage-and-snow block (the snow heap is cut to 13 rows)
const G = 128, WALL = 16, BAND = 29, GX = 24, GY = 29;
const canvas = Array.from({ length: G * G }, () => [0, 0, 0]);
const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < G && y < G) canvas[y * G + x] = c; };
const isGrey = (c) => c[0] === 205 && c[1] === 205 && c[2] === 205;
// walls: the right wall of room 0 (x 240..255, only the grey rock), mirrored for the left. i counts from the inner edge.
for (let y = 0; y < G; y++) for (let i = 0; i < WALL; i++) {
  const c = at(room0, 240 + i, y);
  if (isGrey(c)) { put(G - WALL + i, y, c); put(WALL - 1 - i, y, c); }
}
// ceiling: room 0's rock ceiling and stalactite fringe, stretched from 22 to 26 rows (every sixth row is repeated, so there is no separate straight band); the same rock
// closes the frame at the bottom (turned upside down)
for (let n = 0; n < BAND; n++) for (let x = 0; x < G; x++) {
  const c = at(room0, 48 + x, Math.floor((n * 22) / BAND));
  // thin the rock out a little (a fixed pattern, not on the outer rows), so the thicker band stays airy
  const thin = n >= 3 && (((x * 7 + n * 11) ^ (x * n)) & 7) === 0;
  if (!thin && (c[0] || c[1] || c[2])) { put(x, n, c); put(x, G - 1 - n, c); }
}
// the cage with the creature and the snow under it, centred in the cave
for (let y = 24; y < 93; y++) for (let x = 160; x < 240; x++) put(x - 160 + GX, y - 24 + GY, at(room0c, x, y));
for (let y = 80; y < 93; y++) for (let x = 160; x < 240; x++) { const c = at(room0, x, y); if (c[0] || c[1] || c[2]) put(x - 160 + GX, y - 24 + GY, c); }

// the snow heap under the cage is ragged and uneven in the room: keep its right half (the sparser end) and mirror it onto the left, so both
// ends look alike. The middle of the left half is taken one row lower, so the two halves do not look stamped from one die.
const heap = canvas.slice();
for (let y = GY + 56; y < GY + 69; y++) for (let x = GX; x < G / 2; x++) {
  const dy = x >= GX + 6 && x < GX + 30 ? 1 : 0;
  canvas[y * G + x] = heap[(y + dy) * G + (G - 1 - x)];
}

// The room's wall is one scalloped tile repeated every 24 rows, so its inner edge pinches in at regular intervals and the repeats show as
// layers. Even the edge out: every row's edge is raised to the mean edge of the surrounding repeat (roughened a little), the new pixels being
// rock with a few gaps like the rest of the wall. The right wall is the mirror image of the left one.
const edge = new Array(G).fill(0); // innermost rock pixel of the left wall per row
for (let y = 0; y < G; y++) for (let x = 0; x < WALL + 6; x++) if (isGrey(canvas[y * G + x])) edge[y] = x;
const closed = edge.map((_, y) => { let t = 0; for (let k = -12; k <= 12; k++) t += edge[Math.min(G - 1, Math.max(0, y + k))]; return Math.round(t / 25) + 1; });
for (let y = BAND + 4; y < G - BAND - 4; y++) {
  const target = closed[y] + (((y * 11) ^ (y >> 2)) % 3) - 1;
  for (let x = edge[y] + 1; x <= target; x++) {
    if ((((x * 5 + y * 9) ^ (x * y)) & 3) === 0) continue; // leave a gap now and then
    canvas[y * G + x] = [205, 205, 205];
    canvas[y * G + (G - 1 - x)] = [205, 205, 205];
  }
}

// the side walls are a touch denser than in the room: the inner edge grows by one pixel on about every second row (fixed pattern)
const before = canvas.slice();
for (let y = BAND - 6; y < G - BAND + 6; y++) for (let x = 8; x < WALL + 10; x++) {
  if ((((x * 7 + y * 13) ^ (y * 5)) & 7) >= 4) continue;
  const lx = x, rx = G - 1 - x;
  if (!before[y * G + lx].some((v) => v) && isGrey(before[y * G + lx - 1])) canvas[y * G + lx] = [205, 205, 205];
  if (!before[y * G + rx].some((v) => v) && isGrey(before[y * G + rx + 1])) canvas[y * G + rx] = [205, 205, 205];
}

// a few notches where the wall meets the ceiling and the bottom rock get a grey pixel or two (picked by eye, in x,y of this picture): the
// top-left corner, the wall joins on the left and right (the right one mirrors the left), and the foot of the bottom-right fringe
const FILL = [
  [0, 0], [0, 1], [4, 2], [6, 3], [4, 4], [1, 5],
  [12, 31], [13, 31], [9, 32], [10, 32], [11, 32], [12, 32], [13, 32], [14, 32], [10, 33],
  [115, 31], [114, 31], [113, 32], [114, 32], [115, 32], [116, 32], [117, 32], [118, 32], [117, 33],
  [112, 115], [111, 115], [110, 116], [111, 116], [112, 116], [113, 116],
];
for (const [x, y] of FILL) canvas[y * G + x] = [205, 205, 205];

// scale up (nearest for 512 = 4x, box average for the smaller sizes)
function scaled(size) {
  const px = new Uint8Array(size * size * 3), k = G / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let sy = Math.floor(y * k); sy < Math.max(Math.floor(y * k) + 1, Math.ceil((y + 1) * k)); sy++)
      for (let sx = Math.floor(x * k); sx < Math.max(Math.floor(x * k) + 1, Math.ceil((x + 1) * k)); sx++) {
        const c = canvas[Math.min(G - 1, sy) * G + Math.min(G - 1, sx)]; r += c[0]; g += c[1]; b += c[2]; n++;
      }
    px.set([r / n, g / n, b / n], (y * size + x) * 3);
  }
  return px;
}
const dir = process.argv[2] ?? "public/icons";
mkdirSync(dir, { recursive: true });
for (const [name, size] of [["icon-512", 512], ["icon-192", 192], ["apple-touch-icon", 180], ["icon-maskable-512", 512]]) writePng(`${dir}/${name}.png`, size, size, scaled(size));
console.log("icons written to", dir);
