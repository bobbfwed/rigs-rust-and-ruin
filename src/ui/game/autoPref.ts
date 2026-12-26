// Auto-upright, as the player has set it: on unless switched off, remembered on this device and sent along with every plan.

export const AUTO_KEY = 'rrr.auto';

interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** The stored choice, or on when there is none (or storage fails). */
export function loadAuto(storage: KeyValue | null): boolean {
  try { return storage?.getItem(AUTO_KEY) !== 'off'; } catch { return true; }
}
export function saveAuto(storage: KeyValue | null, on: boolean): void {
  try { storage?.setItem(AUTO_KEY, on ? 'on' : 'off'); } catch { /* private mode, quota: this visit only */ }
}
