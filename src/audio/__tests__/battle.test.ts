import { describe, expect, it } from 'vitest';
import { PART_TANK, shellIndex } from '../../sim/constants';
import { EV, addRig, burn, createWorld, eject, explodeAt, fire, hashWorld, hop, launch, levelOnce, noteCrate, setControls, step, tilt } from '../../sim/physics';
import type { World } from '../../sim/physics';
import { RigDraft, bigRig, starterRig, towerRig } from '../../sim/presets';
import { battle } from '../../sim/scenarios';
import type { PartId } from '../../sim/types';
import { jointKey } from '../../sim/types';
import { BattleSound, PER_TICK, SHOT_OF, SNAP_OF, boomOf } from '../battle';
import type { Edges, Output } from '../battle';
import { rndFrom } from '../dsp';
import { SOUND, SOUNDS, SOUND_IDS } from '../sounds';
import type { SoundId } from '../sounds';

interface Note { tick: number; id: SoundId; gain: number; pan: number; score: number }
class Notes implements Output {
  tick = 0;
  played: Note[] = [];
  loops = new Map<SoundId, number>();
  most = new Map<SoundId, number>();
  play(sound: number, gain: number, _cut: number, pan: number, _delay: number, _rate: number, score: number): void { this.played.push({ tick: this.tick, id: SOUND_IDS[sound]!, gain, pan, score }); }
  level(sound: number, gain: number): void { const id = SOUND_IDS[sound]!; this.loops.set(id, gain); this.most.set(id, Math.max(gain, this.most.get(id) ?? 0)); }
  count(id: SoundId): number { return this.played.filter((p) => p.id === id).length; }
}
const floor = (): World => createWorld({ floorY: 500 });
const ear = { x: 0, y: 450, k: 1, w: 1400 };

function run(w: World, ticks: number, o: { before?: (i: number) => void; ruin?: Edges; unseen?: number[]; from?: typeof ear } = {}): Notes {
  const n = new Notes();
  const s = new BattleSound(n, rndFrom(1));
  for (let i = 0; i < ticks; i++) {
    o.before?.(i);
    step(w);
    n.tick = i;
    s.take(w, o.from ?? ear, o.ruin ?? null, o.unseen ? { hidden: o.unseen, spot: (): boolean => true, from: (): { dir: 1; up: 0; far: 1 } => ({ dir: 1, up: 0, far: 1 }) } : null);
  }
  return n;
}

describe('which sound', () => {
  it('every weapon has its own shot, heard once', () => {
    const guns: [PartId, SoundId][] = [['cannon', 'cannon'], ['scatter', 'scatter'], ['mortar', 'mortar'], ['drill', 'drill'], ['cluster', 'cluster'], ['emp', 'emp'], ['railgun', 'rail'], ['howitzer', 'howitzer']];
    for (const [part, id] of guns) {
      const w = floor();
      const r = addRig(w, towerRig(0, 0, 460, true, 3, 'steel', part));
      const n = run(w, 40, { before: (i) => { if (i === 20) fire(w, r, jointKey(0, -10), 60, 40); } });
      expect(n.count(id), id).toBe(1);
      expect(n.played.find((p) => p.id === id)!.tick).toBe(20);
      for (const [, other] of guns) if (other !== id) expect(n.count(other), `${id} is not ${other}`).toBe(0);
    }
    expect(new Set(SHOT_OF.filter((s) => s >= 0)).size).toBe(8);
  });

  it('explosions by size, breaking by material', () => {
    expect([24, 34, 46, 60, 110].map(boomOf)).toEqual([SOUND.boomSmall, SOUND.boomSmall, SOUND.boomMid, SOUND.boomMid, SOUND.boomBig]);
    expect(new Set(SNAP_OF).size).toBe(5);
    const w = floor();
    addRig(w, bigRig(0, 0, 460));
    const n = run(w, 60, { before: (i) => { if (i === 30) explodeAt(w, 0, 380, shellIndex('howitzer'), -1); } });
    expect(n.count('boomBig')).toBe(1);
    expect(n.count('snapTimber')).toBeGreaterThan(0);
    expect(n.count('collapse')).toBe(1);
  });

  it('hops, tilting, driving, landing, a thrown out Core, a crate', () => {
    const w = floor();
    const r = addRig(w, starterRig(0, 0, 460));
    const n = run(w, 420, { before: (i) => {
      if (i === 40) setControls(w, r, 1, false);
      if (i === 100) setControls(w, r, 0, false);
      if (i === 150) hop(w, r, 90, 100);
      if (i === 260) tilt(w, r, 1);
      if (i === 290) tilt(w, r, 0);
      if (i === 300) noteCrate(w, r, 0, 450, 120);
      if (i === 330) eject(w, r, 80);
    } });
    expect(n.count('jet')).toBe(1);
    expect(n.count('landLight') + n.count('landHeavy')).toBeGreaterThan(0);
    expect(n.count('crate')).toBe(1);
    expect(n.count('coreOut')).toBe(1);
    for (const id of ['engine', 'wheels', 'tilt', 'wind'] as const) expect(n.most.get(id) ?? 0, id).toBeGreaterThan(0.1);
    for (const id of ['engine', 'tilt', 'dome', 'storm', 'flood'] as const) expect(n.loops.get(id), id).toBe(0);
  });

  it('creaks under load and not at rest', () => {
    const rest = floor();
    addRig(rest, starterRig(0, 0, 460));
    const quiet = run(rest, 300);
    expect(quiet.played.filter((p) => p.id.startsWith('creak') || p.id === 'groan').length).toBe(0);
    const w = floor();
    // A long arm with a heavy gun at its end, a little more than timber likes.
    const d = new RigDraft(0, 0, 460);
    for (let i = 1; i <= 9; i++) d.beam(i * 2, -2, i * 2 + 2, -2).beam(i * 2, 0, i * 2 + 2, 0).beam(i * 2, 0, i * 2 + 2, -2).beam(i * 2 + 2, 0, i * 2 + 2, -2);
    addRig(w, d.part(20, -2, 'howitzer').rig);
    const n = run(w, 120);
    expect(n.played.filter((p) => p.id.startsWith('creak') || p.id === 'groan').length).toBeGreaterThan(0);
  });
});

/** A world in which nothing happens but what a test writes down. */
function still(write: (w: World, emit: (...v: number[]) => void) => void, from = ear): Notes {
  const w = floor();
  addRig(w, starterRig(0, 0, 460));
  const n = new Notes();
  const s = new BattleSound(n, () => 0.5);
  for (let i = 0; i < 5; i++) {
    step(w);
    w.nev = 0;
    n.tick = i;
    if (i === 2) write(w, (...v) => { w.events.set([...v, 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 8), w.nev * 8); w.nev++; });
    s.take(w, from, null, null);
  }
  return n;
}

describe('how many and how loud', () => {
  it('every kind of event has its sound', () => {
    const table: [number[], SoundId][] = [
      [[EV.CORE_HIT, 0, 450, 0, 0.2, 0.8, 1], 'coreHit'], [[EV.CORE_HIT, 0, 450, 0, 0.002, 0.8, -1], 'coreBurn'], [[EV.CORE_OUT, 0, 450, 0], 'coreOut'],
      [[EV.CORE_LOST, 0, 450, 0, 0, -1, 0], 'coreLost'], [[EV.GROUND_FALL, 0, 450, 900], 'groundFall'], [[EV.EMP, 0, 450, 90, 0], 'pulse'], [[EV.SPLIT, 0, 450, 4], 'split'],
      [[EV.SHIELD, 0, 450, 0, 30, 100], 'domeHit'], [[EV.SHIELD, 0, 450, 0, 30, 0], 'domeOut'], [[EV.FLAK, 0, 450, 0, 10, 460, 0], 'flak'], [[EV.FLAK, 0, 450, 0, 10, 460, 0], 'airburst'],
      [[EV.SURGE, 0, 450, 0, 30], 'surge'], [[EV.CRATE, 0, 450, 0, 120], 'crate'], [[EV.PART_LOST, 0, 450, 0, 3, 2], 'snapSteel'], [[EV.HIT, 0, 450, 0, -1, 0.4, 1, 0], 'hitSteel'],
      [[EV.EXPLOSION, 0, 450, 0, 1, 0], 'spat'], [[EV.LANDING, 0, 450, 0, 300], 'landLight'],
    ];
    for (const [event, id] of table) expect(still((_, emit) => emit(...event)).count(id), id).toBe(1);
  });

  it('equal sounds of one tick are one, a little louder', () => {
    const one = still((_, emit) => emit(EV.EXPLOSION, 0, 450, 34, 0, 0));
    const many = still((_, emit) => { for (let i = 0; i < 20; i++) emit(EV.EXPLOSION, i, 450, 34, 0, 0); });
    expect(one.count('boomSmall')).toBe(1);
    expect(many.count('boomSmall')).toBe(1);
    expect(many.played[0]!.gain).toBeGreaterThan(one.played[0]!.gain);
    expect(many.played[0]!.gain).toBeLessThan(one.played[0]!.gain * 1.6);
  });

  it('starts only a few per tick, the important ones first; small ones are dropped, big ones follow', () => {
    const n = still((w, emit) => {
      emit(EV.LANDING, 0, 450, 0, 300);
      emit(EV.HIT, 0, 450, 0, 0, 0.5, 1, 0);
      emit(EV.EXPLOSION, 0, 450, 34, 0, 0);
      emit(EV.EXPLOSION, 0, 450, 60, 0, 0);
      emit(EV.EXPLOSION, 0, 450, 110, 0, 0);
      emit(EV.EMP, 0, 450, 90, 0);
      emit(EV.CORE_OUT, 0, 450, 0);
      emit(EV.CORE_LOST, 0, 450, 0, 0, -1, 0);
      expect(w.nev).toBe(8);
    });
    const first = n.played.filter((p) => p.tick === 2).map((p) => p.id);
    expect(first).toEqual(['coreLost', 'boomBig', 'coreOut', 'pulse'].slice(0, PER_TICK));
    expect(n.played.filter((p) => p.tick === 3).map((p) => p.id).sort()).toEqual(['boomMid', 'boomSmall']);
    expect(n.count('landLight') + n.count('hitSteel')).toBe(0);
  });

  it('far away is quieter, and further than anyone hears is nothing; a lost Core is heard everywhere', () => {
    const at = (x: number): Notes => still((_, emit) => { emit(EV.EXPLOSION, x, 450, 34, 0, 0); emit(EV.CORE_LOST, x, 450, 0, 0, -1, 0); });
    const near = at(0), far = at(3000), gone = at(40000);
    const boom = (n: Notes): number => n.played.find((p) => p.id === 'boomSmall')?.gain ?? 0;
    expect(boom(near)).toBeGreaterThan(boom(far) * 3);
    expect(far.played.find((p) => p.id === 'boomSmall')!.pan).toBeGreaterThan(0.5);
    expect(boom(gone)).toBe(0);
    expect(gone.count('coreLost')).toBe(1);
  });

  it('does not play what happened while the page slept', () => {
    const w = floor();
    addRig(w, starterRig(0, 0, 460));
    const n = new Notes();
    const s = new BattleSound(n);
    step(w);
    s.take(w, ear, null, null);
    for (let i = 0; i < 50; i++) { if (i === 10) for (let k = 0; k < 5; k++) launch(w, shellIndex('cannon'), 0, -5000, 0, -100, 0, 0); step(w); }
    s.take(w, ear, null, null);
    expect(n.count('cannon')).toBe(0);
  });

  it('belts clatter, and larger wheels sound lower', () => {
    const go = (kind: PartId): { n: Notes; rate: number } => {
      const w = floor();
      const rig = starterRig(0, 0, 440);
      for (const p of rig.parts) if (p.kind === 'wheel') p.kind = kind;
      const r = addRig(w, rig);
      const n = new Notes();
      let rate = 0;
      const level = n.level.bind(n);
      n.level = (sound: number, gain: number, ...more: number[]): void => { if (sound === SOUND.wheels && gain > 0) rate = Math.max(rate, more[2]!); level(sound, gain); };
      const s = new BattleSound(n, rndFrom(1));
      for (let i = 0; i < 160; i++) { setControls(w, r, 1, false); step(w); s.take(w, ear, null, null); }
      return { n, rate };
    };
    const small = go('wheel'), giant = go('giantwheel'), track = go('track');
    expect(small.n.most.get('wheels')).toBeGreaterThan(0.2);
    expect(small.n.most.get('tracks') ?? 0).toBe(0);
    expect(track.n.most.get('tracks')).toBeGreaterThan(0.2);
    expect(track.n.most.get('wheels') ?? 0).toBe(0);
    expect(giant.rate).toBeLessThan(small.rate);
  });

  it('side jets hiss as long as they push; legs are heard as they shoot out and as they fold away', () => {
    const go = (gear: 'jets' | 'legs', unseen: number[]): Notes => {
      const w = floor();
      const rig = starterRig(0, 0, 460);
      rig.gear = gear;
      const r = addRig(w, rig);
      return run(w, 200, { unseen, before: (i) => { if (gear === 'legs') { if (i === 40) levelOnce(w, r); } else if (i === 40) tilt(w, r, 1); else if (i === 80) tilt(w, r, 0); } });
    };
    const jets = go('jets', [0]), legs = go('legs', [0]);
    expect([jets.count('sideOn') > 0, jets.count('legsOut'), jets.count('legsIn')]).toEqual([true, 0, 0]);
    expect(jets.most.get('hiss')).toBeGreaterThan(0.2);
    expect(jets.loops.get('hiss')).toBe(0);
    expect([legs.count('sideOn'), legs.count('legsOut'), legs.count('legsIn')]).toEqual([0, 1, 1]);
    // In the dark both keep quiet.
    expect(go('legs', [1]).count('legsOut')).toBe(0);
    expect(go('jets', [1]).most.get('hiss') ?? 0).toBe(0);
  });

  it('thrusters catch, roar, and go out or cough; the roar steps back when it goes on, and ends with the rig', () => {
    const go = (o: { off?: number; dry?: boolean; unseen?: number[]; dies?: number }): { n: Notes; at: (tick: number) => number } => {
      const w = floor();
      const rig = starterRig(0, 0, 460);
      rig.parts.push({ at: jointKey(-2, 0), kind: 'thruster', facing: 0, wear: 0 }, { at: jointKey(2, 0), kind: 'thruster', facing: 0, wear: 0 });
      const r = addRig(w, rig);
      // (Pinned down, so that it stays within hearing.)
      w.jw[w.rigCore[r]!] = 0;
      const n = new Notes(), s = new BattleSound(n, () => 0.5), roar: number[] = [];
      for (let i = 0; i < 700; i++) {
        burn(w, r, i >= 40 && i < (o.off ?? 1e9));
        w.rigDry[r] = o.dry && i >= (o.off ?? 1e9) ? 1 : 0;
        if (i === o.dies) { burn(w, r, false); w.rigAlive[r] = 0; }
        step(w);
        n.tick = i;
        s.take(w, ear, null, o.unseen ? { hidden: o.unseen, spot: (): boolean => false, from: (): { dir: 1; up: 0; far: 1 } => ({ dir: 1, up: 0, far: 1 }) } : null);
        roar.push(n.loops.get('burn') ?? 0);
      }
      return { n, at: (tick) => roar[tick]! };
    };
    const long = go({});
    expect(long.n.count('burnOn')).toBe(1);
    expect(long.at(60)).toBeGreaterThan(0.2);
    expect(long.at(690)).toBeLessThan(long.at(60) * 0.85);
    expect(long.at(690)).toBeGreaterThan(long.at(60) * 0.5);
    const off = go({ off: 200 }), dry = go({ off: 200, dry: true });
    expect([off.n.count('burnOff'), off.n.count('sputter'), off.at(230)]).toEqual([1, 0, 0]);
    expect([dry.n.count('burnOff'), dry.n.count('sputter'), dry.at(230)]).toEqual([0, 1, 0]);
    expect(go({ dies: 200 }).at(230)).toBe(0);
    // From the dark one hears that somebody takes off, and where, but not the roar.
    const dark = go({ unseen: [1] });
    expect(dark.n.count('burnOn')).toBe(1);
    expect(dark.n.played.find((p) => p.id === 'burnOn')!.pan).toBeGreaterThan(0.5);
    expect(dark.n.most.get('burn') ?? 0).toBe(0);
  });

  it('eight burning rigs are one roar, not much louder than two', () => {
    const roar = (rigs: number): number => {
      const w = floor();
      const n = new Notes(), s = new BattleSound(n, () => 0.5);
      for (let k = 0; k < rigs; k++) { const rig = starterRig(k, k * 120 - 400, 460); rig.parts.push({ at: jointKey(-2, 0), kind: 'thruster', facing: 0, wear: 0 }); addRig(w, rig); }
      for (let i = 0; i < 40; i++) { for (let r = 0; r < rigs; r++) burn(w, r, i > 5); step(w); s.take(w, ear, null, null); }
      return n.loops.get('burn')!;
    };
    expect(roar(8)).toBeGreaterThan(roar(1));
    expect(roar(8)).toBeLessThan(roar(1) * 3);
  });

  it('a fuel tank has a bang of its own, deeper the fuller it was', () => {
    const at = (full: number): Note & { all: SoundId[] } => {
      const n = still((_, emit) => { emit(EV.PART_LOST, 0, 450, 0, 3, PART_TANK); emit(EV.TANK, 0, 450, 0, full, 30 + 46 * full, -1); });
      return { ...n.played.find((p) => p.id === 'tankBlast')!, all: n.played.map((p) => p.id) };
    };
    expect(at(1).all).toEqual(['tankBlast']);
    expect(at(1).gain).toBeGreaterThan(at(0).gain * 1.3);
  });

  it('a rig hidden in the dark does not give itself away by its engine', () => {
    const go = (unseen: number[]): number => {
      const w = floor();
      const r = addRig(w, starterRig(0, 0, 460));
      return run(w, 120, { unseen, before: () => setControls(w, r, 1, false) }).most.get('engine') ?? 0;
    };
    expect(go([0])).toBeGreaterThan(0.2);
    expect(go([1])).toBe(0);
  });

  it('the storm roars near its wall and thunders', () => {
    const w = createWorld({ map: 'terraces', seed: 3 });
    const at = (x: number): Notes => run(w, 700, { ruin: { kind: 'storm', left: 2000, right: 9000, floor: 1e5 }, from: { x, y: 800, k: 1, w: 1400 } });
    const near = at(2300);
    expect(near.most.get('storm')).toBeGreaterThan(0.4);
    expect(near.count('thunder')).toBeGreaterThan(0);
    const far = at(5500);
    expect(far.most.get('storm')).toBeLessThan(near.most.get('storm')! / 2);
  });
});

it('a whole battle: the simulation is untouched, no more than allowed at once, and it is quick', () => {
  const ticks = 400;
  const a = battle();
  for (let i = 0; i < ticks; i++) a.tick();
  const b = battle();
  const n = new Notes();
  const s = new BattleSound(n);
  let spent = 0;
  for (let i = 0; i < ticks; i++) {
    b.tick();
    n.tick = i;
    const core = b.world.rigCore[2]!;
    const from = { x: b.world.jx[core]!, y: b.world.jy[core]!, k: 0.5, w: 1400 };
    const t = performance.now();
    s.take(b.world, from, null, null);
    spent += performance.now() - t;
  }
  expect(hashWorld(b.world)).toBe(hashWorld(a.world));
  const per = new Map<number, number>();
  for (const p of n.played) per.set(p.tick, (per.get(p.tick) ?? 0) + 1);
  expect(Math.max(...per.values())).toBeLessThanOrEqual(PER_TICK);
  for (const id of SOUND_IDS) {
    const at = n.played.filter((p) => p.id === id).map((p) => p.tick);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!, id).toBeGreaterThanOrEqual(Math.max(1, SOUNDS[SOUND[id]]!.gap));
  }
  expect(n.played.length).toBeGreaterThan(50);
  // Measured 0.01 to 0.02 ms; generous, because this machine may be busy.
  expect(spent / ticks).toBeLessThan(0.3);
}, 60000);
