import { mem } from "./memory.ts";

/**
 * Host-side input state. `rows[i]` is the Spectrum half-row i (port $FE with the address line i low: 0 = $FEFE ... 7 = $7FFE),
 * bit clear = key pressed, exactly like the hardware. `kempston` is the Kempston joystick port $1F:
 * bit 0 right, 1 left, 2 down, 3 up, 4 fire.
 */
export const input = { rows: new Uint8Array(8).fill(0xff), kempston: 0 };

/** $9206: the keyboard buffer the original fills from the 8 half-rows. */
export const KEY_BUFFER = 0x9206;

/** $9210: copy the 8 half-rows into the key buffer (bits 5-7 forced to 1). */
export function readKeyboard(): void {
  for (let i = 0; i < 8; i++) mem[KEY_BUFFER + i] = input.rows[i] | 0xe0;
}
