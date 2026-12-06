// work/ram2.bin (game image after both decryption stages) becomes work/game.bin, the image all tools boot from.
import { copyFileSync } from "node:fs";
copyFileSync("work/ram2.bin", "work/game.bin");
console.log("work/game.bin written");
