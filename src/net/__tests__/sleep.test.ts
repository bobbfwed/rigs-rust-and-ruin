// A page that slept (a phone that locked, a laptop lid) must not take its own sleep for everyone
// else's silence. Silence is counted only in time the page was running: one timer run adds at most
// about one beat interval, however long the real gap was.

import { describe, it, expect } from 'vitest';
import { heartbeat } from '../heartbeat';
import { memoryPair } from '../../session/memoryConn';
import { fakeRules } from '../../session/fakeRules';
import { HostSession } from '../../session/hostSession';
import { ClientSession } from '../../session/clientSession';
import { ManualScheduler, settle } from '../../session/__tests__/helpers';
import type { Scheduler } from '../../session/scheduler';

describe('a page that slept', () => {
  it('a heartbeat whose own clock jumped 2 minutes without a timer run keeps its link', async () => {
    const mine = new ManualScheduler();
    const theirs = new ManualScheduler();
    const [a, b] = memoryPair();
    const ha = heartbeat(a, { scheduler: mine });
    heartbeat(b, { scheduler: theirs, deadAfterMs: Infinity }); // the other end keeps beating (and never gives up)
    for (let i = 0; i < 3; i++) await theirs.advance(2000); // the far side runs on (its beats arrive while this page sleeps)
    mine.t += 120_000; // this page slept: its clock moved, none of its timers ran
    await mine.advance(2000); // it wakes: one timer run
    expect(ha.open).toBe(true);
  });

  it('a link that really went silent is still closed after about 10 seconds of running time', async () => {
    const mine = new ManualScheduler();
    const [a, b] = memoryPair();
    const ha = heartbeat(a, { scheduler: mine });
    b.dropIncoming = true;
    b.dropOutgoing = true;
    mine.t += 120_000; // slept first: that does not count
    await mine.advance(6000);
    expect(ha.open).toBe(true);
    await mine.advance(5000);
    expect(ha.open).toBe(false);
  });

  /** This page's timers as a throttled background tab runs them: at most one run a minute. */
  const throttled = (clock: ManualScheduler): Scheduler => ({
    now: () => clock.now(),
    setTimeout: (fn, ms) => clock.setTimeout(fn, Math.max(ms, 60_000)),
    clearTimeout: h => clock.clearTimeout(h),
  });

  it('a page throttled to one timer run a minute closes a dead link by its second run', async () => {
    const clock = new ManualScheduler();
    const [a, b] = memoryPair();
    const ha = heartbeat(a, { scheduler: throttled(clock) });
    b.dropIncoming = true;
    b.dropOutgoing = true;
    await clock.advance(60_000); // first run after a gap: spared, sends a beat
    expect(ha.open).toBe(true);
    await clock.advance(60_000); // second run, nothing heard since
    expect(ha.open).toBe(false);
  });

  it('a page throttled to one timer run a minute keeps a live link open for ever', { timeout: 30_000 }, async () => {
    const clock = new ManualScheduler();
    const [a, b] = memoryPair();
    const ha = heartbeat(a, { scheduler: throttled(clock) });
    heartbeat(b, { scheduler: clock, deadAfterMs: Infinity }); // the far side beats every 2 s
    await clock.advance(5 * 60_000);
    expect(ha.open).toBe(true);
  });

  it('the host sleeps 2 minutes while the players keep running: nobody is removed, no seat opens, no Ready resets', async () => {
    const hostClock = new ManualScheduler();
    const playerClock = new ManualScheduler();
    const host = new HostSession({ code: 'SLEPT', hostName: 'Ann', hostToken: 'tok-ann-0123456789', rules: fakeRules, scheduler: hostClock });
    const me = new ClientSession(host.connectLocal(), { name: 'Ann', token: 'tok-ann-0123456789', rules: fakeRules });
    await settle();
    expect((await me.configure({ playerCount: 3 })).ok).toBe(true);
    const players: ClientSession[] = [];
    for (const name of ['Bea', 'Cy']) {
      const [hostEnd, clientEnd] = memoryPair();
      host.accept(heartbeat(hostEnd, { scheduler: hostClock }));
      // (The players never give up on the host here: only the host's side is under test.)
      players.push(new ClientSession(heartbeat(clientEnd, { scheduler: playerClock, deadAfterMs: Infinity }), { name, token: `tok-${name.toLowerCase()}-0123456789`, rules: fakeRules }));
      await settle();
    }
    for (const p of players) expect((await p.setReady(true)).ok).toBe(true);
    for (let i = 0; i < 3; i++) await playerClock.advance(2000); // the players run on; the host's clock stands still
    hostClock.t += 120_000;
    await hostClock.advance(2000);
    await playerClock.advance(2000);
    expect(host.room.seats.map(s => [s.kind, s.connected, s.ready])).toEqual([
      ['human', true, false], ['human', true, true], ['human', true, true],
    ]);
    expect(players.map(p => p.status)).toEqual(['joined', 'joined']);
    host.dispose();
  });
});
