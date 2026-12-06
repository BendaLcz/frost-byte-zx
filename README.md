# Frost Byte (1986, Mikro-Gen) — TypeScript port

A faithful browser port of the ZX Spectrum 48K game *Frost Byte*, for desktop and mobile (touch controls, installable PWA).
It is a hand port of the disassembled Z80 code with the original addresses kept in names and comments, checked by differential
tests against the original running in a Z80 emulator (`tools/`). No ROM or game binary is shipped in this repository's sources
beyond the extracted data image in `src/data/gameData.ts`.

![Title screen](docs/img/title.png) ![A room](docs/img/room.png) ![End screen](docs/img/end.png)

*Screens drawn by the port itself (`node --experimental-strip-types tools/screens.ts`).*

## Play
`npm install`, `npm run dev` (or `npm run build` and `npm run preview`).

| Key | Action |
|---|---|
| O / P or ← / → | walk |
| Q or ↑ | jump |
| A or ↓ | use the held item |
| M | fire |
| K (title) | define keys |
| Shift + Space | restart |
| F1 / Esc, F2, F3 | pause, sound, CRT effect |

The game opens on the tape's loading picture; press any key (or tap) to go to the title screen.

On a phone: LEFT / RIGHT walk keys (one pad: roll the thumb across without lifting), JUMP, FIRE and USE keys; tap the picture on the title and end screens. MENU pauses and opens the options (sound, CRT, fullscreen, exit to title: tap twice to confirm).

## Development
`npm test` runs all differential tests; `docs/` has the memory map and routine notes; `CLAUDE.md` has the working notes
(`npm run unpack` / `npm run extract` rebuild `work/` and `src/data/` from `FrostByte.tap`, which is not part of this repository: put your own copy of the tape in the project folder first).
