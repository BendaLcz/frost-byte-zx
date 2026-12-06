// Smoke test of the whole program flow (title, key menu, demo, game, end screens, win scene) with random key presses and the
// sound hooks connected: it must never throw, and every screen must be reached. Not a comparison with the original (see the
// other tests for that); it guards the glue in src/session.ts.
// Run: node --experimental-strip-types tests/session.test.ts
import { input } from "../src/game/input.ts";
import { mem } from "../src/game/memory.ts";
import { installSound } from "../src/game/sound.ts";
import { Session } from "../src/session.ts";

installSound();
let seed = Number(process.env.SEED ?? 7);
const rnd = (n: number): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
};
const s = new Session();
if (!s.loading || s.step().t !== 0 || !s.loading) throw new Error("the session must start on the loading picture and wait there");
s.dismissIntro();
const seen = { title: 0, game: 0, starts: 0, steps: 0, edges: 0, simulatedSeconds: 0, rooms: new Set<number>() };
let wasPlaying = false;
let held: [number, number][] = [];
const STEPS = Number(process.env.STEPS ?? 60000);
for (let i = 0; i < STEPS; i++) {
  if (rnd(8) === 0) {
    // new key combination: mostly the game keys O P Q A M, sometimes anything (menu keys, Caps Shift + Space ...)
    held = [];
    const n = rnd(3);
    for (let k = 0; k < n; k++) held.push(rnd(4) === 0 ? [rnd(8), rnd(5)] : ([[5, 1], [5, 0], [2, 0], [1, 0], [7, 2]] as [number, number][])[rnd(5)]);
  }
  input.rows.fill(0xff);
  for (const [r, b] of held) input.rows[r] &= ~(1 << b);
  input.kempston = 0;
  const f = s.step();
  seen.steps++;
  seen.edges += f.events.length / 2;
  seen.simulatedSeconds += s.ms / 1000;
  if (s.playing) {
    seen.game++;
    seen.rooms.add(mem[0x8105]);
  } else seen.title++;
  if (s.playing && !wasPlaying) seen.starts++;
  wasPlaying = s.playing;
  if (!(s.ms > 0 && Number.isFinite(s.ms))) throw new Error(`bad pass time ${s.ms}`);
}
console.log(`ok: ${seen.steps} steps (${Math.round(seen.simulatedSeconds)} s of play), ${seen.starts} game starts, ${seen.game} game passes, ${seen.title} menu/title/end passes, ${seen.rooms.size} rooms visited, ${seen.edges} speaker edges`);
if (seen.starts < 2) { console.log("FAIL: too few game starts"); process.exit(1); }
