// node --experimental-strip-types tools/screens.ts : README screenshots (docs/img/*.png) drawn by the port
import { mem } from "../src/game/memory.ts";
import { titleScreen } from "../src/game/title.ts";
import { endScreen } from "../src/game/endscreens.ts";
import { loopIteration, startGame } from "../src/game/game.ts";
import { ROOM } from "../src/game/player.ts";
import { loadRoom } from "../src/game/room.ts";
import { writePng } from "./png.mjs";
const PAL = [[0,0,0],[0,0,205],[205,0,0],[205,0,205],[0,205,0],[0,205,205],[205,205,0],[205,205,205],[0,0,0],[0,0,255],[255,0,0],[255,0,255],[0,255,0],[0,255,255],[255,255,0],[255,255,255]];
function shot(file: string, scale = 2): void {
  const W = 256 * scale, H = 192 * scale, px = new Uint8Array(W * H * 3);
  for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) {
    const a = mem[0x5800 + (y >> 3) * 32 + (x >> 3)];
    const addr = 0x4000 | ((y & 0xc0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | (x >> 3);
    const bit = (mem[addr] >> (7 - (x & 7))) & 1, br = (a & 64) >> 3;
    const c = PAL[bit ? (a & 7) | br : ((a >> 3) & 7) | br];
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) px.set(c, ((y * scale + dy) * W + x * scale + dx) * 3);
  }
  writePng(file, W, H, px);
  console.log("wrote", file);
}
const t = titleScreen();
t.next();
shot("docs/img/title.png");
startGame();
shot("docs/img/start.png");
mem[ROOM] = +(process.argv[2] ?? 12);
loadRoom(mem[ROOM]);
for (let i = 0; i < 40; i++) try { loopIteration(); } catch { break; }
shot("docs/img/room.png");
const e = endScreen("escaped");
e.next();
shot("docs/img/end.png");
