// Whether the player uses a controller right now: then the buttons on the page say what stands on it, and those on the glass are away.

import type { KeyAction, PadAction, Settings } from '../../settings';
import { PAD_ACTIONS, buttonName, keyName } from '../../settings';

export const padUse = { on: false, shapes: false };

const isPad = (a: string): a is PadAction => (PAD_ACTIONS as readonly string[]).includes(a);
/** What to press for this, as it stands on the key or the button; '' if there is nothing. */
export function labelOf(s: Settings, a: KeyAction, pad = padUse.on, mission = false): string {
  if (pad) { const b = isPad(a) ? s.pad[a][0] : undefined; return b === undefined ? '' : buttonName(b, padUse.shapes); }
  // (In a mission the key for trying again comes first, so the overcharge shows its other one.)
  const list = a === 'surge' && mission ? s.keys.surge.filter(c => !s.keys.again.includes(c)) : s.keys[a];
  return list[0] === undefined ? '' : keyName(list[0]);
}
