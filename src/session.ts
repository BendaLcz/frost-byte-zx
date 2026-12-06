import { GameEnd, GameRestart, MainLoopRestart, WinScene } from "./game/flow.ts";
import { loopIteration, startGame } from "./game/game.ts";
import { titleScreen } from "./game/title.ts";
import { endScreen, winScene } from "./game/endscreens.ts";
import { flush } from "./game/sound.ts";
import { CLOCK_HZ } from "./game/sound.ts";
import { mem } from "./game/memory.ts";
import { LOADING_SCREEN } from "./data/loadingScreen.ts";
import { DRAW_END, DRAW_TITLE, DRAW_WIN, START_GAME } from "./game/costs.ts";

/** Cost in ms of a pass of the original at 3.5 MHz for screens that make no sound (measured with tools/timing*.mjs). */
const MS_TITLE = 105533 / 3500;
const MS_PARTY = 110474 / 3500;
const T_PAUSE = 210059; // one tenth of the end screen pause (10 x ldir of $2710 bytes), T-states
const MS_PAUSE = (T_PAUSE / CLOCK_HZ) * 1000;
const MS_POLL = 8; // key polling loops of the menus: fast, only the debounce matters
const MS: Record<string, number> = { title: MS_TITLE, party: MS_PARTY, "end-pause": MS_PAUSE };

/**
 * The flow of the program: the tape's loading picture (until `dismissIntro()`), then title screen (key menu, demo) -> game -> end screen or win scene -> title. `step()` runs one pass
 * of whatever is running and returns the speaker edges it made; `ms` is how long the original took for it.
 */
export class Session {
  /** The screen that runs instead of the game, if any. */
  private screenGen: Generator<string, void> | null = null;
  private afterScreen: () => void = () => {};
  /** True while the loading picture is up: nothing runs until the host calls `dismissIntro()` (a key or a tap). */
  loading = false;
  /** True while the game itself runs (not the title, demo, menu or end screens). */
  playing = false;
  /** True while the title screen (with its key menu and demo) runs. */
  inTitle = false;
  /** Milliseconds the pass just run took in the original; the host waits this long before the next step. */
  ms = MS_TITLE;
  /** T-states the first pass of a freshly shown screen takes in the original (its drawing; measured), 0 once spent. */
  private drawT = DRAW_TITLE;

  /** With `intro`, the session starts on the loading picture; the title (and its tune) waits for `dismissIntro()`. */
  constructor(intro = true) {
    if (intro) {
      mem.set(LOADING_SCREEN, 0x4000);
      this.loading = true;
      this.drawT = 0;
    } else this.toTitle();
  }

  /** Host request (the options panel): leave the game or an end screen for the title, as Caps Shift + Space does in play. */
  exitToTitle(): void {
    if (this.loading || this.inTitle) return;
    this.toTitle();
  }

  /** Leave the loading picture for the title screen. */
  dismissIntro(): void {
    if (!this.loading) return;
    this.loading = false;
    this.toTitle();
  }

  private show(g: Generator<string, void>, after: () => void, drawT = 0): void {
    this.drawT = drawT;
    this.screenGen = g;
    this.afterScreen = after;
    this.playing = false;
    this.inTitle = false;
  }
  private toTitle(): void {
    this.show(
      titleScreen(),
      () => {
        this.inTitle = false;
        startGame();
        this.playing = true;
        this.drawT = START_GAME;
      },
      DRAW_TITLE,
    );
    this.inTitle = true;
  }

  step(): { events: number[]; t: number; startLevel: number } {
    let fallback = MS_POLL;
    if (this.loading) {
      this.ms = MS_POLL;
      return flush();
    }
    if (this.screenGen) {
      const r = this.screenGen.next();
      if (r.done) {
        this.screenGen = null;
        this.afterScreen();
      } else fallback = MS[r.value] ?? MS_POLL;
    } else {
      try {
        loopIteration();
      } catch (e) {
        if (e instanceof GameEnd) this.show(endScreen(e.reason), () => this.toTitle(), DRAW_END[e.reason === "time" ? 1 : e.reason === "escaped" ? 2 : 0] - 10 * T_PAUSE);
        else if (e instanceof WinScene) this.show(winScene(), () => this.toTitle(), DRAW_WIN);
        else if (e instanceof GameRestart) this.toTitle();
        else if (!(e instanceof MainLoopRestart)) throw e;
      }
    }
    const f = flush();
    const t = Math.max(f.t, this.drawT);
    this.drawT = 0;
    this.ms = t > 0 ? (t / CLOCK_HZ) * 1000 : fallback;
    return f;
  }
}
