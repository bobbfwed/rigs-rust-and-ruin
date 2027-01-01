// Mute, kept on the device, and what a volume means. The volumes themselves are the player's settings (src/settings); nothing here keeps them.

import type { KeyStore } from '../session/store';
import type { SoundGroup } from '../settings/actions';
import { SOUNDS, SOUND_GROUPS } from '../settings/actions';

const KEY = 'rrr.sound';
export type Levels = Readonly<Record<SoundGroup, number>>;
/** Until the settings have spoken. */
export const LEVELS: Levels = Object.fromEntries(SOUND_GROUPS.map((g) => [g, SOUNDS[g].level])) as Record<SoundGroup, number>;

export const tidyLevel = (v: number, group: SoundGroup): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : LEVELS[group]);

function load(store: KeyStore): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(store.get(KEY) ?? 'null');
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* something else wrote there: start afresh */ }
  return {};
}
export const loadMuted = (store: KeyStore): boolean => load(store).muted === true;
/** (The volume of versions up to 0.2.3 lies there, too, and the settings read it until the player changes it: it stays as it is.) */
export const saveMuted = (store: KeyStore, muted: boolean): void => { store.set(KEY, JSON.stringify({ ...load(store), muted })); };

/** The slider feels even: half way sounds half as loud. */
export const gainOf = (level: number): number => level * level;
