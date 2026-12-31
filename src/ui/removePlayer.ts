// The host's "Remove player" during a match: asks first, then the host session puts the seat on a bot
// at once. The player may rejoin later.

import type { AppController } from '../app/controller';
import { REMOVE_PLAYER_LABEL, canRemovePlayer, removePlayerQuestion } from '../app/lobby';
import { askConfirm } from './confirmDialog';
import { h } from './dom';

/**
 * Ask the host to confirm, then remove the player in `seat`. `removed` runs once the host session
 * accepted it.
 */
export function askRemovePlayer(ctrl: AppController, seat: number, removed?: () => void): void {
  const room = ctrl.room;
  const s = room?.seats[seat];
  if (!room || !s) return;
  const name = s.name || `Player ${seat + 1}`;
  askConfirm({
    question: removePlayerQuestion(name, ctrl.isPublic),
    confirmLabel: REMOVE_PLAYER_LABEL,
    // Closed by itself once it no longer applies (the player was removed, came back, or left the seat).
    stillValid: () => {
      const r = ctrl.room;
      return !!r && canRemovePlayer(r, ctrl.mySeat, seat) && r.seats[seat]!.name === s.name;
    },
    onConfirm: async () => { if (await ctrl.kick(seat)) removed?.(); },
  });
}

/** The "Remove player" button for `seat` (the caller decides whether it is shown). */
export function removePlayerButton(ctrl: AppController, seat: number, cls: string, removed?: () => void): HTMLButtonElement {
  const name = ctrl.room?.seats[seat]?.name || `Player ${seat + 1}`;
  return h('button', {
    class: cls,
    attrs: { 'aria-label': `Remove ${name} from the match`, 'data-remove-seat': String(seat) },
    onclick: () => askRemovePlayer(ctrl, seat, removed),
  }, REMOVE_PLAYER_LABEL);
}
