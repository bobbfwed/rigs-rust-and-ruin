// The parts of the mission's side of the game screen that can be tried without a page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMission, missionById, startCombat, stepCombat } from '../../../sim/index';
import type { MissionDef } from '../../../sim/index';
import { MissionSide, missionTitle } from '../missionSide';
import type { SideHost } from '../missionSide';

vi.mock('../campaign.css', () => ({}));

/** Just enough of a page for a few nested elements. */
class Node0 {
  className = ''; textContent = ''; kids: Node0[] = [];
  constructor(readonly tag: string) {}
  setAttribute(): void { /* not looked at */ }
  appendChild(c: Node0): void { this.kids.push(c); }
}
const def = missionById('s1m01')!;

describe('the title of a mission', () => {
  beforeEach(() => vi.stubGlobal('document', { createElement: (t: string) => new Node0(t) }));
  afterEach(() => vi.unstubAllGlobals());
  const words = (d: MissionDef, n = 0): string[] => (missionTitle(d, n) as unknown as Node0).kids.map(q => q.textContent);
  it('has the brief instruction under it, and nothing at all where there is none', () => {
    const bare = Object.fromEntries(Object.entries(def).filter(([k]) => k !== 'brief')) as unknown as MissionDef;
    expect(words({ ...bare, brief: 'Stay alive for 40 seconds.' })).toEqual(['Scrapyard 1', def.title, 'Stay alive for 40 seconds.']);
    expect(words(bare)).toEqual(['Scrapyard 1', def.title]);
    expect(words(bare, -1)[0]).toBe('Mission');
  });
});

describe('what is asked every frame', () => {
  const c = startCombat(createMission('s1m01'), [null]), run = c.mission!;
  it('the bar is new once a second, and when something was picked up', () => {
    const side = new MissionSide({} as SideHost);
    expect(side.news(def, c)).toBe(true);
    let news = 0;
    for (let i = 0; i < 60; i++) { stepCombat(c); if (side.news(def, c)) news++; }
    expect(news).toBe(1);
    expect(side.news(def, c)).toBe(false);
    run.lampsLeft++;
    expect([side.news(def, c), side.news(def, c)]).toEqual([true, false]);
  });
  it('the marks of the overview are the same list each time, without what is gone', () => {
    const side = new MissionSide({} as SideHost);
    const goal = def.goal.t === 'reach' ? def.goal.zone : null!, two: MissionDef = { ...def, things: [{ t: 'cog', id: 'a', x: 10, y: 20 }, { t: 'mine', id: 'b', x: 30, y: 40 }] };
    const flag = { kind: 'goal', x: goal.x + goal.w / 2, y: goal.y + goal.h }, first = side.marks(two, null), mark = first[0];
    expect(first).toEqual([{ kind: 'cog', x: 10, y: 20 }, { kind: 'mine', x: 30, y: 40 }, flag]);
    const gone = { ...run, things: two.things.map((d, i) => ({ def: d, x: d.x + 1, y: d.y, px: d.x, py: d.y, goneAt: i ? -1 : 5, left: 1 })) };
    expect(side.marks(two, gone as never)).toEqual([{ kind: 'mine', x: 31, y: 40 }, flag]);
    expect([side.marks(two, null) === first, first[0] === mark, first.length]).toEqual([true, true, 3]);
  });
});
