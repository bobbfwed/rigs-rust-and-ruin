// A rig with a bit of everything in a battle that never moves: so that the buttons on the glass can be arranged as they really look, by the same code
// that draws them in a battle (game/pilotPanel.ts).

import { createMatch, startCombat } from '../../sim/index';
import type { Combat } from '../../sim/index';
import { jointKey as k } from '../../sim/types';
import type { PartId } from '../../sim/types';

export function demoBattle(): Combat {
  const state = createMatch({ map: 'quarry', seed: 7, seats: 2, live: true }), rig = state.rigs[0]!;
  const part = (x: number, y: number, kind: PartId, facing = 0): void => { rig.parts.push({ at: k(x, y), kind, facing, wear: 0 }); };
  rig.beams = []; rig.parts = [];
  part(-2, 2, 'wheel'); part(2, 2, 'wheel'); part(-2, -2, 'cannon'); part(2, -2, 'mortar', 45); part(0, -2, 'dome');
  return startCombat(state, [null, null]);
}
