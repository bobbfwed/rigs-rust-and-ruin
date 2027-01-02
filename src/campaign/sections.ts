// The four sections of the campaign. A mission belongs to the section its id begins with ('s2m04': the second), and its
// place among them is its place in the list of missions. The list is always handed in as ids, so nothing here needs the missions.

/** Cogs a mission has: for winning, and for three challenges. */
export const COGS_EACH = 4;
/** The size a section is meant to have, and the cogs of it that open the next one. */
const FULL_SECTION = 15;
const GATE = 38;

export const SECTION_TITLES = ['Scrapyard', 'Open Country', 'The Ruin', 'The Workshop'] as const;

export interface Section {
  /** Its place, from 0. */
  index: number;
  title: string;
  /** Its missions, in order. */
  ids: readonly string[];
  /** Cogs from the section before that open it. */
  needs: number;
}

/** Its place, from 0; -1 for an id that is of no section. */
export function sectionIndex(id: string): number {
  const m = /^s([1-9]\d*)(?!\d)/.exec(id);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= SECTION_TITLES.length ? n - 1 : -1;
}

/** What the section after one with so many missions needs: 38 of its 60 cogs (two or three of each mission), and the same share while there are fewer than fifteen missions. */
export function gateFor(missions: number): number {
  return Math.min(GATE, Math.ceil((missions * GATE) / FULL_SECTION));
}

export function sectionsOf(ids: readonly string[]): Section[] {
  const own = SECTION_TITLES.map((_, i) => ids.filter(id => sectionIndex(id) === i));
  return SECTION_TITLES.map((title, i) => ({ index: i, title, ids: own[i]!, needs: i === 0 ? 0 : gateFor(own[i - 1]!.length) }));
}
