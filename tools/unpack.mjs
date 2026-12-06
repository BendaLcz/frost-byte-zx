// Emulates the tape loader's tail (checksum + decrypt stub) on the decoded tape block and writes work/ram.bin
import { readFileSync, writeFileSync } from "node:fs";
import { Z80 } from "./z80.mjs";
const blk = readFileSync("work/block2.bin");
const m = new Z80();
m.mem.set(blk, 0x4000);
const sig = [0x21, 0x00, 0x40, 0x01, 0x24, 0xbf, 0x3e, 0x00, 0x86];
let at = -1;
for (let a = 0x4000; a < 0x4000 + blk.length - sig.length; a++) if (sig.every((v, i) => m.mem[a + i] === v)) { at = a; break; }
console.log("checksum loop at", at.toString(16));
m.pc = at; m.sp = 0x5b00; m.mem[0x38] = 0xfb; m.mem[0x39] = 0xc9;
let n = 0;
while (m.pc !== 0x5b94 && n++ < 5e6) m.step();
console.log("reached", m.pc.toString(16), "steps", n, "A(checksum result)", m.a);
writeFileSync("work/ram.bin", m.mem);
// Stage 2: the $5B80 routine decrypts $5B97.. using the R register; run until it returns and the game body starts.
n = 0;
while (m.pc !== 0x5b97 && n++ < 5e6) m.step();
console.log("stage2 decrypted, pc", m.pc.toString(16), "steps", n);
writeFileSync("work/ram2.bin", m.mem);
