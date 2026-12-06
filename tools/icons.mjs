// Draws the PWA icons (public/icons) the way the sibling remakes do: a 128x128 piece of the game's own scenery, scaled up.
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

const G = 128, canvas = Array.from({ length: G * G }, () => [0, 0, 0]);
const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < G && y < G) canvas[y * G + x] = c; };
// walls: the right wall of room 0 (x 240..255), mirrored for the left
// (only the grey rock; the room's wall column also holds a few non-rock cells near the floor)
for (let y = 0; y < G; y++) for (let x = 0; x < 16; x++) {
  const c = at(room0, 240 + x, y);
  if (c[0] === 205 && c[1] === 205 && c[2] === 205) { put(G - 16 + x, y, c); put(15 - x, y, c); }
}
// ceiling: room 0's rock ceiling and stalactite fringe
for (let y = 0; y < 22; y++) for (let x = 0; x < G; x++) { const c = at(room0, 48 + x, y); if (c[0] || c[1] || c[2]) put(x, y, c); }
// the same rock closes the frame at the bottom (the ceiling turned upside down)
for (let y = 0; y < 20; y++) for (let x = 0; x < G; x++) { const c = at(room0, 48 + x, y); if (c[0] || c[1] || c[2]) put(x, G - 1 - y, c); }
// the cage with the creature and the snow under it, centred in the cave
for (let y = 24; y < 96; y++) for (let x = 160; x < 240; x++) put(x - 160 + 24, y - 24 + 34, at(room0c, x, y));
// the snow heap under the cage (room 0, y 80..95, x 148..239): keep what is not cage
for (let y = 80; y < 96; y++) for (let x = 150; x < 240; x++) { const c = at(room0, x, y); if (c[0] || c[1] || c[2]) put(x - 160 + 24, y - 24 + 34, c); }

// the snow heap under the cage is ragged and uneven in the room: keep its right half (the sparser end) and mirror it onto the left, so both
// ends look alike and nothing sticks out beyond the cage's width. The middle of the left half is taken one row lower, so the two halves
// do not look stamped from one die.
const heap = canvas.slice(); // right half as it is
for (let y = 90; y < 108; y++) for (let x = 16; x < 64; x++) {
  if (x < 24) { canvas[y * G + x] = [0, 0, 0]; continue; } // x < 16 is the rock wall
  const dy = x >= 34 && x < 58 ? 1 : 0;
  canvas[y * G + x] = heap[(y + dy) * G + (G - 1 - x)];
}

// The room's wall is one scalloped tile repeated every 24 rows, so its inner edge pinches in at regular intervals and the repeats show as
// layers. Even the edge out: every row's edge is raised to the mean edge of the surrounding repeat (roughened a little),
// the new pixels being rock with a few gaps like the rest of the wall. The right wall is the mirror image of the left one.
const isGrey = (c) => c[0] === 205 && c[1] === 205 && c[2] === 205;
const edge = new Array(G).fill(0); // innermost rock pixel of the left wall per row
for (let y = 0; y < G; y++) for (let x = 0; x < 24; x++) if (isGrey(canvas[y * G + x])) edge[y] = x;
const closed = edge.map((_, y) => { let t = 0; for (let k = -12; k <= 12; k++) t += edge[Math.min(G - 1, Math.max(0, y + k))]; return Math.round(t / 25) + 1; }); // mean over one repeat
for (let y = 24; y < 100; y++) {
  const target = closed[y] + (((y * 11) ^ (y >> 2)) % 3) - 1;
  for (let x = edge[y] + 1; x <= target; x++) {
    if ((((x * 5 + y * 9) ^ (x * y)) & 3) === 0) continue; // leave a gap now and then
    canvas[y * G + x] = [205, 205, 205];
    canvas[y * G + (G - 1 - x)] = [205, 205, 205];
  }
}

// the side walls are a touch denser than in the room: the inner edge grows by one pixel on about every second row (fixed pattern)
const grey = (c) => c[0] === 205 && c[1] === 205 && c[2] === 205;
const before = canvas.slice();
for (let y = 18; y < 110; y++) for (let x = 6; x < 26; x++) {
  const h = ((x * 7 + y * 13) ^ (y * 5)) & 7;
  if (h >= 4) continue;
  const lx = x, rx = G - 1 - x;
  if (!before[y * G + lx].some((v) => v) && grey(before[y * G + lx - 1])) canvas[y * G + lx] = [205, 205, 205];
  if (!before[y * G + rx].some((v) => v) && grey(before[y * G + rx + 1])) canvas[y * G + rx] = [205, 205, 205];
}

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
