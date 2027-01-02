// Two challenges of the same kind in one mission ("pick up these" and "pick up that"): the things of the second one are of
// another metal and another shape, so that everybody sees which belongs to which. Asked by the picture and by the signs.

import type { MissionDef } from '../sim/missions/types';

/** Whether the challenge `n` (0 to 2) is the second one to fetch, or the second one to shoot. */
export function isSecond(def: Pick<MissionDef, 'cogs'>, n: number): boolean {
  const kind = def.cogs[n]?.t;
  return (kind === 'fetch' || kind === 'shoot') && def.cogs.slice(0, n).some((c) => c.t === kind);
}
/** Whether there is another challenge of the same kind. */
export const hasTwin = (def: Pick<MissionDef, 'cogs'>, n: number): boolean => def.cogs.filter((c) => c.t === def.cogs[n]?.t).length > 1 && (def.cogs[n]?.t === 'fetch' || def.cogs[n]?.t === 'shoot');

/** For each thing of the mission, in their order: 1 if it belongs to such a second challenge (and not to the first as well), 2 if it is a lamp that has to stay whole. */
export function metalsOf(def: MissionDef): Uint8Array {
  const first = new Set<string>(), second = new Set<string>(), glass = new Set(def.cogs.flatMap((c) => (c.t === 'spare' ? c.ids : [])));
  def.cogs.forEach((c, n) => { if (c.t === 'fetch' || c.t === 'shoot') for (const id of c.ids) (isSecond(def, n) ? second : first).add(id); });
  return Uint8Array.from(def.things, (t) => (glass.has(t.id) ? 2 : second.has(t.id) && !first.has(t.id) ? 1 : 0));
}
