/** Thrown where the original does `ld sp,0 / jp $80B8`: abandon the current frame and start the main loop afresh. */
export class MainLoopRestart extends Error {
  constructor() {
    super("main loop restart");
  }
}

/** Thrown where the original jumps to an end screen ($85B9 lifeforce, $85AD time, $85A1 escaped). */
export class GameEnd extends Error {
  readonly reason: "lifeforce" | "time" | "escaped";
  constructor(reason: "lifeforce" | "time" | "escaped") {
    super(`game end: ${reason}`);
    this.reason = reason;
  }
}

/** Thrown by the Caps Shift + Space check ($80F6 jumps to $8000): the whole game starts over. */
export class GameRestart extends Error {
  constructor() {
    super("game restart");
  }
}

/** Thrown by the portal check when the last exit is reached ($81F5): the caller runs the win scene, then the "escaped" end screen. */
export class WinScene extends Error {
  constructor() {
    super("win scene");
  }
}
