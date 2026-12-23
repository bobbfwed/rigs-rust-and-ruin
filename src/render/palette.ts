// The colours of the "Blue hour" look. Player colours come from src/session/playerColors.ts.

import { PLAYER_COLORS } from '../session/playerColors';
import { mix } from './util';

/** Direction TO the moon, in world axes (y down). Every rim light in the game comes from here. */
export const MOON_X = 0.42;
export const MOON_Y = -0.91;

/**
 * Rim light of the moon. It leans to green, unlike the mockup's, because one player is sky blue:
 * a blue rim on everybody's beams would look like that player's colour.
 */
export const RIM = '#9fe0d0';
export const RIM_BRIGHT = '#dcf8ee';

export const FIRE = '#ff8a3c';
export const EMBER = '#ff5a22';
export const HOT = '#ffd9a0';
/** Lanterns are a deep orange, well away from the yellow player. */
export const LANTERN = '#ff8f45';
export const LANTERN_CORE = '#ffd9ae';

export const OUTLINE = '#04060e';
export const DARK_METAL = '#0b0f1b';

/** For seat colours: the colour itself, a pale one for hot centres, and one for glows. */
export const TEAM: readonly string[] = PLAYER_COLORS.map((c) => c.hex);
// Pale colours glow white when light is added up, so their glow is a deeper shade of the same hue.
const GLOW: Partial<Record<(typeof PLAYER_COLORS)[number]['id'], string>> = {
  blue: '#1f86ff', sky: '#6f9cff', white: '#cfc9a0', yellow: '#e0b400', pink: '#f0608c',
};
export const TEAM_GLOW: readonly string[] = PLAYER_COLORS.map((c) => GLOW[c.id] ?? c.hex);
/** The colour on beams and tubes: dark shades are lifted so that they carry against the night. */
export const TEAM_LINE: readonly string[] = PLAYER_COLORS.map((c) =>
  c.id === 'blue' ? '#3b9cf0' : c.id === 'violet' ? '#9b70ff' : c.hex);
/** Red goes pale toward orange and pink toward violet, or the two would meet halfway. */
export const TEAM_PALE: readonly string[] = PLAYER_COLORS.map((c) =>
  c.id === 'red' ? mix(c.hex, '#ffc890', 0.55) : c.id === 'pink' ? mix(c.hex, '#ffe0ff', 0.6) : mix(c.hex, '#ffffff', 0.6));
export const SEATS = PLAYER_COLORS.length;
/** Which of the colours each seat has: players choose them in the lobby. Set by `setSeatColors`. */
export const SEAT_COLOR = Uint8Array.from({ length: 8 }, (_, i) => i);
export function setSeatColors(list: readonly number[] | undefined): void {
  for (let i = 0; i < 8; i++) SEAT_COLOR[i] = (list?.[i] ?? i) & 7;
}

/** Load of a beam as a share of its strength, cold to hot. */
export const LOAD_STOPS: readonly (readonly [number, string])[] = [
  [0, '#2f8f9a'], [0.35, '#8a7fd0'], [0.6, '#e0559a'], [0.8, '#ff6a3a'], [0.93, '#ffd36a'], [1, '#ffffff'],
];

const LOAD_TABLE: string[] = [];
/** Colour for a load; the sign (pulled or squeezed) does not matter. 1 and more is white. */
export function loadColor(load: number): string {
  if (LOAD_TABLE.length === 0) {
    for (let n = 0; n <= 64; n++) {
      const t = n / 64;
      let c = '#ffffff';
      for (let i = 1; i < LOAD_STOPS.length; i++) {
        const [t0, c0] = LOAD_STOPS[i - 1]!;
        const [t1, c1] = LOAD_STOPS[i]!;
        if (t <= t1) {
          c = mix(c0, c1, (t - t0) / (t1 - t0));
          break;
        }
      }
      LOAD_TABLE.push(c);
    }
  }
  const a = Math.abs(load);
  return LOAD_TABLE[a >= 1 ? 64 : Math.round(a * 64)]!;
}

export const FONT = 'Bahnschrift,"DIN Alternate","Roboto Condensed","Segoe UI",system-ui,sans-serif';
