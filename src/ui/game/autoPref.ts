// Balancing, as the player has set it: on unless switched off, remembered on this device and sent along with every plan. A mission of the
// campaign always begins with it switched on, and what is switched there counts only for as long as that mission is played.

/** (Another name than up to 0.2.2, where the switch was for something else: a rig that righted itself only once it had fallen.) */
export const AUTO_KEY = 'rrr.balance';

interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** The stored choice, or on when there is none (or storage fails). */
export function loadAuto(storage: KeyValue | null): boolean {
  try { return storage?.getItem(AUTO_KEY) !== 'off'; } catch { return true; }
}
export function saveAuto(storage: KeyValue | null, on: boolean): void {
  try { storage?.setItem(AUTO_KEY, on ? 'on' : 'off'); } catch { /* private mode, quota: this visit only */ }
}
