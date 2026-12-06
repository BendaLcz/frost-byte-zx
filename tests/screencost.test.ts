// T-states per pass of the title, demo and win-scene loops in the port against the original's (measured with
// tools/timing_title.mjs, tools/timing_party.mjs): these screens pace the host, so a missing delay makes them run too fast.
import { titleScreen } from "../src/game/title.ts";
import { winScene } from "../src/game/endscreens.ts";
import { flush } from "../src/game/sound.ts";
import { input } from "../src/game/input.ts";

input.rows.fill(0xff);
const acc: Record<string, number[]> = {};
function run(g: Generator<string, unknown>, n: number): void {
  let prev = "";
  for (let i = 0; i < n; i++) {
    const r = g.next();
    const f = flush();
    if (r.done) break;
    if (r.value === prev && f.t < 200000) (acc[r.value] ??= []).push(f.t); // not the first pass of a screen, not a room load
    prev = r.value;
  }
}
run(titleScreen(), 1700); // 1000 title passes, then the demo
run(winScene(), 300);
const ORIGINAL: Record<string, number> = { title: 105533, demo: 127766, party: 110474 };
let ok = true;
for (const k in ORIGINAL) {
  const v = acc[k] ?? [];
  const mean = v.reduce((a, b) => a + b, 0) / (v.length || 1);
  const err = (mean - ORIGINAL[k]) / ORIGINAL[k];
  const good = v.length > 100 && Math.abs(err) < 0.01;
  ok &&= good;
  console.log(`${good ? "ok" : "FAIL"}: ${k} pass ${Math.round(mean)} T (original ${ORIGINAL[k]}, ${(err * 100).toFixed(2)} %, n ${v.length})`);
}
process.exit(ok ? 0 : 1);
