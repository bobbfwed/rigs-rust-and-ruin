// The profiles of an account (src/profiles). Each has saves of its own there, which sync as those of the first one always have: sync.ts is told nothing of it. This stands between the two and
// keeps the list of who is in which place, `people`, in the same request. So a place never changes hands unnoticed: two devices without a network may both have put somebody into place 2.

import type { People, Profiles } from '../profiles/profiles';
import { NOBODY, isBorn, readList } from '../profiles/profiles';
import type { Slot } from '../profiles/keys';
import type { CloudDoc, CloudDocs, CloudSaves } from './types';
import { AccountError, DOC_KINDS } from './types';

const VERSION = 1;
/** So many deleted ones are remembered, the newest. */
const GONE_MOST = 30;

/** Null: from a later version of the game, which nobody here reads or changes. */
export function readPeople(doc: CloudDoc | undefined): People | null {
  if (!doc) return NOBODY;
  if (doc.v > VERSION) return null;
  let x: unknown = null;
  try { x = JSON.parse(doc.data); } catch { /* nobody */ }
  const o = (typeof x === 'object' && x !== null ? x : {}) as { list?: unknown; gone?: unknown };
  return { list: readList(o.list), gone: Array.isArray(o.gone) ? o.gone.filter(isBorn).slice(-GONE_MOST) : [] };
}
export const peopleDoc = (p: People): CloudDoc => ({ v: VERSION, data: JSON.stringify({ list: p.list, gone: p.gone }) });
/** The same without this one. */
export const without = (p: People, slot: Slot): People => { const { [slot]: was, ...list } = p.list; return { list, gone: was ? [...p.gone.filter(b => b !== was.born), was.born].slice(-GONE_MOST) : p.gone }; };

/** The saves of the profile in one place, as sync.ts knows them. `restart`: this page is not the player's any more, and is loaded anew. */
export function savesOf(base: CloudSaves, profiles: Profiles, slot: Slot, restart: () => void): CloudSaves {
  return {
    erase: uid => base.erase(uid),
    drop: (uid, at, people) => base.drop(uid, at, people),
    people: uid => base.people(uid),
    async update(uid, change): Promise<void> {
      let people: People | null = NOBODY, elsewhere = false;
      await base.update(uid, (found) => {
        const { people: doc, ...own } = found, me = profiles.all.find(p => p.slot === slot);
        people = readPeople(doc);
        elsewhere = false;
        const there = people?.list[slot];
        // (Deleted on another device, or the place is somebody else's: nothing of this one may be mixed with what is there.)
        if (slot !== '' && me && people && (people.gone.includes(me.born) || (there && there.born !== me.born))) { elsewhere = true; return {}; }
        const write: CloudDocs = change(own);
        if (!people || !me || DOC_KINDS.every(kind => !write[kind])) return write;
        // (The first place is one person's on all devices: whoever was there first has given it its mark.)
        const born = slot === '' && there ? there.born : me.born;
        if (there?.name === me.name && there.born === born) return write;
        people = { ...people, list: { ...people.list, [slot]: { name: me.name, born } } };
        return { ...write, people: peopleDoc(people) };
      }, slot);
      if (people && profiles.take(uid, people)) { restart(); throw new AccountError('FAILED', 'this profile has another place now'); }
      if (elsewhere) throw new AccountError('FAILED', 'no place is left for this profile');
    },
  };
}
