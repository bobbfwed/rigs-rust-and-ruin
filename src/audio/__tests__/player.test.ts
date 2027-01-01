// The way from each sound to the loudspeaker, on audio nodes that only take notes: which volumes it passes.
import { beforeEach, describe, expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import { SOUND_GROUPS } from '../../settings/actions';
import type { Bank } from '../bank';
import { AudioEngine } from '../index';
import { Player } from '../player';
import { LEVELS } from '../settings';
import type { Levels } from '../settings';
import { KIND_OF, SOUND, SOUNDS, SOUND_IDS, isUi } from '../sounds';

/** `value` is at once what a slow change will come to; `jumps` counts those that are not slow. */
class Param {
  slow = 0;
  jumps = 0;
  constructor(private v: number) {}
  get value(): number { return this.v; }
  set value(v: number) { this.v = v; this.jumps++; }
  setTargetAtTime(v: number): void { this.v = v; this.slow++; }
  setValueAtTime(v: number): void { this.v = v; }
  cancelScheduledValues(): void { /* nothing is scheduled here */ }
}
class Node {
  to: Node[] = [];
  onended: (() => void) | null = null;
  buffer: unknown = null;
  loop = false;
  type = '';
  curve: unknown = null;
  readonly gain = new Param(1);
  readonly frequency = new Param(0);
  readonly playbackRate = new Param(1);
  readonly offset = new Param(0);
  readonly pan = new Param(0);
  readonly Q = new Param(0);
  readonly threshold = new Param(0);
  readonly knee = new Param(0);
  readonly ratio = new Param(0);
  readonly attack = new Param(0);
  readonly release = new Param(0);
  constructor(readonly what: string) {}
  connect(n: Node): void { this.to.push(n); }
  disconnect(): void { this.to = []; }
  start(): void { started.push(this); }
  stop(): void { /* goes on until the test is over */ }
  /** All that a sound loses between here and the loudspeaker; 0 if it does not get there. */
  out(): number { return this.what === 'speaker' ? 1 : this.gain.value * this.to.reduce((n, x) => n + x.out(), 0); }
  passes(what: string): boolean { return this.what === what || this.to.some((x) => x.passes(what)); }
}
let started: Node[] = [];
/** (Each more important than the one before, so that it gets a voice.) */
let score = 99;
const make = (what: string) => (): Node => new Node(what);
const context = (): BaseAudioContext => ({
  currentTime: 1, destination: new Node('speaker'), createGain: make('gain'), createWaveShaper: make('limit'), createDynamicsCompressor: make('press'), createConstantSource: make('whisper'),
  createBiquadFilter: make('low'), createStereoPanner: make('side'), createBufferSource: make('source'),
}) as unknown as BaseAudioContext;
const bank = { pick: () => ({ duration: 1 }), start: () => undefined, stop: () => undefined } as unknown as Bank;

beforeEach(() => { started = []; });
const player = (levels: Levels, voices = 4): Player => { const p = new Player(context(), bank, voices); p.setLevels(levels, true); started = []; return p; };
/** Plays it, and gives back what has begun to sound. */
function sound(p: Player, id: number, gain = 1): Node | undefined {
  started = [];
  if (SOUNDS[id]!.loop) p.level(id, gain, 2000, 0, 1); else if (isUi(id)) p.playUi(id); else p.play(id, gain, 2000, 0, 0, 1, ++score);
  return started.at(-1);
}
const FULL: Levels = { all: 1, battle: 1, engines: 1, ui: 1, wind: 1 };

describe('the volumes', () => {
  it('each sound hears its own and the one over everything, and no other', () => {
    SOUND_IDS.forEach((id, i) => {
      const full = sound(player(FULL), i)!.out();
      expect(full, id).toBeGreaterThan(0);
      for (const g of SOUND_GROUPS) {
        const mine = g === 'all' || g === KIND_OF[i];
        expect(sound(player({ ...FULL, [g]: 0.5 }), i)!.out() / full, `${id} ${g}`).toBeCloseTo(mine ? 0.25 : 1, 9);
      }
    });
  });
  it('at 0 a group is silent: it does not even begin, and takes no voice from the others', () => {
    SOUND_IDS.forEach((id, i) => {
      const p = player({ ...FULL, [KIND_OF[i]!]: 0 });
      expect(sound(p, i), id).toBeUndefined();
      expect(p.voices.active(1), id).toBe(0);
      expect(sound(player({ ...FULL, all: 0 }), i)!.out(), id).toBe(0);
    });
  });
  it('what sounds already follows, without a jump', () => {
    for (const id of ['cannon', 'engine', 'coreLost', 'order'] as const) {
      const p = player(FULL), s = sound(p, SOUND[id])!, before = s.out(), ways: Node[] = [];
      const walk = (n: Node): void => { ways.push(n); n.to.forEach(walk); };
      walk(s);
      const jumps = ways.map((n) => n.gain.jumps);
      p.setLevels({ ...FULL, [KIND_OF[SOUND[id]]!]: 0 });
      expect([before > 0, s.out()], id).toEqual([true, 0]);
      expect(ways.map((n) => n.gain.jumps), id).toEqual(jumps);
      p.setLevels(FULL);
      expect(s.out(), id).toBeCloseTo(before, 9);
    }
  });
  it('those of the world come before the compressor, and the interface goes past it', () => {
    const p = player(FULL);
    for (const id of ['cannon', 'jet', 'wind', 'coreLost'] as const) expect(sound(p, SOUND[id])!.passes('press'), id).toBe(true);
    expect(sound(p, SOUND.order)!.passes('press')).toBe(false);
  });
  it('a voice that goes from one kind of sound to another changes its volume with it, and what fades keeps the old one', () => {
    const p = player({ ...FULL, engines: 0.5 }, 1), full = sound(player(FULL), SOUND.jet)!.out();
    const shot = sound(p, SOUND.cannon)!;
    const jet = sound(p, SOUND.jet)!;
    expect(jet.out()).toBeCloseTo(full / 4, 9);
    // (Cut off: its own gain has gone to 0, and nothing of it has moved to the other group.)
    expect(shot.out()).toBe(0);
    expect(shot.passes('press')).toBe(true);
    shot.onended!();
    expect(shot.passes('press')).toBe(false);
    expect(jet.out()).toBeCloseTo(full / 4, 9);
    // The same once the voice is free.
    (p.ctx as unknown as { currentTime: number }).currentTime = 50;
    expect(sound(p, SOUND.cannon)!.out()).toBeCloseTo(full, 9);
  });
  it('the engines do not make room for a big sound that is turned off', () => {
    const p = player({ ...FULL, battle: 0 }), engine = sound(p, SOUND.engine)!, before = engine.out();
    sound(p, SOUND.coreLost);
    expect(engine.out()).toBe(before);
  });
});

describe('the engine', () => {
  const engine = (levels: Partial<Levels>): AudioEngine => { const a = new AudioEngine({ context: context(), store: memoryStore(), bank, levels: { ...LEVELS, ...levels } }); started = []; return a; };
  it('gives the volumes on, and begins with those it was told before there was sound', () => {
    const a = engine({ ui: 0 });
    a.ui('order');
    expect(started).toHaveLength(0);
    a.setLevels({ ...LEVELS, all: 1 });
    a.ui('order');
    expect(started.at(-1)!.out()).toBeGreaterThan(0);
  });
  it('lets hear a sound of each kind', () => {
    for (const g of SOUND_GROUPS) {
      const a = engine({});
      a.sample(g);
      expect(started, g).toHaveLength(1);
      a.dispose();
      const off = engine({ [g]: 0 });
      off.sample(g);
      expect(started.every((s) => s.out() === 0), g).toBe(true);
      off.dispose();
    }
  });
});
