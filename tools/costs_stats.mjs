// Mean / spread of the per-routine costs in work/costs.jsonl (written by tools/costs.mjs).
import { readFileSync } from "node:fs";
const r = readFileSync("work/costs.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
for (const k of ["input", "enemies", "shot", "items", "player", "second", "shot2", "portals", "restart", "time", "prisoners", "effects"]) {
  const v = r.map((x) => x[k] ?? 0);
  const mean = v.reduce((a, b) => a + b) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  console.log(k.padEnd(10), Math.round(mean), "sd", Math.round(sd), "min", Math.min(...v), "max", Math.max(...v));
}
