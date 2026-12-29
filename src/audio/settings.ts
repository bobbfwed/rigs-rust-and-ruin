// Volume and mute, kept on the device.

import type { KeyStore } from '../session/store';

const KEY = 'rrr.sound';
export interface SoundSettings { level: number; muted: boolean }
export const DEFAULTS: Readonly<SoundSettings> = { level: 0.7, muted: false };

export const tidyLevel = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULTS.level);

export function loadSettings(store: KeyStore): SoundSettings {
  try {
    const v = JSON.parse(store.get(KEY) ?? 'null') as Partial<SoundSettings> | null;
    if (v && typeof v === 'object') return { level: typeof v.level === 'number' ? tidyLevel(v.level) : DEFAULTS.level, muted: v.muted === true };
  } catch { /* something else wrote there: start afresh */ }
  return { ...DEFAULTS };
}

export const saveSettings = (store: KeyStore, s: SoundSettings): void => { store.set(KEY, JSON.stringify(s)); };

/** The slider feels even: half way sounds half as loud. */
export const gainOf = (level: number): number => level * level;
