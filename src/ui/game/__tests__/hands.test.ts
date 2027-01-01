// The parts of the hands that need no page: what the mouse means, how much of a flight is shown, the stick, the first hints.
import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../../sim/index';
import { HandHints } from '../handHints';
import { memoryStore } from '../../../session/store';
import { SettingsBook } from '../../../settings';
import { helpParts } from '../helpText';
import { AIM_SECONDS, LimitWord, beyond, firstStretch, mouseAim } from '../liveAim';
import { STICK_R, Thumb, stickLean, stickLift, stickSide } from '../stick';
import type { Hands } from '../stick';

describe('aiming with the mouse', () => {
  it('gives the direction from the gun, and by its distance the power', () => {
    expect(mouseAim(800, 450, 900, 350, 1600, 900)!.angle).toBeCloseTo(45);
    expect(mouseAim(800, 450, 700, 450, 1600, 900)!.angle).toBeCloseTo(180);
    const at = (d: number): number => mouseAim(800, 450, 800 + d, 450, 1600, 900)!.power;
    expect([at(20), at(340), at(600)]).toEqual([10, 100, 100]);
    expect(at(180)).toBeGreaterThan(at(120));
    expect(mouseAim(800, 450, 803, 450, 1600, 900)).toBeNull();
  });
  it('reaches full power inside the window wherever the gun stands, in every direction', () => {
    for (const [x, y] of [[800, 450], [60, 450], [1590, 880], [5, 5], [300, 880]] as const) for (let a = 0; a < 360; a += 5) {
      // Out along that direction until the mouse is at the edge of the window.
      const r = (a * Math.PI) / 180;
      let best = 0, mx = x, my = y;
      while (mx >= 0 && my >= 0 && mx < 1600 && my < 900) { best = Math.max(best, mouseAim(x, y, mx, my, 1600, 900)?.power ?? 0); mx += Math.cos(r) * 2; my -= Math.sin(r) * 2; }
      // (Right in the corner there is no way out to speak of.)
      if (Math.hypot(mx - x, my - y) > 12) expect([x, y, a, best]).toEqual([x, y, a, 100]);
    }
  });
});

describe('the first stretch of the flight', () => {
  it('is no longer than the constant says, fades out, and does not tell where the shell lands', () => {
    const path: number[] = [];
    for (let i = 0; i < 300; i++) path.push(i * 5, i);
    const s = firstStretch(path);
    expect(s.length).toBeLessThanOrEqual(AIM_SECONDS * TICK_RATE + 1);
    expect(s.length).toBeGreaterThan(20);
    expect(s[0]).toBe(1);
    expect(s.at(-1)!).toBeLessThan(0.3);
    for (let i = 1; i < s.length; i++) expect(s[i]!).toBeLessThan(s[i - 1]!);
  });
  it('is short for a railgun as well', () => {
    const path: number[] = [];
    for (let i = 0; i < 100; i++) path.push(i * 50, 0);
    expect(firstStretch(path).length * 50).toBeLessThan(700);
  });
});

it('"turns no further" is said for two seconds, and not again while the rig only rocks', () => {
  const l = new LimitWord(), said: boolean[] = [];
  expect([beyond(90, 90.4), beyond(359, 1), beyond(40, 60)]).toEqual([false, true, true]);
  expect(l.say(0, false)).toBe(false);
  for (let t = 100; t <= 4000; t += 100) said.push(l.say(t, true));
  expect(said.filter(Boolean).length).toBe(20);
  // Free for a moment only: nothing. Free for longer: it is said anew.
  l.say(4100, false);
  expect(l.say(4300, true)).toBe(false);
  for (let t = 4400; t <= 5600; t += 100) l.say(t, false);
  expect(l.say(5700, true)).toBe(true);
});

/** Stands in for the pilot; `down` is what is held. */
function hand(flies: boolean): { down: Set<string>; hands: Hands } {
  const down = new Set<string>();
  return { down, hands: { flies, pull: 0, hold: (what, on): void => { if (on) down.add(what); else down.delete(what); }, holds: (what): boolean => down.has(what) } };
}

describe('the stick', () => {
  it('rests in the middle, and does not flutter at the edge of that', () => {
    expect([stickSide(8, 0), stickSide(14, 0), stickSide(20, 0), stickSide(-20, 0)]).toEqual([0, 0, 1, -1]);
    expect([stickSide(13, 1), stickSide(9, 1), stickSide(-13, 1), stickSide(-20, 1)]).toEqual([1, 0, 0, -1]);
  });
  it('goes on driving when the page had let go of everything while the thumb stayed on it', () => {
    const { down, hands } = hand(false), t = new Thumb(hands, 'finger1', 100, 100);
    t.move(130, 100);
    expect([...down]).toEqual(['right']);
    // The window has lost the focus.
    down.clear();
    t.move(132, 100);
    expect([...down]).toEqual(['right']);
    t.move(60, 100);
    expect([...down]).toEqual(['left']);
    t.move(100 - STICK_R + 2, 100);
    t.up();
    expect([...down]).toEqual([]);
  });
  it('pulled up burns the thrusters of a rig that flies, and leans it sideways, both at once', () => {
    const { down, hands } = hand(true), t = new Thumb(hands, 'finger1', 100, 150);
    t.move(100, 135);
    expect([...down]).toEqual([]);
    t.move(100, 125);
    expect([[...down], hands.pull]).toEqual([['jump'], 0]);
    t.move(122, 125);
    expect([...down].sort()).toEqual(['jump', 'right']);
    expect(hands.pull).toBeGreaterThan(0.3);
    expect(hands.pull).toBeLessThan(0.6);
    // The window has lost the focus, the thumb is still there.
    down.clear();
    t.move(144, 120);
    expect([[...down].sort(), hands.pull]).toEqual([['jump', 'right'], 1]);
    t.move(144, 142);
    expect([...down]).toEqual(['right']);
    t.up();
    expect([[...down], hands.pull]).toEqual([[], 0]);
  });
  it('a thumb that drives does not light them by wandering up a little, and a rig that only hops never does', () => {
    expect([stickLift(12, 30, false), stickLift(21, 60, false), stickLift(21, 0, false), stickLift(12, 0, true), stickLift(9, 0, true)]).toEqual([false, false, true, true, false]);
    expect([stickLean(5), stickLean(-60), stickLean(60)]).toEqual([0, -1, 1]);
    const { down, hands } = hand(false), t = new Thumb(hands, 'finger1', 100, 150);
    t.move(100, 80);
    expect([...down]).toEqual([]);
  });
  it('the page moves under a thumb that holds still (full screen comes or goes): what it holds stays held', () => {
    const { down, hands } = hand(true), t = new Thumb(hands, 'finger1', 100, 150);
    t.move(130, 115);
    expect([...down].sort()).toEqual(['jump', 'right']);
    const pull = hands.pull;
    t.shift(0, 86);
    t.move(130, 201);
    expect([[...down].sort(), hands.pull]).toEqual([['jump', 'right'], pull]);
    // Back in the lower page, where the old middle would lie below the edge.
    t.shift(0, -86);
    t.move(130, 115);
    expect([[...down].sort(), hands.pull]).toEqual([['jump', 'right'], pull]);
    t.move(100, 150);
    expect([...down]).toEqual([]);
  });
  it('a thruster is shot off while the thumb is up: nothing stays held', () => {
    const { down, hands } = hand(true), t = new Thumb(hands, 'finger1', 100, 150);
    t.move(100, 110);
    hands.flies = false;
    t.move(100, 109);
    expect([...down]).toEqual([]);
  });
  it('stays where it is, however far the thumb goes, and wherever it lands', () => {
    const { down, hands } = hand(true), t = new Thumb(hands, 'finger1', 100, 150);
    t.move(260, 20);
    expect([[...down].sort(), t.mid, t.high, hands.pull]).toEqual([['jump', 'right'], 100, 150, 1]);
    // Back over the middle it turns round, not before.
    t.move(120, 150);
    expect([...down]).toEqual(['right']);
    t.move(80, 150);
    expect([[...down], t.mid, t.high]).toEqual([['left'], 100, 150]);
  });
});

describe('the hints of the first live battle', () => {
  const store = (start?: string): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> => { let v = start ?? null; return { getItem: (): string | null => v, setItem: (_, s): void => { v = s; }, removeItem: (): void => { v = null; } }; };
  const idle = { drive: false, fire: false, hop: false, fly: false };
  it('come one at a time, and each goes once it is done', () => {
    const s = store(), h = new HandHints(s);
    let t = 0;
    const run = (ms: number, doing: Partial<typeof idle>): void => { for (let i = 0; i < ms; i += 20) h.look(t += 20, { ...idle, ...doing }, false); };
    expect(h.step).toBe('drive');
    run(1000, {});
    expect(h.step).toBe('drive');
    run(700, { drive: true });
    expect(h.step).toBe('fire');
    // Hopping before its turn counts too.
    run(40, { hop: true });
    expect(h.step).toBe('fire');
    run(500, { fire: true });
    expect(h.step).toBeNull();
    expect(new HandHints(s).step).toBeNull();
    h.again();
    expect([h.step, new HandHints(s).step]).toEqual(['drive', 'drive']);
  });
  it('flying comes with the first rig that can, also for whoever knows the rest, and then in the place of hopping', () => {
    const s = store('2:drive,fire,hop'), h = new HandHints(s);
    h.look(0, idle, false);
    expect(h.step).toBeNull();
    h.look(20, idle, true);
    expect(h.step).toBe('fly');
    for (let t = 40; t < 1500; t += 20) h.look(t, { ...idle, fly: true }, true);
    expect(h.step).toBeNull();
    expect(new HandHints(s).step).toBeNull();
    // The first time with a rig that flies: flying comes first of all, then driving, then firing.
    const f = new HandHints(store()), order: (string | null)[] = [];
    f.look(0, idle, true);
    let t = 0;
    for (const did of ['fly', 'drive', 'fire'] as const) { order.push(f.step); for (let i = 0; i < 80; i++) f.look(t += 20, { ...idle, [did]: true }, true); }
    expect([order, f.step]).toEqual([['fly', 'drive', 'fire'], null]);
    const n = new HandHints(store('2:drive,fire'));
    expect(n.step).toBe('hop');
    n.look(0, idle, true);
    expect(n.step).toBe('fly');
  });
  it('do not stand there for ever, and what was not reached comes in the next battle', () => {
    const s = store(), h = new HandHints(s);
    for (let t = 0; t < 15000; t += 50) h.look(t, idle, false);
    expect(h.step).toBe('fire');
    expect(new HandHints(s).step).toBe('fire');
  });
  it('come again for whoever learned the keys before they were changed, and never without storage', () => {
    expect(new HandHints(store('1')).step).toBe('drive');
    expect(new HandHints(null).step).toBeNull();
  });
});

it('the help speaks of the battle of this match', () => {
  const text = (live: boolean): string => JSON.stringify(helpParts(live, false, new SettingsBook(memoryStore()).now));
  expect(text(true)).toContain('Space, left button');
  expect(text(true)).not.toContain('timeline');
  expect(text(false)).toContain('timeline');
});
