// node --experimental-strip-types tools/roomsheet.ts <out.png> [cols] : contact sheet of all 50 rooms drawn by the port
import { mem } from "../src/game/memory.ts";
import { ROOM_COUNT, clearScreenAndHud, loadRoom } from "../src/game/room.ts";
import { writePng } from "./png.mjs";
const PAL = [[0,0,0],[0,0,205],[205,0,0],[205,0,205],[0,205,0],[0,205,205],[205,205,0],[205,205,205],[0,0,0],[0,0,255],[255,0,0],[255,0,255],[0,255,0],[0,255,255],[255,255,0],[255,255,255]];
const cols = +(process.argv[3] ?? 10), RW = 256, RH = 144, W = cols * (RW + 4), H = Math.ceil(ROOM_COUNT / cols) * (RH + 4);
const px = new Uint8Array(W * H * 3).fill(60);
clearScreenAndHud();
for (let room = 0; room < ROOM_COUNT; room++) {
  loadRoom(room);
  const ox = (room % cols) * (RW + 4) + 2, oy = Math.floor(room / cols) * (RH + 4) + 2;
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    const a = mem[0x5800 + (y >> 3) * 32 + (x >> 3)];
    const addr = 0x4000 | ((y & 0xc0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | (x >> 3);
    const bit = (mem[addr] >> (7 - (x & 7))) & 1, br = (a & 64) >> 3;
    px.set(PAL[bit ? (a & 7) | br : ((a >> 3) & 7) | br], ((oy + y) * W + ox + x) * 3);
  }
}
writePng(process.argv[2], W, H, px); console.log("ok", W, H);
