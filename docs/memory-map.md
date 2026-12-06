# Frost Byte — memory map of the unpacked original (`work/game.bin`)

Provisional: derived from `tools/trace.mjs` (random-input play, 8 seeds × 20,000 frames, merged) and a recursive-descent
listing (`tools/static.mjs` → `work/static.txt`, `work/map.txt`). Items marked (?) are inferred, not yet confirmed.

## Machine facts
- Interrupts stay disabled (`di` at `$8000`); the game free-runs and paces itself. No ROM calls. `ld sp,$0000` → stack
  grows down from the top of RAM.
- Only I/O: port `$FE` (keyboard half-rows, border, beeper). Joystick: Kempston (`in a,($1F)`, fire = bit 4).
- Default keys (table `$892F`, `(addr, mask)` pairs into the key buffer): O left, P right, Q up, A down, M fire.
  `K` on the title enters key definition; fire starts. Caps Shift + Space together restart (`$80F6`).

## Ranges
| Range | Kind | Notes |
| --- | --- | --- |
| `$4000-$5AFF` | screen | pixels + attributes |
| `$5B00-$5DFF` | variable | 768-byte shadow of the screen cells (tile id per 8×8 cell) |
| `$5E00-$5F0B` | tape stub | leftover turbo-loader code, never executed by the game |
| `$6100-$69FF` | variable | 768 × 2 table: tile graphics address per cell (`$9321`..`$932B`) |
| `$6700-$69FF` | variable | attribute snapshot (`$9729` copies `$5800` → `$6700`) |
| `$8000-$99CD` | code | about 6 KB: init `$8000`, main loop `$80B8`, keyboard `$9210`, tile/stream interpreter `$9246`, tune player `$973D`, sound routines `$9959-$9996` (self-modifying, nop padding for timing) |
| `$9206-$920D` | variable | key buffer: 8 half-rows, filled by `$9210` (`or $E0`, bit clear = pressed) |
| `$906E`, `$80B6`, `$883A`, `$89F2-$89F4` | variables | player/screen position (?), frame counter (?), timers, BCD score |
| `$99CE-$9A08` | data | tone/pitch table (increasing values) |
| `$9A09-$A0D6` | data | tile command streams (title screen and menu) |
| `$A00A-$DDFF` | data | more tile streams (rooms), tile sets (graphics around `$CC00-$DB00`), sprites (?), font (?) |
| `$CBD4-$CCB1` | code | small routines among the data (?) |
| `$DE00-$FDFF` | empty | zero |
| `$FE00-$FE30` | tape stub | loader remains |

## Tile stream format (interpreter `$9246`, draws at row `D`, column `E`, attribute in `C`)
`HL` points at a byte stream. Each byte:
- `$00-$7B` — draw tile *n* at (D, E), then `E++` (via `$92DF`, which also writes the attribute and caches the tile address).
- `$7D a b` — set tile set base (`$930F/$9310`); `$7E a` — set a patch byte at `$9302`.
- `$7F`/`$8A-$98` — loop-count control with `push af` (repeat a sub-stream); `$99 lo hi` — jump; `$9A lo hi` — call.
- `$9B n t` — draw tile `t` *n* times going down (`D++`); `$9C-$BC` — draw next byte as tile `(op-$9C)` times going right.
- `$BD c` — set attribute `C`; `$BE-$FE` — relative move: `E += op-$DE`, `D += next byte`.
- `$FF` — end of stream.
Rooms are therefore small programs, not bitmaps. The full-level maps in `FrostByte.png` can be used to verify them.

## Room layout (confirmed by test)
Room list at `$A006`: per room 4-byte entries `x, y, stream lo, stream hi` terminated by an entry whose first byte is `$FF`; 50 rooms,
5 levels of 10 (levels are rows of the map in FrostByte.png). Each stream is drawn with attribute `$0F` and shadow value 0 initially.
Font `$DB15` (8 bytes per glyph, drawn double height), blank tile `$DC15`.

## Next steps
1. Typed accessors for the enemy (`$C3A4`), item (`$CB0C`), portal (`$816C`) and prisoner (`$82BC`) tables, ported with their handlers.
2. Sprite blitter (`$A59C` frames) and the player/enemy logic, each with a differential test.
3. Improve trace coverage: an autopilot that completes levels, to exercise every handler.
