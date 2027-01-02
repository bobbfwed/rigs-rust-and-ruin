// Challenges that have become harder since players could earn them (version 0.2.05: cogs that take several tries and another rig). A cog won under the
// old challenge does not count any more; the new one has to be earned (decision of the owner). Both are kept: `cogs` is what was won under the first challenges, which
// older versions of the game, old files and other devices still send, and `cogs2` what was won under these.

/** For each mission the cogs whose challenge is new, as bits: 2, 4 and 8 for the first, second and third challenge. (Never 1: winning is winning.) */
export const HARDER: Readonly<Record<string, number>> = {
  s1m05: 4, s1m08: 2, s1m09: 2, s1m10: 2,
  s2m01: 4, s2m05: 8, s2m06: 2, s2m08: 2, s2m10: 8,
  s3m06: 4, s3m07: 2 | 8,
};

/** What counts of the two. */
export const inForce = (id: string, cogs: number, cogs2 = 0): number => { const h = Object.hasOwn(HARDER, id) ? HARDER[id]! : 0; return (cogs & ~h) | (cogs2 & h); };
