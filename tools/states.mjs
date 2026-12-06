// Screenshots of special screens in the original: node tools/states.mjs
import { boot, frame, png } from "./machine.mjs";
function atState(name, setup, until, frames = 30) {
  const m = boot(); m.keys.fill(0xff); frame(m, 100);
  m.keys[7] &= ~4; frame(m, 60); m.keys.fill(0xff); frame(m, 20); // start the game (fire = M)
  setup(m); for (let f = 0; f < frames; f++) frame(m, 1);
  png(m, `work/state_${name}.png`, 2); console.log(name, "pc", m.pc.toString(16));
}
atState("gameover", (m) => { m.sp = 0; m.pc = 0x85b9; }, 0);
atState("timeup", (m) => { m.pc = 0x85ad; }, 0);
atState("escaped", (m) => { m.pc = 0x85a1; }, 0);
atState("win", (m) => { m.pc = 0x81f5; }, 0, 40);
// K = define keys menu
{ const m = boot(); frame(m, 100); m.keys[6] &= ~4; frame(m, 30); png(m, "work/state_menuK.png", 2); console.log("K pc", m.pc.toString(16)); }
