// Shared bits for the tests of missions: small missions on flat ground, and a battle in which the test is the player.
import { ANCHOR, DIRT, addMission, applyBuild, createMission, finishCombat, giveLive, startCombat, stepCombat } from '../index';
import type { BuildOp, Combat, LiveAct, MatchState, MissionDef, MissionResult, RigSpec } from '../index';
import { slab } from '../pieces';

let made = 0;

/** Flat ground at this height, 2000 wide. A rig with wheels stands with its Core at about FLOOR - 38, the bare Core at FLOOR - 22. */
export const FLOOR = 600;

/** A mission with nothing in it but what the test asks for. (Each gets an id of its own: the ground of an id is remembered.) */
export function draft(part: Partial<MissionDef> = {}): MissionDef {
  return addMission({
    id: `test-${++made}`, title: 'Test', hint: 'None.',
    map: { w: 2000, h: 1000, pieces: [slab(DIRT, 0, 2000, FLOOR, 400), slab(ANCHOR, 0, 2000, 980, 20)] },
    seed: 5, wind: 0, light: 1, start: { x: 300, y: 500 }, rig: 'bare', money: 1000,
    mats: ['timber', 'steel'], parts: ['wheel', 'cannon', 'tank'], secs: 20, foes: [], things: [],
    goal: { t: 'reach', zone: { x: 1700, y: 400, w: 200, h: 200 } },
    cogs: [{ t: 'time', secs: 10 }, { t: 'money', most: 100 }, { t: 'time', secs: 15 }],
    ...part,
  });
}

/** Two wheels right on the cradle. */
export const CART: RigSpec = { mirror: true, beams: [], parts: [[2, 2, 'wheel']] };
/** A gun on a tripod over the bare cradle. */
export const POST: RigSpec = { mirror: true, beams: [[2, -2, 0, -4, 'steel'], [2, 2, 4, 2, 'steel'], [2, 0, 4, 2, 'steel']], parts: [[0, -4, 'cannon', 90]] };

/** Tries a mission. `hands` is the player: called before every tick. `others`: whoever acts for the other seats. */
export function attempt(def: MissionDef | MatchState, hands: (c: Combat) => LiveAct[] = () => [], build: BuildOp[] = [], each?: (c: Combat) => void, others?: (c: Combat) => void): { c: Combat; after: MatchState; last: MissionResult } {
  const s = 'v' in def ? def : createMission(def.id);
  const built = applyBuild(s, 0, build);
  if (!built.ok) throw new Error(`${built.code}: ${built.message}`);
  const c = startCombat(s, s.rigs.map((_, i) => (i === 0 ? { build, orders: [] } : null)));
  while (!c.done) {
    for (const act of hands(c)) giveLive(c, { tick: c.tick, seat: 0, act });
    others?.(c);
    stepCombat(c);
    each?.(c);
  }
  const after = finishCombat(c);
  return { c, after, last: after.last! };
}

export const drive = (dir: -1 | 1) => (c: Combat): LiveAct[] => (c.tick === 0 ? [{ t: 'drive', dir }] : []);
/** Where the Core of a seat is. */
export const coreX = (c: Combat, seat = 0): number => c.world.jx[c.world.rigCore[c.rigOf[seat]!]!]!;
export const coreY = (c: Combat, seat = 0): number => c.world.jy[c.world.rigCore[c.rigOf[seat]!]!]!;
/** Destroys the Core of a seat at once, as a direct hit would. */
export function kill(c: Combat, seat: number): void {
  c.world.rigHp[c.rigOf[seat]!] = 1e-9;
}
