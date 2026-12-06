# Frost Byte — main loop and routine names

Names live in `tools/names.mjs` (annotated into `work/static.txt` by `tools/static.mjs`). The port keeps original
addresses in names and comments, e.g. `moveEnemies_8D7B`. "(?)" = inferred from reading, not yet confirmed in the emulator.

## Main loop `$80B8` (one pass per game frame, self-paced; no interrupts)
Calls, in order. If `$906C` bit 7 is set, `read_input` and `move_player` run a second time (double speed), and `player_shot` always runs a second time after that (`$80DE`):

| # | Call | Name | What it does |
| --- | --- | --- | --- |
| 0 | `$80B6` | frame counter | 16-bit down counter, decremented at the top of every pass (used with `& 3`, `& 7` to slow things) |
| 1 | `$8AAE` | `read_input` | keys (`$892F-$893D` pairs: left, right, up, down, fire) or Kempston → `$906C`; sets jump (bit 2) / fall (bit 3) |
| 2 | `$8D7B` | `update_enemies` | enemies of the current room; collision with player → `player_hit` `$8EC8` |
| 3 | `$8C31` | `player_shot` | projectile and ammo, hit test against enemies, kill score |
| 4 | `$8F88` | `update_items` | pickups / power-ups and their use |
| 5 | `$9073` | `move_player` | walking, jump arc, fall, room change at the edges, draws the player |
| 6 | `$9661` | `sound_tick` | sound routine step |
| 7 | `$818F` | `check_portals` | level exits and stairs (`$816C` table) |
| 8 | `$80F6` | `check_restart` | Caps Shift + Space = restart |
| 9 | `$8405` | `hud_message_timer` | caption countdown |
| 10 | `$82EE` | `prisoners` | the five caged friends (`$82BC`) |
| 11 | `$8BD5` | `update_effects` | sparkle effects (`$8B89`) |

## Key variables
| Address | Meaning |
| --- | --- |
| `$8105` | current room number (linear index; ±`$83D2` moves vertically) |
| `$906E`/`$906F` | player x (0..59, `$3C` columns wide, 4 px each (?)) / y (pixel row) |
| `$906D` | player pose/animation state (5 = standing; 1-4/6-12 walking/jumping frames) |
| `$906C` | player flags: b0 left, b1 right, b2 jumping, b3 falling, b5/b6 facing / jump variant, b7 double pass |
| `$9070`/`$9071` | pointer to the saved background under the player (sprite XOR save) |
| `$8C2F` | last horizontal direction (`$FF` left, `$01` right); `$8C29`-`$8C2D` projectile |
| `$83D3`/`$83D4` | ammo (16-bit, −128 per shot) and energy/ammo bar length |
| `$8466` | lives |
| `$8D6E` | invulnerability counter after a hit (20 frames) |
| `$8414` | time left: bar length, starts `$1C` (28), decremented when the low byte of `$80B6` is 0; a rescue refills it to `$1C` |
| `$82ED` | number of friends rescued |
| `$83D2` | rooms per row of the current level (vertical room step; 3 at start, set by each portal) |
| `$883A`/`$883C`/`$883D` | title attract countdown (1000) / demo room (0..`$31`) / demo passes per room |
| `$8AAD`, `$8B73`, `$8B74` | jump / fall counters patched by the input code |
| `$892E` | control method: 0 keyboard, non-zero Kempston |
| `$89F2-$89F4` | BCD score |
| `$8F1F` | held item (`$FE` = none) |
| `$96E9` | respawn position of the room (set by `load_room`) |

## Data structures
- **Rooms**: stream lists at `$A006`: for each room, repeated `x, y, stream_lo, stream_hi` until `$FF`, each stream drawn
  with attribute `$0F` by `draw_stream`. Walkability comes from the screen cells themselves (`tile_at` reads the shadow
  buffer `$5B00`), so there is no separate collision map.
- **Enemies**: pointer table `$C3A4` (one pointer per room) → 17-byte records, `$FF` ends a room, `$FE` in +0 = dead:
  `+0 x, +1 y, +2 dx (`$80` = chase), +3/+4 x range, +5 bounce mode, +6 dy (`$80` = chase), +7/+8 y range, +9 mode,
  +A/+B background pointer, +C frame, +D/+E frame range, +F animation delay, +$10 flags (bit 5 respawn, bit 6 deadly /
  hit test, bit 7 shot kill / score-bearing (?))`. Kill scores: `$CADC` table keyed by type (+$0D).
- **Items**: `$CB0C`, 5-byte records, `$FF` ends a room; use handlers via the table at `$8F3D`.
- **Portals**: `$816C`, 5 × 7 bytes (room, x, y, new room, vertical step, new x, new y); new room 0 = end of game.
- **Prisoners**: `$82BC`, 5 × 6 bytes (room, x, y, frame, ..., bit 7 = rescued).
- **Transient effects**: `$8B89`, 10 × 5 bytes (`$FF` = free).
- **Screen cells**: `$5B00` tile id per cell (768), `$6100` source address per cell (768 × 2), `$6700` attribute copy.

## Sprite blitter (`$9384` + `$94DE`)
Always called as `call $9384; call $94DE` then the caller stores BC back. Contract (observed with `tools/hook_sprite.mjs`):
- `$9384`: A = frame, E = x (units of 4 pixels, so one byte column = 2 units, odd x = nibble-shifted), D = y (pixel row),
  BC = screen address of the previous draw (`$4000` = none); returns BC = screen address of the new top-left byte.
- Frame data: `$A59C + A*$60`; 16 rows of 6 bytes = 3 mask bytes then 3 pixel bytes (24 px wide, mask bit 1 =
  transparent: `screen = (bg & mask) | pixels`). `tools/spritesheet.mjs` renders them (about the first 72 frames are
  sprites; the rest of the range is other data).
- Odd x: the 96-byte frame is shifted in place by one nibble (`rrd`) before drawing and shifted back after (`$94B5`).
- Sprites are 3×3 cells. The blitter rebuilds the background of the cells from the tile cache (`$6100` source addresses
  per cell) into a work buffer at `$8026`, so there is no saved-background buffer and no XOR.
- `$94DE`: restores the 3×3 attribute cells at the previous position from the snapshot at `$6700`, then, for frame ≠ 0, paints
  colour `$954F[frame]` (79-entry table, indexed by the frame, not by A') on 3 columns × 2 rows (3 rows when y is not a multiple of 8).
- **Ported and verified**: `src/game/sprites.ts` (`blit`, `attrs`, `drawSprite`) is a literal port, including the in-place nibble shift of
  odd x frames (frames must keep their last nibble blank or the shift/restore corrupts them, exactly as in the original), the
  bottom-up pass when moving down, and the 16-bit address quirks. `tests/sprites.test.ts` replays ~1000 random draws against the
  emulator and compares screen, attributes, shadow/cell tables, work buffer and sprite data: identical.

## Sound (`$CBD4-$CCB1`, `$9959-$9996`, `$973D`)
All sound is 1-bit (port `$FE` bit 4). There is no music during play.
- `$CC49` `sound_tick` (from `sound_tick $9661` each frame): three armed slots, each a down-counter that plays one short
  beep (`$CCA2`: D half-cycles of E×13 T-states) per frame.
  - slot 1 `$CCB2` armed to `$10` by `$CBF2`; pitch E = `$CCB5[n] + $28`, table `28 24 20 1C 18 15 12 0F 0C 0A 08 06 04 03 02 01`, D = `$46`.
  - slot 2 `$CCB3` armed to `$80` by `$CBFA`; beeps only while bit 4 of the counter is set (E=`$20`, D=`$5A`).
  - slot 3 `$CCB4` armed to `$40` by `$CC02` (rescue): E = ((n>>3)+(n&7))×4+`$32`, D = `$46`.
- Blocking effects: `$CC0A` shoot (sweep from DE=`$19BC`, 30 steps, `e+=d; d^=e`), `$CC2C` jump (75 half-waves,
  period E from `$C8` with `e=(e-1)^c`).
- ROM noise: `$CBD4` (256 iterations) and `$CBDB` (50) read ROM bytes `$1000-$10FF` and output bit 4. **No ROM image is
  available here**, so the port can only approximate this noise (known gap, same as Underwurlde's kill noise).
- **Frame pacing**: `$9661` calls the tick `$CC49` and, when no slot beeped (`$CCB1` still 1), runs `ldir` of 2000 bytes ROM→ROM (21 T-states each,
  writes ignored) as a 41,995 T-state delay; it is called twice per main-loop pass. With sound playing the beep itself consumes the time.
  The port keeps a virtual T-state clock (`sound.t`) and the speaker edges (`src/game/sound.ts`); the host plays them and waits as long as the pass took.
- Title tune: `$973D` waits until all keys are up, then plays the (duration, pitch index 1, pitch index 2) list at `$978C` (153 notes, 26.8 s, ends
  with a 0 duration) through the pitch table at `$99CD` and the self-modifying two-voice routine `$99A8` (`$996F` is its silent copy for rests, `$995C-$9995`).
  Two counters D and E tick in a loop; each flips the speaker when it wraps (a rest has pitch 0/0). Any key press ends the tune (checked between notes).
  `tone()` simulates the routine instruction by instruction, so edges and T-states match exactly.

## Player physics (ported, `src/game/player.ts`)
- `$8AAE` reads left/right into `$906C` b0/b1 (and `$8C2F` = last direction); if not already jumping/falling it looks at the tile below
  (`tile_at(y+4)`): nothing → falling (b3), `$8AAD` = `$24` (`$3E` if b5): a fall longer than that many frames and landing on a tile whose
  value has no bit 0/1 set kills; the up key (head room free, `tile_at(y-1)` = 0) starts a jump (b2, pose `$0C`, `$8B74` = `$12`, `$24` on
  tile value 2, +`$12` with b6), plays the jump sweep.
- `$9073`: pose `$906D` doubles as sprite frame (5 stand, 1 stand/step, 2-4 / 6-12 walk and jump frames). During the rise the pose counts up
  to `$0C` and **there is no horizontal movement**; horizontal speed comes from the tables at `$9062` (left, negated) / `$9063` (right)
  indexed by pose; they overlap the live variables `$906C-$906E`, which the port reproduces by reading them through `mem`.
  Vertical step b = −4 rising / +4 falling; x or y blocked by `tile_at` ≠ 0 simply cancels that axis.
- Leaving the room: x = `$FF` → room −1 at x `$3B`; x = `$3C` → room +1 at x 0; y = 0 → room −`$83D2` at y `$80`; y ≥ `$80` → room +`$83D2` at y 0.
  The exit test runs before the collision test; `$8C29` (projectile) is switched off, the room redrawn, the attribute snapshot retaken and the effects cleared.
- `$8EC8` `playerHit`: invulnerable 20 frames, lives−1 (0 → lifeforce end), life icons, an appear effect at the old spot, respawn at `$96E9`
  (x, y of the room entry), energy bar refilled to `$18`, then the original resets SP and re-enters the main loop (`MainLoopRestart`).

## Enemies, shot, score (ported)
- Record layout (17 bytes, `src/game/enemies.ts` `EN`): +0 x (`$FE` dead, `$FF` end), +1 y, +2 dx (`$80` = chase), +3/+4 x range, +5 x edge mode
  (0 bounce, else warp to min when odd / max when even), +6 dy (`$80` chase), +7/+8 y range, +9 y edge mode, +A/+B last screen address, +C frame,
  +D/+E first / end frame, +F animation byte (high nibble counts down, low nibble is the period), +$10 flags: b5 respawns (low 5 bits then count
  the respawn delay, one tick per 8 frames, 31 ticks), b6 hurts on touch, b7 can be shot. Type for scoring = +D.
- Touch test: |dy| <= 15 and `(px (+1 when standing) - ex - 5) & 255 >= $8D6E[pose]` (the table follows the invulnerability counter).
- Shot: starts 5 columns in front (or 16 rows above when jumping/climbing poses 4-6, >= 9), dx = last direction, dy = 4 up; hits within
  |dx| <= 4 and |dy| <= 15; kills set x = `$FE` and add the score from `$CADC` (type, BCD lo, BCD hi); every shot costs `$80` of the 16-bit
  ammo at `$83D3` (bar `$83D4` shrinks every second shot). Firing needs `$83D4` > 0 and no auto-repeat (`$8C30`).
- The score is drawn at row `$13`, column 6 as six digits with a 9-row gauge under each (`$8A0E`).

## Items, prisoners, portals, time bar (ported)
- **Items** (`$CB0C`): exactly one entry per room, in room order: `$FF` (none) or a 6-byte record (type = sprite frame, x, y, screen lo, hi,
  original type). Types: `$10` speed (flags b7: a second input+move pass per frame), `$11` high jump (b6), `$12` long falls (b5),
  `$2C` extra life, `$2D` refill the energy bar. Only one item is held (`$8F1F`, `$FE` = none); it is shown in the HUD slot (x 2, y `$A0`).
  The **down key** is "use": touching the room's item swaps it with the held one (the held item stays in the room's record); otherwise
  it uses the held item (which first clears flag bits 5-7, so only one power-up is active). No auto-repeat (`$8F87`).
- **Prisoners** (`$82BC`): touch = +`$2000`, `$8414` refilled to `$1C`, a rescue icon drawn at row `$14` column 13+2n, sound slot 3; `$82ED` counts rescues.
- **Portals** (`$816C`): touching one moves to its room/entry point, drops the held item, empties the energy bar (`$83D4` = 0, not redrawn),
  clears the flags, redraws the item box and restarts the loop; the last one (new room 0) starts the win scene.
- **Win scene** (`$81F5`): 16 scenery streams drawn with the screen's leftover attribute C, then 1000 passes of `updateEnemyList($C35F)`
  (each followed by a ~17 ms busy wait), then the "WELL DONE" end screen. `drawWinScreen` / `winPartyStep` are the two halves.
- **Time bar** (`$8405/$8431`): every 256 frames (low byte of `$80B6` = 0) `$8414`--; the bar shows about half as many cells as the counter, tiles
  read in pairs from `$8415` with tile base `$D135`, and a blank cell after it.

## Start-up, title and end screens
- `$8000` `start`: `di`, `sp=0`; `call $867F` (title); `call $8106` (init game); player to x=`$24`, y=`$48`; `load_room`; `jp $80B8`.
- `$8106` `init_game`: clear screen and shadow buffers, score 0, flags 0, **room 7**, **lives `$8466` = 5**, `$83D2` = 3,
  time `$8414` = `$1C`, ammo bar `$83D4` = 0, invulnerability 0, rescued `$82ED` = 0; draws the HUD (lives, time bar, score,
  captions); restores items (`$8F20`), enemies (`$836D`), prisoners (`$82DB`), clears effects (`$8B75`).
- `$867F` title: scenery streams, "FROST BYTE / K TO DEFINE KEYS / OR FIRE TO START", then the tune (`$973D`). Loop at
  `$86F3`: demo enemies of room data `$C33C` update; K held → key menu `$8738`; fire (key or Kempston bit 4) → return to
  `start`; after 1000 passes → demo mode `$883E`.
- Key menu (`$8738`): "KEMPSTON JOYSTICK ?" — Y sets `$892E`=`$FF`, N (keyboard) asks for LEFT, RIGHT, UP, DOWN, FIRE one by one
  (`$89DB` waits for a key and returns its half-row address in HL and mask in E; stored at `$892F`..`$893D`), then back to the title.
  The port skips the question and always defines keys (see the deviations below).
  Defaults in the file: O, P, Q, A, M.
- Demo mode (`$883E`): `init_game`, then cycles through all **50 rooms** (`$883C` 0..`$31`) running enemies, items and
  prisoners without the player; any key returns to the title.
- Death: `player_hit` (`$8EC8`) → lives `$8466`-- → at 0 `end_lifeforce` (`$85B9`); otherwise respawn at `$96E9` with the ammo bar
  reset to `$18` and invulnerability `$14`. Lives are drawn as two yellow arcs at `$575C`/`$579C` (`$8467`).
- Time: `$8405` runs the time bar down; at 0 → `end_time` (`$85AD`). Rescuing a friend refills it (`$8355`).
- End screens (`$85C2`): **YOUR LIFEFORCE IS DRAINED** / **YOUR TIME IS OUT** / **WELL DONE YOU ESCAPED**, each with "YOU RESCUED"
  (one friend sprite per rescue), "YOUR SCORE" (six BCD digits), a ~0.6 s pause, then fire or any key restarts at `$8000`.
- Win: `check_portals` entry with new room 0 → `$81F5`: party scene (decorations plus a dancing enemy sprite for 1000 passes), then `$85A1`.
- Portals at `$816C` (room, x, y, new room, `$83D2`, new x, new y): `00 00 78 → 0F 02 05 78`, `0A 3C 28 → 1D 04 36 78`,
  `19 3C 78 → 20 03 36 38`, `1E 00 78 → 30 04 24 78`, `2A 35 78 → 0` (escape). So levels are blocks of rooms, 50 rooms in total.
- Prisoners at `$82BC`: room `$00`, `$0B`, `$15`, `$22`, `$2B`, at (x,y) = (`$30`,`$40`), (`$0A`,`$48`), (`$32`,`$78`), (`$32`,`$78`), (`$0A`,`$50`).

## Module map (the TypeScript port)
| Original | Port |
|---|---|
| `$9246/$92DF` tile streams, `$9227` text | `src/game/stream.ts` |
| `$96EB/$967E/$91DA` rooms, screen clears | `src/game/room.ts` |
| `$9384/$94DE` sprite blitter | `src/game/sprites.ts` |
| `$8AAE/$9073/$8EC8` player | `src/game/player.ts` (+ `collision.ts`, `hud.ts`, `effects.ts`, `input.ts`) |
| `$8D7B/$8D97/$836D` enemies | `src/game/enemies.ts` |
| `$8C31/$8D51/$89F5/$8A0E` shot, score | `src/game/shot.ts`, `score.ts` |
| `$8F88/$8F20` items, `$82EE` prisoners, `$818F` portals, `$8405` time | `items.ts`, `prisoners.ts`, `portals.ts`, `timebar.ts` |
| `$8106`, `$8000`, `$80B8` init, start, main loop | `src/game/game.ts` |
| `$867F/$8738/$883E/$89BA/$89DB` title, key menu, demo | `src/game/title.ts` (generators) |
| `$85A1-$8646`, `$81F5-$82A9` end screens, win scene | `src/game/endscreens.ts` (generators) |
| `$9661/$CC49/$CBD4-$CCB0/$973D/$99A8` sound | `src/game/sound.ts` + `src/zx/beeper.ts` |
| program flow, pass timing | `src/session.ts` |
| keyboard, touch, options, PWA | `src/main.ts`, `index.html`, `src/style.css`, `public/` |

## Verification (all differential tests run the original in the Z80 emulator, `npm test`)
rooms (50 rooms: pixels, attributes, shadow cells, cell addresses) · sprites (1020 draws) · player (19k steps) · enemies (43k frames) · world (30k frames of the
full loop) · loop (new games + full passes of the real `$80B8` loop; `SEED= GAMES= PASSES=` env vars for long runs: about 277k passes over four seeds identical) ·
title (title, key menu with scripted keys, demo, start) · endscreens (3 screens x rescues, all 1000 win-scene passes) · sound (every sound routine's speaker edges and
T-states, 344 cases) · tune (whole title tune) · session (smoke test of the program flow with random keys, no original).

## Fidelity review: what is exact and what is not
- Exact (compared byte for byte or edge for edge with the original): game logic, screens, HUD, enemy/item/prisoner behaviour, sprite and tile drawing, key
  definition, all speaker edges and T-states of the sound routines, the title tune.
- **Pass timing is modelled, not exact.** The sprite blitter, attribute painter and collision test charge their measured T-state costs, the room loader, time bar, item scan, enemy list, effects and shot paths charge theirs (`src/game/costs.ts` is generated by `tools/cost_tables.mjs`), and `GLUE` in `game.ts` holds the per-routine remainder. `tests/cost.test.ts` runs the original and the port in lockstep and checks total error < 1 % and p99 per pass < 3 % (measured: -0.05 % total, p99 0.6 %). Residual deviations: the shot start path and kills are charged as means (±1.4k T of ~150k), and screen draws (title, end, win, start) are charged as one measured lump on their first pass.
- **ROM noise**: `$CBD4/$CBDB` read ROM bytes `$1000-$10FF`; the ROM is not available, so a fixed pseudo-random byte per address is used (timing exact, timbre
  approximate). A real ROM dump could be dropped into `sound.romByte`.
- A rest in the tune reuses the D/E counters left by the previous note, like the original; the first note is never a rest.
- The original keeps its return addresses in RAM at `$FFFC-$FFFF` and a sprite drawn at a garbage screen address can overwrite them (seen only with corrupted
  enemy records produced by an earlier version of the test). The port does not emulate the stack; the real maps never trigger it.
- Original quirks kept on purpose: prisoner erase position after a rescue, no horizontal movement during the jump rise, speed tables overlapping live
  variables, the 24-px sprite nibble shift for odd x.
- **Key menu without the Kempston question.** The port goes straight from K to "KEY FOR LEFT ?" as if N had been answered
  (the question is drawn and blanked in the same step, so the screen and drawing state match the original after N). The
  Kempston code paths stay ported but are never selected; touch controls drive the defined keys.
- Additions that are not in the original: touch controls (use the game's defined keys or Kempston bits), pause, mute, CRT overlay, fullscreen, PWA/offline.
  The room number leaving 0..49 throws instead of scanning memory forever.
