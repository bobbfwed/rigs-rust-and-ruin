// Three devices of one player, with everything that can happen to them in a random order: in the end all have the same, and nothing is lost.

import { describe, expect, it } from 'vitest';
import { ALL } from '../../campaign/__tests__/helpers';
import { CAMPAIGN_KEY, DESIGNS_KEY } from '../../campaign';
import type { Design } from '../../campaign';
import { settle } from '../../session/__tests__/helpers';
import { KEY_ACTIONS, PARTS } from '../../settings';
import { makeRng, rngFloat } from '../../sim/fixed';
import { ASKED_KEY, keyOf, loadLedger } from '../ledger';
import { MemoryCloud } from '../memoryCloud';
import { ANN, DAY, Device, build, numberOf, rig, win } from './devices';

const NAMES = ['Tower', 'Ram', 'Crab', 'tower ', 'Bus'];
const MISSIONS = ALL.slice(0, 4);

async function play(seed: number, steps: number): Promise<void> {
  const rng = makeRng(seed), below = (n: number): number => Math.floor(rngFloat(rng) * n), one = <T>(list: readonly T[]): T => list[below(list.length)]!;
  const cloud = new MemoryCloud();
  const offsets = [0, below(2) * -400 * DAY, below(2) * 3000 * DAY];
  const devices = offsets.map(o => new Device(cloud, null, 1_700_000_000_000 + o));
  const signedIn = new Set<Device>();
  // (With a chance of their own, so that everything else happens as it did before there were settings.)
  const other = makeRng(seed + 5000), pick = <T>(list: readonly T[]): T => list[Math.floor(rngFloat(other) * list.length)]!;
  let count = 0;
  /** Rigs, builds, names and parts of the settings that somebody has replaced or deleted on purpose, having seen them. */
  const past = new Set<string>();
  /** All rigs there ever were, and the one each took the place of: its player had seen that. And which were deleted. */
  const seen = new Set<number>(), before = new Map<number, number>(), deleted = new Set<number>(), quickly = new Map<Device, Map<string, Design>>();
  const cogs = new Map<string, number>(), best = new Map<string, number>(), built = new Set<string>();
  /** Rigs of devices that have sent them for the first time and never heard whether they arrived. */
  const unsure = new Set<number>();
  const watch = (d: Device): void => { if (d.store.get(ASKED_KEY)) d.campaign.designs.forEach(x => unsure.add(numberOf(x))); };
  /** A rig and all those before it. */
  const line = (n: number): number[] => { const old = before.get(n); return old === undefined ? [n] : [n, ...line(old)]; };

  /** One part of the settings is changed, or set back. What was there before has been seen by the player, and so must not come back. */
  const set = (d: Device): void => {
    const part = pick(PARTS), old = d.settings.partText(part), n = ++count;
    if (pick([0, 0, 0, 1])) d.settings.reset(part);
    else if (part === 'sound') { d.settings.setSound('battle', (n % 100) / 100); d.settings.setSound('wind', Math.floor(n / 100) / 100); }
    else if (part === 'keys') d.settings.setKey(pick(KEY_ACTIONS), 0, `Test${n}`);
    else if (part === 'pad') d.settings.setButton('fire', 1, n % 9);
    else d.settings.setPlaces({ fire: { x: n, y: -n, s: 1 } });
    // (Buttons, and what was set back, may be the same twice without having come back.)
    if (old !== null && part !== 'pad' && !plain.has(old)) past.add(`${part} ${old}`);
    touched.add(part);
  };
  const touched = new Set<(typeof PARTS)[number]>(), plain = new Set(['{}', '{"all":0.7}', '{"rim":true}']);

  /** What was counted on all devices together. A battle may have been watched in two tabs, and is known by its key. */
  let shots = 0;
  const battle = (d: Device): void => { const n = pick([1, 2, 3]); if (d.stats.once([`r${++count}`], { rounds: 1, shots: n })) shots += n; };

  const edit = (d: Device): void => {
    if (pick([0, 0, 1])) set(d);
    if (pick([0, 0, 1])) battle(d);
    const what = below(10);
    d.clock.t += below(5000);
    if (what < 3) {
      const name = one(NAMES), shown = d.campaign.designs.find(x => keyOf(x.name) === keyOf(name)), n = ++count;
      // (Deleted and made anew before the page has written that down is the same as changed.)
      const ledger = loadLedger(d.store), e = ledger && ledger !== 'newer' ? ledger.entries.designs.get(keyOf(name)) : undefined, quick = quickly.get(d)?.get(keyOf(name));
      // (Nor can it know better of what was sent before there was an answer.)
      const old = shown ?? (e?.is?.mark || (!e?.is && e?.next?.mark) || d.store.get(ASKED_KEY) ? quick : undefined);
      if (!d.campaign.saveDesign(rig(n), name).ok) return;
      seen.add(n);
      if (old) { past.add(`rig ${numberOf(old)}`); before.set(n, numberOf(old)); }
    } else if (what < 5) {
      const old = d.campaign.designs.length > 0 ? one(d.campaign.designs) : null;
      if (!old) return;
      d.campaign.removeDesign(old.name);
      // (On a device that is full the campaign itself gets it back from the store.)
      d.campaign.refresh();
      if (d.campaign.designs.some(x => numberOf(x) === numberOf(old))) return;
      past.add(`rig ${numberOf(old)}`);
      deleted.add(numberOf(old));
      if (!quickly.has(d)) quickly.set(d, new Map());
      quickly.get(d)!.set(keyOf(old.name), old);
    } else if (what < 7) {
      const id = one(MISSIONS), n = ++count, old = d.buildOf(id);
      if (old >= 0) past.add(`build ${old}`);
      d.campaign.saveDraft(id, build(n));
      built.add(id);
    } else if (what < 9) {
      const id = one(MISSIONS), n = ++count, old = d.buildOf(id), ticks = 100 + below(900), list = `x${one('.x'.split(''))}${one('.x'.split(''))}${one('.x'.split(''))}`;
      if (old >= 0) past.add(`build ${old}`);
      d.campaign.record(id, win(list, { ticks }), build(n));
      built.add(id);
      cogs.set(id, (cogs.get(id) ?? 0) | [...list].reduce((m, c, i) => (c === 'x' ? m | (1 << i) : m), 0));
      best.set(id, Math.min(best.get(id) ?? Infinity, ticks));
    } else {
      if (d.name) past.add(`name ${d.name}`);
      d.name = `N${++count}`;
    }
    watch(d);
  };

  // Before anybody signs in.
  for (const d of devices) for (let i = below(8); i > 0; i--) edit(d);

  for (let i = 0; i < steps; i++) {
    const d = one(devices), { saves } = d.service, what = below(20);
    if (what < 9) edit(d);
    else if (what < 10) { edit(d); d.sync.hidden(); }
    else if (what < 11) saves.online = !saves.online;
    else if (what < 12) d.online = !d.online;
    else if (what < 13) d.playing = d.playing ? null : one(MISSIONS);
    else if (what < 14) saves.twice = !saves.twice;
    else if (what < 15) saves.loseAnswer = !saves.loseAnswer;
    else if (what < 16) {
      // The device is full for a while.
      const key = one([CAMPAIGN_KEY, DESIGNS_KEY]);
      d.store.full = (k): boolean => k === key;
      // (What is replaced now is still in the store, and may come up again.)
      if (key === DESIGNS_KEY) d.campaign.designs.forEach(x => unsure.add(numberOf(x)));
      edit(d);
      await d.look();
      watch(d);
      d.store.full = (): boolean => false;
      // (What did not fit is written with the next change.)
      const id = one(MISSIONS), n = ++count;
      if (d.buildOf(id) >= 0) past.add(`build ${d.buildOf(id)}`);
      d.campaign.saveDraft(id, build(n));
      built.add(id);
      await d.rest(100);
    } else if (what < 17) {
      // The page is gone in the middle of bringing something onto the device.
      d.clock.t += 40_000;
      d.sync.storageChanged();
      const open = saves.hold();
      d.sync.shown();
      await settle();
      d.store.left = below(6);
      open();
      await settle();
      await d.restart();
    } else if (what < 18) await d.restart();
    else {
      // A sync, with something done while it is on its way. (Those of the other devices have ended.)
      await settle();
      const inCloud = (): number[] => (JSON.parse(cloud.docs('ann').designs?.data ?? '{"designs":[]}') as { designs: { design?: Design }[] }).designs.flatMap(x => (x.design ? numberOf(x.design) : []));
      const mine = [...d.campaign.designs.map(numberOf), ...inCloud()], first = !signedIn.has(d), open = saves.hold();
      if (first) {
        signedIn.add(d);
        d.person = ANN;
        d.service.signIn.people.google = ANN;
        void d.sync.signIn('google');
      } else { d.clock.t += 40_000; d.sync.shown(); }
      await settle();
      if (first && d.sync.state.status === 'syncing' && saves.asked === 1 && !saves.loseAnswer && cloud.players.has('ann')) {
        // Nothing the device or the account had before is missing in the account now, whatever names they had.
        const there = new Set(inCloud());
        for (const n of mine) expect(there.has(n), `rig ${n} at the first sync`).toBe(true);
      }
      for (let k = below(3); k > 0; k--) edit(d);
      open();
      await settle();
      if (below(2)) await d.rest();
    }
    watch(d);
  }

  // (Requests that are still on their way end first.)
  await settle();
  for (const d of devices) {
    watch(d);
    d.online = true;
    d.playing = null;
    Object.assign(d.service.saves, { online: true, twice: false, loseAnswer: false });
    if (!signedIn.has(d)) await d.signIn(ANN);
  }
  for (let round = 0; round < 3; round++) for (const d of devices) { if (round === 2) cloud.writes = 0; await d.look(); await d.rest(); watch(d); }

  const [a, b, c] = devices;
  expect(b!.all).toBe(a!.all);
  expect(c!.all).toBe(a!.all);
  expect(cloud.writes, 'writes although all is the same').toBe(0);
  for (const d of devices) expect(d.sync.state).toMatchObject({ status: 'synced', dirty: false, waitingRigs: 0 });
  // Cogs and times: of all devices together.
  for (const [id, mask] of cogs) expect(a!.campaign.mission(id).cogs, id).toBe(mask);
  for (const [id, ticks] of best) expect(a!.campaign.mission(id).best, id).toBe(ticks);
  // What somebody replaced or deleted after having seen it is gone, and stays gone.
  const rigs = new Set(a!.campaign.designs.map(numberOf));
  // (But for this: a device that never heard whether its first saves arrived cannot know that what another one made of them came after its own.)
  for (const n of rigs) if (!unsure.has(n)) expect(past.has(`rig ${n}`), `rig ${n} is back`).toBe(false);
  for (const id of built) { const n = a!.buildOf(id); expect(n, id).toBeGreaterThan(0); expect(past.has(`build ${n}`), `build ${n} is back`).toBe(false); }
  if (a!.name) expect(past.has(`name ${a!.name}`)).toBe(false);
  expect(a!.stats.totals.shots ?? 0).toBe(shots);
  for (const p of touched) { const text = a!.settings.partText(p); expect(text, p).not.toBeNull(); expect(past.has(`${p} ${text}`), `${p} ${text} is back`).toBe(false); }
  // Every other rig is there. It may only have lost against what somebody else has made of the same older rig, or against its deletion.
  for (const n of seen) {
    if (rigs.has(n) || past.has(`rig ${n}`)) continue;
    const [, ...older] = line(n);
    const rival = older.some(o => deleted.has(o)) || [...seen].some(m => m !== n && !older.includes(m) && line(m).some(o => older.includes(o)));
    expect(rival, `rig ${n} is lost`).toBe(true);
  }
}

describe('three devices of one player', () => {
  for (const from of [0, 100, 200, 300]) {
    it(`are the same in the end, and nothing is lost (${from})`, async () => {
      for (let seed = from + 1; seed <= from + 40; seed++) {
        try { await play(seed, 60); } catch (e) { throw new Error(`seed ${seed}: ${e instanceof Error ? e.message : String(e)}`, { cause: e }); }
      }
    }, 30_000);
  }
});
