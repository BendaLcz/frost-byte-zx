// ZXBeeper with a fake AudioContext, through a jump (which leaves the speaker high, as in the original) and quiet passes:
// the passes after it must be silence (a speaker held high is DC, not sound), and the buffers must abut without gaps.
// Run: node --experimental-strip-types tests/beeper.test.ts
import { installSound, flush } from "../src/game/sound.ts";
import { startGame, loopIteration } from "../src/game/game.ts";
import { input } from "../src/game/input.ts";
const scheduled: { at: number; data: Float32Array }[] = [];
let clock = 0;
class FakeCtx {
  sampleRate = 48000; state = "running"; destination = {};
  get currentTime() { return clock; }
  createBiquadFilter() { return { type: "", frequency: { value: 0 }, connect() {} }; }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createBuffer(_c: number, n: number) { const data = new Float32Array(n); return { data, copyToChannel(d: Float32Array) { data.set(d); } }; }
  createBufferSource() { const o: any = { connect() {}, start(at: number) { scheduled.push({ at, data: o.buffer.data }); } }; return o; }
  resume() {}
}
(globalThis as any).window = { AudioContext: FakeCtx };
const { ZXBeeper } = await import("../src/zx/beeper.ts");
const b = new ZXBeeper(); b.unlock();
installSound(); input.rows.fill(0xff); startGame();
for (let i = 0; i < 5; i++) { loopIteration(); const f = flush(); b.play(f.events, f.t, f.startLevel); clock += f.t / 3.5e6; }
const log: { i: number; edges: number; buffers: number; max: number }[] = [];
for (let i = 0; i < 10; i++) {
  input.rows.fill(0xff); if (i === 0) input.rows[2] &= ~1;
  loopIteration(); const f = flush();
  const before = scheduled.length;
  b.play(f.events, f.t, f.startLevel); clock += f.t / 3.5e6;
  const s = scheduled.slice(before);
  const d = s[0]?.data;
  log.push({ i, edges: f.events.length / 2, buffers: s.length, max: d ? Math.max(...d.map(Math.abs)) : 0 });
}
// continuity: consecutive buffers must abut exactly
let gaps = 0; for (let i = 1; i < scheduled.length; i++) { const p = scheduled[i - 1]; if (Math.abs(p.at + p.data.length / 48000 - scheduled[i].at) > 1e-9) gaps++; }
const jump = log[0], quiet = log.slice(2);
const ok = jump.edges === 75 && jump.max > 0.9 && quiet.every((p) => p.edges === 0 && p.buffers === 0) && gaps <= 1;
console.log(ok ? `ok: jump rendered (peak ${jump.max.toFixed(2)}), ${quiet.length} quiet passes after it silent, buffers abut (${scheduled.length} buffers)` : `FAIL: ${JSON.stringify(log)} gaps ${gaps}`);
process.exit(ok ? 0 : 1);
