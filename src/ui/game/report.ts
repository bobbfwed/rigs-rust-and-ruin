// What a battle did to each rig, for the summary after it: the state before and after, and the rigs as
// they went in. Who knocked whom out is written down by the rules.

import type { Earned, Heard, MatchState, Rig } from '../../sim/index';

export interface SeatReport {
  seat: number;
  coreBefore: number;
  coreAfter: number;
  /** Damage points done to others. */
  dealt: number;
  beamsLost: number;
  partsLost: number;
  /** Money that came in after the battle, and what for. */
  income: number;
  earned: Earned | null;
  /** Knocked out in this battle: how, and by which seat (-1: nobody). */
  out: { how: 'shot' | 'crash' | 'ruin' | 'fall'; by: number } | null;
  /** The winch moved the rig after the battle: on, because it was stuck, or back up, because it fell off the map. */
  winched: 'stuck' | 'fell' | null;
}

const sum = (e: Earned | undefined): number => (e ? e.base + e.balance + e.damage + e.scrap + e.crates : 0);

/** `built[seat]`: the rig as it went into the battle, null if it was out before. The hardest hitter first. */
export function summarize(before: MatchState, built: readonly (Rig | null)[], after: MatchState): SeatReport[] {
  const list: SeatReport[] = [];
  built.forEach((rig, seat) => {
    const was = before.rigs[seat];
    const now = after.rigs[seat];
    if (!rig || !was?.alive || !now) return;
    list.push({
      seat,
      coreBefore: rig.core,
      coreAfter: now.alive ? now.core : 0,
      dealt: Math.max(0, now.damageDealt - was.damageDealt),
      beamsLost: Math.max(0, rig.beams.length - now.beams.length),
      partsLost: Math.max(0, rig.parts.length - now.parts.length),
      income: now.alive ? sum(now.earned) : 0,
      earned: now.alive ? now.earned ?? null : null,
      out: now.alive ? null : now.out ?? { how: 'shot', by: -1 },
      // Hauled back up, a rig stands exactly where it began.
      winched: !now.alive || !now.winched ? null : now.x === rig.x && now.y === rig.y ? 'fell' : 'stuck',
    });
  });
  return list.sort((a, b) => b.dealt - a.dealt || a.seat - b.seat);
}

/** "knocked out by Wren", with a name for every seat. */
export function outText(out: NonNullable<SeatReport['out']>, name: (seat: number) => string): string {
  const by = out.by >= 0 ? name(out.by) : '';
  switch (out.how) {
    case 'shot': return by ? `Knocked out by ${by}` : 'Knocked out';
    case 'crash': return by ? `Crushed by ${by}` : 'Crushed in a crash';
    case 'ruin': return 'Lost to the ruin';
    case 'fall': return by ? `Fell off the map, pushed by ${by}` : 'Fell off the map';
  }
}

/** "Dent", "Dent and Oops", "Dent, Oops, and 2 more". */
export function listOf(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' and ');
  return names.length === 3 ? `${names[0]!}, ${names[1]!}, and ${names[2]!}` : `${names[0]!}, ${names[1]!}, and ${names.length - 2} more`;
}

/** Why the money came in: "+300 for the round, +120 from crates". Nothing is left out but zeros. */
export function incomeText(e: Earned): string {
  const sign = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);
  const parts: [number, string][] = [[e.base, 'for the round'], [e.damage, 'for damage done'], [e.scrap, 'for scrap'], [e.crates, 'from crates'], [e.balance, e.balance < 0 ? 'upkeep for a heavy rig' : 'because your rig is small']];
  return `${parts.filter(([n]) => n !== 0).map(([n, why]) => `${sign(n)} ${why}`).join(', ')}.`;
}

/** What was heard of rigs nobody could see from here: "You heard shots from the west, far away; from the east, not far off and very far away." */
export function heardText(list: readonly Heard[]): string {
  const far = ['', 'not far off', 'far away', 'very far away'];
  const sides = new Map<string, string[]>();
  for (const k of list) {
    const side = `from the ${k.dir > 0 ? 'east' : 'west'}${k.up > 0 ? ' and high up' : k.up < 0 ? ' and deep down' : ''}`;
    sides.set(side, [...sides.get(side) ?? [], far[k.far]!]);
  }
  return sides.size === 0 ? '' : `You heard shots ${[...sides].map(([side, l]) => `${side}, ${listOf(l)}`).join('; ')}.`;
}
