import { ZXScreen } from "./zx/zxScreen.ts";
import { ZXBeeper } from "./zx/beeper.ts";
import { mem, rw } from "./game/memory.ts";
import { input, KEY_BUFFER } from "./game/input.ts";
import { installSound } from "./game/sound.ts";
import { CONTROL, KEYS as KEY_TABLE } from "./game/player.ts";
import { Session } from "./session.ts";
import { FONT } from "./game/stream.ts";
import { setTitleTouchHint } from "./game/title.ts";
import "./style.css";

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = byId<HTMLCanvasElement>("zx-canvas");
const screen = new ZXScreen(canvas);
const beeper = new ZXBeeper();
installSound();
const session = new Session();
const SVG_NS = "http://www.w3.org/2000/svg";
/** `text` in the game's font ($DB15) as a crisp SVG path, coloured by CSS; `tall`: each pixel row doubled like the game's own text (8x16 a glyph), else 8x8. */
function gameTextSvg(text: string, svg: SVGSVGElement, tall: boolean): void {
  const k = tall ? 2 : 1;
  let d = "";
  Array.from(text).forEach((ch, i) => {
    const glyph = FONT + ch.charCodeAt(0) * 8;
    for (let r = 0; r < 8; r++) {
      const v = mem[glyph + r];
      for (let b = 0; b < 8; ) {
        if (!((v >> (7 - b)) & 1)) { b++; continue; }
        let e = b;
        while (e < 8 && (v >> (7 - e)) & 1) e++;
        d += `M${i * 8 + b} ${r * k}h${e - b}v${k}h${b - e}z`;
        b = e;
      }
    }
  });
  const w = text.length * 8;
  svg.setAttribute("viewBox", `0 0 ${w} ${8 * k}`);
  svg.style.setProperty("--w", String(w));
  svg.replaceChildren(document.createElementNS(SVG_NS, "path"));
  svg.firstElementChild!.setAttribute("d", d);
}
/** Touch keys, MENU and the options panel (phones) show their labels in the game's font: each label gets an SVG twin, kept in step by `setLabel`. Key labels are single height. */
const gameLabels = new Map<Element, SVGSVGElement>();
function gameLabel(el: Element): void {
  let svg = gameLabels.get(el);
  if (!svg) {
    svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "gl");
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("aria-hidden", "true");
    el.after(svg);
    gameLabels.set(el, svg);
  }
  gameTextSvg(el.textContent ?? "", svg, !el.matches(".ice-label, .opt-key-label"));
}
document.querySelectorAll(".top-bar .btn-label, .top-bar .brand-title, .top-bar .brand-paused, .ice-label, .opt-key-label").forEach(gameLabel);
const setLabel = (id: string, text: string): void => {
  const el = byId(id);
  el.textContent = text;
  if (gameLabels.has(el)) gameLabel(el);
};

// ---- Keyboard: the Spectrum matrix (half-row i, bit 0 first), plus arrows as aliases for the default O P Q A ----
const MATRIX = [
  ["ShiftLeft", "KeyZ", "KeyX", "KeyC", "KeyV"],
  ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG"],
  ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT"],
  ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"],
  ["Digit0", "Digit9", "Digit8", "Digit7", "Digit6"],
  ["KeyP", "KeyO", "KeyI", "KeyU", "KeyY"],
  ["Enter", "KeyL", "KeyK", "KeyJ", "KeyH"],
  ["Space", "ControlLeft", "KeyM", "KeyN", "KeyB"],
];
const CODES: Record<string, [number, number]> = {};
MATRIX.forEach((r, i) => r.forEach((code, bit) => (CODES[code] = [i, bit])));
CODES.ShiftRight = CODES.ShiftLeft;
CODES.AltLeft = CODES.ControlLeft;
const ALIASES: Record<string, string> = { ArrowLeft: "KeyO", ArrowRight: "KeyP", ArrowUp: "KeyQ", ArrowDown: "KeyA", Backspace: "Digit0" };
const down = new Set<string>();

// ---- Touch: the game actions, mapped onto whatever keys (or the Kempston stick) the game currently uses ----
type Action = "left" | "right" | "up" | "down" | "fire";
const ACTIONS: Action[] = ["left", "right", "up", "down", "fire"]; // the order of the game's key table at $892F
const KEMPSTON_BIT: Record<Action, number> = { left: 2, right: 1, up: 8, down: 4, fire: 0x10 };
const touch: Record<Action, boolean> = { left: false, right: false, up: false, down: false, fire: false };
/** A touch shorter than one pass of the game would never be seen: it is kept until the next pass has read it. */
let stepCount = 0;
const lingering = new Map<Action, number>();

/** Recompute the keyboard rows the game reads from the physical keys and the touch controls. */
function applyInput(): void {
  input.rows.fill(0xff);
  input.kempston = 0;
  for (const code of down) {
    const k = CODES[ALIASES[code] ?? code];
    if (k) input.rows[k[0]] &= ~(1 << k[1]);
  }
  const joystick = mem[CONTROL] !== 0;
  ACTIONS.forEach((a, i) => {
    if (!touch[a]) return;
    if (joystick) input.kempston |= KEMPSTON_BIT[a];
    const entry = KEY_TABLE + i * 3; // address in the key buffer, mask
    const row = rw(entry) - KEY_BUFFER;
    if (row >= 0 && row < 8) input.rows[row] &= ~mem[entry + 2];
  });
}
const setTouch = (a: Action, on: boolean): void => {
  if (on) {
    lingering.delete(a);
    touch[a] = true;
  } else if (touch[a]) lingering.set(a, stepCount + 1); // released after the next pass has seen it
};

// ---- Options: pause, sound, CRT, fullscreen ----
let paused = false;
let crt = localStorage.getItem("frostbyte-crt") === "1";
const crtOverlay = byId<HTMLDivElement>("crt");
const pausedBanner = byId<HTMLDivElement>("paused");
const pauseBtn = byId<HTMLButtonElement>("btn-pause");
const muteBtn = byId<HTMLButtonElement>("btn-mute");
const crtBtn = byId<HTMLButtonElement>("btn-crt");
const introPill = byId<HTMLDivElement>("intro-pill");
const introText = byId<HTMLCanvasElement>("intro-text");
let last = performance.now();
/** Scanline overlay: lies exactly over the canvas, one dark line per ZX pixel row. */
function layoutCrt(): void {
  const c = canvas.getBoundingClientRect();
  const s = byId("stage").getBoundingClientRect();
  crtOverlay.style.left = c.left - s.left + "px";
  crtOverlay.style.top = c.top - s.top + "px";
  crtOverlay.style.width = c.width + "px";
  crtOverlay.style.height = c.height + "px";
  crtOverlay.style.setProperty("--row", String(c.height / 256));
  document.documentElement.style.setProperty("--crt-row", c.height / 256 + "px"); // scanlines on the touch keys and panel
}
const setCrt = (on: boolean): void => {
  crt = on;
  localStorage.setItem("frostbyte-crt", on ? "1" : "0");
  crtOverlay.hidden = !on;
  canvas.classList.toggle("crt", on);
  introText.classList.toggle("crt", on);
  document.body.classList.toggle("crt", on);
  crtBtn.classList.toggle("active", on);
  setLabel("btn-crt-label", on ? "CRT ON" : "CRT OFF");
  if (on) layoutCrt();
};
new ResizeObserver(() => crt && layoutCrt()).observe(canvas);
addEventListener("resize", () => crt && layoutCrt());
const setPaused = (p: boolean): void => {
  paused = p;
  pausedBanner.hidden = !p;
  pauseBtn.classList.toggle("active", p);
  setLabel("btn-pause-label", p ? "RESUME" : "PAUSE");
  last = performance.now();
};
const toggleMute = (): void => {
  beeper.setMuted(!beeper.isMuted());
  muteBtn.classList.toggle("muted", beeper.isMuted());
  muteBtn.classList.toggle("active", !beeper.isMuted());
  setLabel("btn-mute-label", beeper.isMuted() ? "SOUND OFF" : "SOUND ON");
};

const coarse = matchMedia("(pointer: coarse)");
const portrait = matchMedia("(pointer: coarse) and (orientation: portrait)");

/** Touch or keyboard wording (title line, loading hint): follows the last input used, starting from the device type. */
let touchMode = coarse.matches;
setTitleTouchHint(touchMode);
function setTouchMode(on: boolean): void {
  if (touchMode === on) return;
  touchMode = on;
  setTitleTouchHint(on); // seen the next time the title is drawn
  layoutIntro();
}

// ---- The loading picture: shown until a key or a tap, with a hint in the game's own font ----
/** Draws `text` with the game's font ($DB15, 8x8 here, not double height) in white on a small black plate, one Spectrum pixel per glyph pixel. */
function drawGameText(c: HTMLCanvasElement, text: string): void {
  const pad = 2;
  c.width = text.length * 8 + pad * 2;
  c.height = 8 + pad * 2;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#fff";
  Array.from(text).forEach((ch, i) => {
    const glyph = FONT + ch.charCodeAt(0) * 8;
    for (let r = 0; r < 8; r++) for (let b = 0; b < 8; b++) if ((mem[glyph + r] >> (7 - b)) & 1) ctx.fillRect(pad + i * 8 + b, pad + r, 1, 1);
  });
  const k = canvas.getBoundingClientRect().width / 320;
  c.style.width = c.width * k + "px";
  c.style.height = c.height * k + "px";
}
/** The hint sits in the bottom border; on phones (border cropped) in the 16 border rows left visible under the picture while it is up. */
function layoutIntro(): void {
  if (introPill.hidden) return;
  drawGameText(introText, touchMode ? "TAP TO START" : "PRESS ANY KEY");
  const c = canvas.getBoundingClientRect();
  const st = byId("stage").getBoundingClientRect();
  const cropped = getComputedStyle(canvas).clipPath !== "none";
  introPill.style.left = c.left - st.left + c.width / 2 + "px";
  introPill.style.top = c.top - st.top + (c.height * (cropped ? 32 + 192 + 8 : 32 + 192 + 16)) / 256 + "px";
}
const showIntro = (on: boolean): void => {
  introPill.hidden = !on;
  document.body.classList.toggle("intro", on);
  layoutIntro();
  if (crt) layoutCrt();
};
const dismissIntro = (): void => {
  if (!session.loading) return;
  session.dismissIntro();
  showIntro(false);
};
new ResizeObserver(layoutIntro).observe(canvas);
addEventListener("resize", layoutIntro);
coarse.addEventListener("change", () => setTouchMode(coarse.matches));

addEventListener("keydown", (e) => {
  beeper.unlock();
  setTouchMode(false);
  if (e.code === "F1" || e.code === "Escape") {
    e.preventDefault();
    if (!e.repeat) setPaused(!paused);
    return;
  }
  if (e.code === "F2") {
    e.preventDefault();
    if (!e.repeat) toggleMute();
    return;
  }
  if (e.code === "F3") {
    e.preventDefault();
    if (!e.repeat) setCrt(!crt);
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (session.loading) {
    // any key leaves the picture; it is not passed on, so it cannot also start the game on the title
    if (!["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "Tab"].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) dismissIntro();
    }
    return;
  }
  if (CODES[ALIASES[e.code] ?? e.code]) {
    e.preventDefault();
    down.add(e.code);
  }
});
addEventListener("keyup", (e) => down.delete(e.code));
// leaving the window pauses (on a phone: opens the options panel, which pauses)
addEventListener("blur", () => {
  down.clear();
  clearTouch();
  if (coarse.matches) setOptionsOpen(true);
  else setPaused(true);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearTouch();
    if (coarse.matches) setOptionsOpen(true);
  }
});
addEventListener("pointerdown", (ev) => {
  beeper.unlock();
  if (ev.pointerType !== "mouse") setTouchMode(true);
}, { capture: true }); // before the handlers that may leave the loading picture, so the title is drawn with the right line
pauseBtn.addEventListener("click", () => setPaused(!paused));
muteBtn.addEventListener("click", toggleMute);
crtBtn.addEventListener("click", () => setCrt(!crt));

// ---- Fullscreen and landscape (phones) ----
const fsBtn = byId<HTMLButtonElement>("btn-full");
const forceLandscapeBtn = byId<HTMLButtonElement>("btn-force-landscape");
const standaloneQuery = matchMedia("(display-mode: standalone)");
const launchedInAppFullscreen = matchMedia("(display-mode: fullscreen)").matches && !document.fullscreenElement;
const isInstalledApp = (): boolean =>
  launchedInAppFullscreen || standaloneQuery.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const canUseFullscreen = (): boolean => {
  const d = document as Document & { webkitFullscreenEnabled?: boolean };
  return Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled);
};
async function tryLockLandscape(): Promise<void> {
  const o = window.screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  try {
    await o?.lock?.("landscape");
  } catch {
    // refused outside fullscreen / an installed app
  }
}
async function enterFullscreenLandscape(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
    await tryLockLandscape();
  } catch {
    // request denied
  }
}
const syncFsButtons = (): void => {
  const hide = isInstalledApp() || !canUseFullscreen();
  fsBtn.hidden = hide;
  forceLandscapeBtn.hidden = hide;
};
syncFsButtons();
standaloneQuery.addEventListener?.("change", syncFsButtons);
if (isInstalledApp()) void tryLockLandscape();
fsBtn.addEventListener("click", () => {
  fsBtn.blur();
  if (document.fullscreenElement) void document.exitFullscreen();
  else void enterFullscreenLandscape();
});
forceLandscapeBtn.addEventListener("click", () => {
  beeper.unlock();
  void enterFullscreenLandscape();
});
document.addEventListener("fullscreenchange", () => {
  const on = Boolean(document.fullscreenElement);
  fsBtn.classList.toggle("active", on);
  setLabel("btn-full-label", on ? "FULLSCREEN ON" : "FULLSCREEN OFF");
});

// ---- Options panel (phones): the toolbar lives behind a MENU key; opening it pauses the game ----
function setOptionsOpen(open: boolean): void {
  if (document.body.classList.contains("options-open") === open) return;
  document.body.classList.toggle("options-open", open);
  if (open) clearTouch();
  else {
    disarmExit();
    disarmQuit();
  }
  setPaused(open && session.playing); // title, demo and end screens keep running behind the panel
}
// EXIT TO TITLE (hidden on the title itself). On a phone it needs a second tap, so a stray touch cannot end the game.
const exitBtn = byId<HTMLButtonElement>("btn-exit");
let exitArmed: number | undefined;
function disarmExit(): void {
  clearTimeout(exitArmed);
  exitArmed = undefined;
  exitBtn.classList.remove("armed");
  setLabel("btn-exit-label", "EXIT TO TITLE");
}
exitBtn.addEventListener("click", () => {
  exitBtn.blur();
  if (coarse.matches && exitArmed === undefined) {
    exitBtn.classList.add("armed");
    setLabel("btn-exit-label", "TAP AGAIN TO CONFIRM");
    exitArmed = window.setTimeout(disarmExit, 3000);
    return;
  }
  disarmExit();
  down.clear();
  clearTouch();
  session.exitToTitle();
  setOptionsOpen(false);
  setPaused(false);
});
// QUIT: only in the installed app on a touch device (a browser tab has its own close). Two taps, like EXIT TO TITLE.
// window.close() works for installed apps on Android; iOS offers no way to close an app, so it says how to.
const quitBtn = byId<HTMLButtonElement>("btn-quit");
let quitArmed: number | undefined;
const disarmQuit = (): void => {
  clearTimeout(quitArmed);
  quitArmed = undefined;
  quitBtn.classList.remove("armed");
  setLabel("btn-quit-label", "QUIT");
};
const syncQuit = (): void => {
  quitBtn.hidden = !(isInstalledApp() && coarse.matches);
};
syncQuit();
standaloneQuery.addEventListener?.("change", syncQuit);
coarse.addEventListener?.("change", syncQuit);
quitBtn.addEventListener("click", () => {
  quitBtn.blur();
  if (quitArmed === undefined) {
    quitBtn.classList.add("armed");
    setLabel("btn-quit-label", "TAP AGAIN TO CONFIRM");
    quitArmed = window.setTimeout(disarmQuit, 3000);
    return;
  }
  disarmQuit();
  window.close();
  setTimeout(() => {
    setLabel("btn-quit-label", "SWIPE THE APP AWAY TO CLOSE");
    quitArmed = window.setTimeout(disarmQuit, 4000);
  }, 400);
});
byId("btn-options").addEventListener("click", () => {
  beeper.unlock();
  setOptionsOpen(true);
});
byId("btn-options-close").addEventListener("click", () => setOptionsOpen(false));
byId("options-backdrop").addEventListener("click", () => setOptionsOpen(false));

// ---- Walk pad: one touch area with a left and a right key; the thumb can roll from one to the other without lifting ----
const touchControls = byId<HTMLElement>("touch");
const dpad = byId<HTMLDivElement>("dpad");
const dpadLeft = byId<HTMLElement>("dpad-left");
const dpadRight = byId<HTMLElement>("dpad-right");
/** Fingers on the pad: where they are and when they last moved (the latest one decides the direction). */
const dpadPointers = new Map<number, { x: number; t: number }>();
function refreshDpad(): void {
  let best: { x: number; t: number } | null = null;
  for (const p of dpadPointers.values()) if (!best || p.t > best.t) best = p;
  let left = false, right = false;
  if (best) {
    const r = dpad.getBoundingClientRect();
    if (best.x < r.left + r.width / 2) left = true;
    else right = true;
  }
  setTouch("left", left);
  setTouch("right", right);
  dpadLeft.classList.toggle("on", left);
  dpadRight.classList.toggle("on", right);
}
dpad.addEventListener("pointerdown", (ev) => {
  ev.preventDefault();
  beeper.unlock();
  dpad.setPointerCapture(ev.pointerId);
  dpadPointers.set(ev.pointerId, { x: ev.clientX, t: ev.timeStamp });
  refreshDpad();
});
dpad.addEventListener("pointermove", (ev) => {
  const p = dpadPointers.get(ev.pointerId);
  if (!p) return;
  p.x = ev.clientX;
  p.t = ev.timeStamp;
  refreshDpad();
});
for (const t of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
  dpad.addEventListener(t, (ev) => {
    if (dpadPointers.delete(ev.pointerId)) refreshDpad();
  });
}
const buttonReleasers = new Set<() => void>();
function clearTouch(): void {
  dpadPointers.clear();
  refreshDpad();
  for (const r of [...buttonReleasers]) r();
}
for (const el of document.querySelectorAll<HTMLElement>("#dpad, .key-cluster button")) {
  for (const type of ["touchstart", "touchmove"] as const) el.addEventListener(type, (ev) => ev.preventDefault(), { passive: false });
}
if (coarse.matches) {
  addEventListener("contextmenu", (ev) => ev.preventDefault());
  document.addEventListener("selectstart", (ev) => ev.preventDefault());
}

// On-screen buttons use pointer events so several fingers can hold different buttons.
for (const b of document.querySelectorAll<HTMLButtonElement>("button[data-action]")) {
  const action = b.dataset.action as Action;
  let held = false;
  const release = (): void => {
    if (held) setTouch(action, false);
    held = false;
    b.classList.remove("on");
  };
  buttonReleasers.add(release);
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    beeper.unlock();
    held = true;
    setTouch(action, true);
    b.classList.add("on");
  });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(t, release);
}

// A tap on the picture while a title, menu or end screen is up acts as the fire key ("or fire to start", "any key").
canvas.addEventListener("pointerdown", (ev) => {
  if (session.loading || session.playing || ev.pointerType === "mouse") return;
  setTouch("fire", true);
  setTimeout(() => setTouch("fire", false), 120);
});

// A click or tap anywhere but on a button leaves the loading picture.
addEventListener("pointerdown", (ev) => {
  if (!(ev.target instanceof Element && ev.target.closest("button"))) dismissIntro();
});

// ---- Main loop: one session step at a time, each lasting as long as the original's pass ----
setCrt(crt);
showIntro(session.loading);
let acc = 0;
let panelInGame = true;
const tick = (now: number): void => {
  if (paused || portrait.matches) acc = 0;
  else acc += Math.min(now - last, 150);
  last = now;
  while (acc >= session.ms) {
    acc -= session.ms;
    applyInput();
    const f = session.step();
    beeper.play(f.events, f.t, f.startLevel);
    stepCount++;
    for (const [a, due] of lingering) {
      if (stepCount >= due) {
        lingering.delete(a);
        touch[a] = false;
      }
    }
  }
  touchControls.classList.toggle("pads-hidden", paused || session.loading);
  touchControls.classList.toggle("menu-mode", !session.playing); // title, demo, end screens: only FIRE matters
  // a game that starts while the panel is open (a key press on the title) is frozen at once
  if (!paused && session.playing && document.body.classList.contains("options-open")) setPaused(true);
  // the panel says PAUSED / RESUME only during play; on the title, demo and end screens it is just OPTIONS / CLOSE
  if (session.playing !== panelInGame) {
    panelInGame = session.playing;
    setLabel("brand-paused", panelInGame ? "PAUSED" : "OPTIONS");
    setLabel("btn-close-label", panelInGame ? "RESUME" : "CLOSE");
  }
  const noExit = session.loading || session.inTitle;
  if (exitBtn.hidden !== noExit) exitBtn.hidden = noExit;
  screen.render(mem);
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);

// PWA offline support (production builds)
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("./sw.js");
      const ready = await navigator.serviceWorker.ready;
      const urls = performance.getEntriesByType("resource").map((r) => r.name);
      (ready.active || reg.active)?.postMessage({ type: "CACHE_URLS", urls });
    } catch {
      // Service workers unavailable (e.g. non-HTTPS LAN dev): the game still runs.
    }
  });
}
