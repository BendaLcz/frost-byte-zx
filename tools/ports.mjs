// Which I/O ports does the original read/write? (title screen, N frames)
import { boot, frame } from "./machine.mjs";
const m = boot(); const rd = new Map(), wr = new Map();
const oi = m.inPort.bind(m); m.inPort = (p) => { rd.set(p, (rd.get(p) ?? 0) + 1); return oi(p); };
const po = m.portOut; m.portOut = (p, v, t) => { wr.set(p & 255, (wr.get(p & 255) ?? 0) + 1); po(p, v, t); };
frame(m, +(process.argv[2] ?? 60));
console.log("reads", [...rd].map(([p, n]) => p.toString(16) + ":" + n).join(" "));
console.log("writes", [...wr].map(([p, n]) => p.toString(16) + ":" + n).join(" "));
console.log("IM", m.im, "iff", m.iff1, "I", m.i);
