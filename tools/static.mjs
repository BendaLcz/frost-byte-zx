// Recursive-descent listing seeded from traced code (work/exec.bin) and the entry point.
// Output: work/static.txt (listing) and work/map.txt (memory map: code / data read / variables / untouched).
import { readFileSync, writeFileSync } from "node:fs"; import { dis } from "./dis.mjs"; import { NAMES } from "./names.mjs";
const LO = 0x5b00, HI = 0xfe31;
const mem = new Uint8Array(65536); mem.set(readFileSync("work/game.bin"));
const ex = readFileSync("work/exec.bin"), rd = readFileSync("work/rd.bin"), wr = readFileSync("work/wr.bin");
const seen = new Uint8Array(65536), starts = new Set(), labels = new Set(), q = [0x8000];
for (let a = LO; a < HI; a++) if (ex[a] === 1) q.push(a);
const extra = (process.argv[2] ?? "").split(",").filter(Boolean).map((x) => parseInt(x, 16)); q.push(...extra);
while (q.length) {
  let a = q.pop();
  while (a >= LO && a < HI && !seen[a]) {
    const d = dis(mem, a); if (d.text.startsWith("db")) break;
    seen[a] = 1; starts.add(a); for (let i = 1; i < d.len; i++) seen[a + i] = 2;
    const t = d.text, mt = /\$([0-9A-F]{4})$/.exec(t);
    if (/^(call|jp|jr|djnz)/.test(t) && mt) { const tg = parseInt(mt[1], 16); q.push(tg); labels.add(tg); }
    if (/^(jp \$|jr \$|ret$|reti|retn|jp \(|rst)/.test(t)) break;
    a += d.len;
  }
}
const hex = (v) => v.toString(16).toUpperCase().padStart(4, "0"), out = []; let prev = -1;
for (let a = LO; a < HI; a++) if (starts.has(a)) {
  const d = dis(mem, a); if (a !== prev) out.push("");
  if (NAMES[a]) out.push(`; ${NAMES[a][0]} - ${NAMES[a][1]}`);
  if (labels.has(a)) out.push(`L${hex(a)}:`);
  out.push(`  ${hex(a)}  ${[...mem.subarray(a, a + d.len)].map((v) => v.toString(16).padStart(2, "0")).join(" ").padEnd(11)} ${d.text}`);
  prev = a + d.len;
}
writeFileSync("work/static.txt", out.join("\n"));
writeFileSync("work/code_mask.bin", seen); // 1/2 = instruction byte (reached by trace or descent), 0 = data
// classify each byte: C code, D data read, V written (variable), . untouched, Z zero/untouched
const cls = (a) => seen[a] ? "C" : wr[a] ? "V" : rd[a] ? "D" : mem[a] === 0 ? "z" : ".";
const lines = []; let s = LO, c = cls(LO);
for (let a = LO + 1; a <= HI; a++) { const k = a < HI ? cls(a) : "!"; if (k !== c) { lines.push(`${hex(s)}-${hex(a - 1)} ${c} ${a - s}`); s = a; c = k; } }
// merge tiny runs into neighbours for readability
writeFileSync("work/map.txt", lines.join("\n"));
let code = 0; for (let a = LO; a < HI; a++) if (seen[a]) code++;
console.log("code bytes", code, "labels", labels.size, "runs", lines.length);
