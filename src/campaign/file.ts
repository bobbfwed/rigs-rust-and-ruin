// The file a player can save, keep, and load again, here or on another device. It may come from anywhere: it is read
// field by field, and what is not understood is left out.

import type { Design } from './designs';
import { mergeDesigns, readDesigns } from './designs';
import type { Progress } from './progress';
import { mergeProgress, readProgress } from './progress';
import { isObj } from './read';
import { FORMAT, withoutBuilds } from './store';

const GAME = 'rigs-rust-and-ruin';
const KIND = 'campaign';
/** 1 MB. */
export const FILE_MAX = 1_000_000;

export interface CampaignData { progress: Progress; designs: readonly Design[] }
export type CampaignFile =
  /** `dropped`: entries that were not understood. */
  | { ok: true; value: CampaignData; dropped: number }
  | { ok: false; code: 'SIZE' | 'FORM' | 'NEWER'; message: string };

const two = (n: number): string => String(n).padStart(2, '0');
/** The day on the player's own calendar. */
const day = (d: Date): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export function campaignFileName(date: Date): string {
  return `${GAME}-${KIND}-${day(date)}.json`;
}
export function campaignFileText(progress: Progress, designs: readonly Design[], date: Date): string {
  const text = (p: Progress): string => JSON.stringify({ game: GAME, kind: KIND, v: FORMAT, saved: day(date), missions: p.missions, designs });
  const all = text(progress);
  // (A file that is too large to be loaded again would be worth nothing.)
  return bytes(all) <= FILE_MAX ? all : text(withoutBuilds(progress));
}
const bytes = (text: string): number => new TextEncoder().encode(text).length;

/** `ids`: the missions of this version. */
export function readCampaignFile(text: unknown, ids: readonly string[]): CampaignFile {
  const wrong: CampaignFile = { ok: false, code: 'FORM', message: 'That is not a campaign file of this game.' };
  if (typeof text !== 'string') return wrong;
  if (text.length > FILE_MAX || bytes(text) > FILE_MAX) return { ok: false, code: 'SIZE', message: 'That file is too large for a campaign file.' };
  try {
    const x: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!isObj(x) || x.game !== GAME || x.kind !== KIND || typeof x.v !== 'number') return wrong;
    if (x.v > FORMAT) return { ok: false, code: 'NEWER', message: 'That file is from a newer version of the game. Load the page again, then try once more.' };
    if (x.v !== FORMAT) return wrong;
    const p = readProgress(x, ids);
    const d = readDesigns(x.designs);
    return { ok: true, value: { progress: p.progress, designs: d.designs }, dropped: p.dropped + d.dropped };
  } catch {
    return wrong;
  }
}

/** Both together; nothing of either is lost. `a` is what is on the device: its last builds and the names of its designs stay. `left`: designs that found no room. */
export function merge(a: CampaignData, b: CampaignData): CampaignData & { added: number; left: number } {
  return { progress: mergeProgress(a.progress, b.progress), ...mergeDesigns(a.designs, b.designs) };
}
