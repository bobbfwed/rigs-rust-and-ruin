// When a host may advance the game (wakeHold.ts): the host clock that holds timers (after a sleep, or
// while isolated without a lease) and stands still meanwhile; and the guard that decides when the
// host checks its room code and how long a lease lasts.

import { describe, it, expect } from 'vitest';
import { LOBBY_HOLD_MS } from '../hostSession';
import {
  AFTER_HOLD_MIN_MS, AWAY_CHECKS_MS, HOST_GRACE_MS, RISK_CHECK_MIN_MS, HOST_LEASE_MAX_MS, HOST_LEASE_MS, HostClock, HostGuard, LINK_CLOSED_CHECK_MS, UNREACHABLE_RETRY_MS, WAKE_HOLD_MAX_MS,
} from '../wakeHold';
import type { ConfirmAnswer } from '../wakeHold';
import type { Scheduler } from '../scheduler';
import { ManualScheduler, join, newLobby, settle } from './helpers';

describe('the host clock (an isolated host)', () => {
  it('stops only on evidence (isolated and "unreachable"): the clock stands still, so a deadline keeps its time', async () => {
    const real = new ManualScheduler();
    const c = new HostClock(real);
    c.enableLease();
    const ran: number[] = [];
    c.setTimeout(() => ran.push(c.now()), 60_000); // a round-end limit of 60 s
    await real.advance(20_000);
    c.setIsolated(true);
    c.setLease(Infinity); // (no lease questions in this test)
    c.setStopped(true); // a check answered 'unreachable': the clock stops from here
    const at = c.now();
    await real.advance(3_600_000); // an hour without a connection
    expect(ran).toEqual([]);
    expect(c.now()).toBe(at); // the clock stood still
    c.setStopped(false);
    await real.advance(39_000);
    expect(ran).toEqual([]); // 40 s were left when the stop began; 39 s have run since
    await real.advance(1_000);
    expect(ran).toHaveLength(1);
  });

  it('a lease that merely ran out does not stop the clock: a due timer waits for the check, then fires', async () => {
    const real = new ManualScheduler();
    const c = new HostClock(real);
    c.enableLease();
    let need = 0;
    c.onNeedLease = (): void => { need++; };
    const ran: number[] = [];
    c.setIsolated(true); // isolated, no lease, no evidence of trouble
    const t0 = c.now();
    c.setTimeout(() => ran.push(c.now()), 10_000);
    await real.advance(10_000);
    expect(ran).toEqual([]);
    expect(need).toBe(1);
    await real.advance(3_000); // the check takes 3 s
    expect(c.now() - t0).toBe(13_000); // the clock kept running
    c.setLease(real.now() + HOST_LEASE_MS);
    expect(ran).toHaveLength(1);
  });

  it('the floor: after a stop every deadline has at least AFTER_HOLD_MIN_MS left', async () => {
    const real = new ManualScheduler();
    const c = new HostClock(real);
    c.enableLease();
    c.setIsolated(true);
    c.setLease(Infinity);
    const ran: number[] = [];
    const t0 = c.now();
    c.markDeadline(c.setTimeout(() => ran.push(c.now() - t0), 20_000));
    await real.advance(15_000); // 5 s left
    c.setStopped(true);
    await real.advance(300_000);
    c.setStopped(false);
    await real.advance(AFTER_HOLD_MIN_MS - 1);
    expect(ran).toEqual([]);
    await real.advance(1);
    expect(ran).toEqual([15_000 + AFTER_HOLD_MIN_MS]);
  });

  /** Timers as a hidden page whose browser throttles it runs them: on whole minutes only. */
  const throttled = (clock: ManualScheduler): Scheduler => ({
    now: () => clock.now(),
    setTimeout: (fn, ms) => clock.setTimeout(fn, Math.ceil((clock.now() + ms) / 60_000) * 60_000 - clock.now()),
    clearTimeout: h => clock.clearTimeout(h),
  });

  it('a hidden, throttled host with a player connected: a 90 s limit still ends (one wake hold, one floor)', async () => {
    const real = new ManualScheduler();
    const c = new HostClock(throttled(real));
    c.enableLease(); // not isolated: a player is connected
    let firedAfter: number | null = null;
    const t0 = real.now();
    c.markDeadline(c.setTimeout(() => { firedAfter = real.now() - t0; }, 90_000));
    for (let i = 0; i < 10 && firedAfter === null; i++) await real.advance(60_000);
    expect(firedAfter).not.toBeNull();
    // 90 s, the throttling (a minute at most each time), the wake hold's own throttled minute, 15 s floor.
    expect(firedAfter!).toBeLessThanOrEqual(90_000 + 60_000 + 60_000 + AFTER_HOLD_MIN_MS + 60_000);
  });

  it('an isolated host hiding and showing its page every 10 s extends its limit once, by 15 s at most', async () => {
    const real = new ManualScheduler();
    const c = new HostClock(real);
    c.enableLease();
    c.setIsolated(true);
    c.setLease(Infinity);
    const t0 = c.now();
    let firedAt: number | null = null;
    c.markDeadline(c.setTimeout(() => { firedAt = c.now() - t0; }, 20_000));
    for (let i = 0; i < 40 && firedAt === null; i++) {
      c.setStopped(true); // hidden
      await real.advance(10_000);
      c.setStopped(false); // shown
      await real.advance(10_000);
    }
    expect(firedAt).not.toBeNull();
    expect(firedAt!).toBeLessThanOrEqual(20_000 + AFTER_HOLD_MIN_MS);
  });

  it('a timer that is no deadline is never moved by the floor', async () => {
    const real = new ManualScheduler();
    const c = new HostClock(real);
    c.enableLease();
    c.setIsolated(true);
    c.setLease(Infinity);
    let ran = false;
    c.setTimeout(() => { ran = true; }, 1_000);
    c.setStopped(true);
    await real.advance(60_000);
    expect(ran).toBe(false);
    c.setStopped(false);
    await real.advance(1_000); // its 1 s (the clock stood still meanwhile), not the 15 s floor
    expect(ran).toBe(true);
  });

  it('a real sleep through one\'s own turn gets the floor once; a later stop does not raise it again', async () => {
    const real = new ManualScheduler();
    const c = new HostClock(real);
    c.enableLease();
    c.setLease(Infinity);
    const t0 = c.now();
    let firedAt: number | null = null;
    c.markDeadline(c.setTimeout(() => { firedAt = c.now() - t0; }, 30_000));
    real.t += 90_000; // the page slept
    await real.flushDue(); // it wakes: the limit fires 60 s late: the wake hold
    expect(firedAt).toBeNull();
    await real.advance(5_000); // the wake hold ends: the floor gives 15 s
    const floorAt = c.now() + AFTER_HOLD_MIN_MS - t0;
    c.setIsolated(true);
    c.setStopped(true); // a later stop of 10 s
    await real.advance(10_000);
    c.setStopped(false);
    await real.advance(AFTER_HOLD_MIN_MS);
    expect(firedAt).toBe(floorAt); // not raised a second time
  });

  it('without the rule nothing is held', async () => {
    const real = new ManualScheduler();
    const c = new HostClock(real);
    c.setIsolated(true);
    let ran = false;
    c.setTimeout(() => { ran = true; }, 10);
    await real.advance(100);
    expect(ran).toBe(true);
  });
});

function guard(answer: () => ConfirmAnswer, opts: { delay?: number } = {}): {
  real: ManualScheduler; g: HostGuard; leases: number[]; seen: string[]; asked: () => number;
} {
  const real = new ManualScheduler();
  const leases: number[] = [];
  const seen: string[] = [];
  let n = 0;
  const g = new HostGuard(real, () => {
    n++;
    const delay = opts.delay;
    return delay ? new Promise<ConfirmAnswer>(r => { real.setTimeout(() => r(answer()), delay); }) : Promise.resolve(answer());
  }, {
    lease: (u): void => { leases.push(u); }, stop: (s): void => { seen.push(s ? 'stop' : 'go'); }, taken: (): void => { seen.push('taken'); },
    refuse: (): void => { seen.push('refuse'); }, changed: (): void => undefined,
  });
  return { real, g, leases, seen, asked: () => n };
}

describe('the guard: when the host checks its room code', () => {
  it('C1: 5 s after a seated link closed; a new incoming connection in between makes it needless (and is proof)', async () => {
    const { real, g, asked } = guard(() => 'held');
    g.seatLinkClosed();
    await real.advance(LINK_CLOSED_CHECK_MS - 1);
    expect(asked()).toBe(0);
    g.incoming();
    await real.advance(10_000);
    expect(asked()).toBe(0);
    expect(g.hasLease()).toBe(true);
    g.seatLinkClosed();
    await real.advance(LINK_CLOSED_CHECK_MS);
    expect(asked()).toBe(1);
    g.dispose();
  });

  it('a grace lease when it becomes isolated after a while visible; none just after being hidden', async () => {
    const a = guard(() => 'held');
    await a.real.advance(20_000);
    a.g.update({ isolated: true, others: true, someoneAway: true });
    expect(a.g.hasLease()).toBe(true);
    await a.real.advance(HOST_GRACE_MS);
    expect(a.g.hasLease()).toBe(false);
    a.g.dispose();
    const b = guard(() => 'held');
    await b.real.advance(20_000);
    b.g.visibility(false);
    await b.real.advance(1_000);
    b.g.visibility(true);
    await settle();
    const leases = b.leases.length;
    b.g.update({ isolated: true, others: true, someoneAway: true });
    expect(b.leases.length).toBe(leases); // no grace granted
    b.g.dispose();
  });

  it('proofs in a row double the lease up to 60 s; a risk ends it and starts again at 30 s', async () => {
    const { real, g, leases } = guard(() => 'held');
    g.regained();
    g.regained();
    g.regained();
    const now = real.now();
    expect(leases.slice(-3)).toEqual([now + HOST_LEASE_MS, now + HOST_LEASE_MAX_MS, now + HOST_LEASE_MAX_MS]);
    g.risk();
    expect(leases[leases.length - 1]).toBe(-Infinity);
    await settle(); // (the risk asked; its 'held' answer is a first proof again)
    expect(leases[leases.length - 1]).toBe(real.now() + HOST_LEASE_MS);
    g.dispose();
  });

  it('isolated and idle: no check while nothing needs the lease', async () => {
    const { real, g, asked } = guard(() => 'held');
    await real.advance(20_000);
    g.update({ isolated: true, others: true, someoneAway: true });
    g.seatLinkClosed();
    await real.advance(3_600_000);
    expect(asked()).toBe(1);
    g.dispose();
  });

  it('C4: someone away while not isolated: 30 s after the last check, then 60 s, then every 120 s', async () => {
    const { real, g, asked } = guard(() => 'held');
    g.update({ isolated: false, others: true, someoneAway: true });
    await real.advance(AWAY_CHECKS_MS[0]!);
    expect(asked()).toBe(1);
    await real.advance(AWAY_CHECKS_MS[1]!);
    expect(asked()).toBe(2);
    await real.advance(AWAY_CHECKS_MS[2]!);
    expect(asked()).toBe(3);
    await real.advance(AWAY_CHECKS_MS[2]!);
    expect(asked()).toBe(4);
    g.update({ isolated: false, others: true, someoneAway: false });
    await real.advance(600_000);
    expect(asked()).toBe(4);
    g.dispose();
  });

  it("'unreachable' while isolated: refuses waiting moves, asks again after 10 s, 20 s, then every 30 s; never while hidden", async () => {
    const { real, g, asked, seen } = guard(() => 'unreachable');
    g.update({ isolated: true, others: true, someoneAway: true });
    g.needLease(true);
    await settle();
    expect(asked()).toBe(1);
    expect(seen).toEqual(['stop', 'refuse']); // evidence of trouble: the clock stops (while isolated)
    expect(g.waiting).toBe(true);
    await real.advance(UNREACHABLE_RETRY_MS[0]!);
    expect(asked()).toBe(2);
    await real.advance(UNREACHABLE_RETRY_MS[1]!);
    expect(asked()).toBe(3);
    await real.advance(UNREACHABLE_RETRY_MS[2]!);
    expect(asked()).toBe(4);
    g.visibility(false);
    await real.advance(600_000);
    expect(asked()).toBe(4);
    g.needLease(true); // hidden: refused at once, no check
    expect(asked()).toBe(4);
    g.dispose();
  });

  it('risk signals start at most one check per RISK_CHECK_MIN_MS, and none before a planned retry after "unreachable"', async () => {
    let answer: ConfirmAnswer = 'held';
    const { real, g, asked } = guard(() => answer);
    for (let i = 0; i < 50; i++) { g.risk(); await real.advance(200); } // a burst of 50 in 10 s
    expect(asked()).toBe(1);
    g.regained();
    expect(g.hasLease()).toBe(true);
    g.risk();
    expect(g.hasLease()).toBe(false); // a risk still ends the lease at once
    answer = 'unreachable';
    await real.advance(RISK_CHECK_MIN_MS);
    g.update({ isolated: true, others: true, someoneAway: true });
    g.risk(); // asks: 'unreachable', a retry is planned in 10 s
    await settle();
    const n = asked();
    for (let i = 0; i < 5; i++) { g.risk(); await real.advance(1_000); } // risks meanwhile: no extra check
    expect(asked()).toBe(n);
    await real.advance(UNREACHABLE_RETRY_MS[0]!);
    expect(asked()).toBe(n + 1);
    g.dispose();
  });

  it('while playing, a lease is renewed before it runs out (a slow 7-second answer leaves no gap)', async () => {
    const { real, g } = guard(() => 'held', { delay: 7_000 });
    await real.advance(20_000);
    g.update({ isolated: true, others: true, someoneAway: true });
    g.needLease(true);
    await real.advance(7_000);
    let gap = false;
    for (let s = 0; s < 40; s++) {
      g.activity();
      await real.advance(5_000);
      if (!g.hasLease()) gap = true;
    }
    expect(gap).toBe(false);
    g.dispose();
  });
});

describe('the guard: the first check after the page was shown again', () => {
  function shownGuard(answers: ConfirmAnswer[], opts: { offline?: () => boolean } = {}): {
    real: ManualScheduler; g: HostGuard; asked: () => number; seen: string[];
  } {
    const real = new ManualScheduler();
    let n = 0;
    const seen: string[] = [];
    const g = new HostGuard(real, () => {
      n++;
      return Promise.resolve(answers.length > 1 ? answers.shift()! : answers[0]!);
    }, {
      lease: (): void => undefined, stop: (s): void => { seen.push(s ? 'stop' : 'go'); }, taken: (): void => { seen.push('taken'); },
      refuse: (): void => { seen.push('refuse'); }, changed: (): void => undefined,
    }, opts.offline);
    return { real, g, asked: () => n, seen };
  }

  it('only after 5 s or more hidden: shown after 2 s, the first "no answer" shows the banner at once', async () => {
    const { real, g, asked } = shownGuard(['unreachable']);
    g.update({ isolated: true, others: true, someoneAway: true });
    g.visibility(false);
    await real.advance(2_000);
    g.visibility(true); // hidden 2 s: an ordinary check (isolated, no lease)
    await settle();
    expect(asked()).toBe(1);
    expect(g.waiting).toBe(true);
    g.visibility(false);
    await real.advance(90_000);
    g.visibility(true); // hidden 90 s: the check after it is the quiet one
    await settle();
    expect(asked()).toBe(2);
    expect(g.waiting).toBe(false);
    g.dispose();
  });

  it('a check started by something else just after the page was shown is the quiet one', async () => {
    const { real, g, asked } = shownGuard(['unreachable']);
    g.visibility(false);
    await real.advance(60_000);
    g.visibility(true); // nobody else seated: no check yet
    await settle();
    expect(asked()).toBe(0);
    g.update({ isolated: true, others: true, someoneAway: true });
    g.needLease(true);
    await settle();
    expect(asked()).toBe(1);
    expect(g.waiting).toBe(false);
    g.dispose();
  });

  it("its first 'unreachable' holds the game but shows no banner; the second shows it", async () => {
    const { real, g, seen } = shownGuard(['unreachable']);
    g.update({ isolated: true, others: true, someoneAway: true });
    g.visibility(false);
    await real.advance(90_000);
    seen.length = 0;
    g.visibility(true);
    await settle();
    expect(seen).toEqual(['go', 'stop', 'refuse']); // shown: the clock runs; 'unreachable': held exactly as for any other
    expect(g.last).toBe('unreachable');
    expect(g.waiting).toBe(false); // ...but no banner yet
    await real.advance(UNREACHABLE_RETRY_MS[0]!); // the retry: 'unreachable' again
    expect(g.waiting).toBe(true);
    g.dispose();
  });

  it("no banner at any moment before the next answer, here 'taken' (the room then joins the other game)", async () => {
    const { real, g, seen } = shownGuard(['unreachable', 'taken']);
    g.update({ isolated: true, others: true, someoneAway: true });
    g.visibility(false);
    await real.advance(90_000);
    g.visibility(true);
    await settle();
    let shown = false;
    while (!seen.includes('taken')) {
      if (g.waiting) shown = true;
      await real.advance(500);
    }
    expect(shown).toBe(false);
    g.dispose();
  });

  it('the banner shows at once when the browser says it is offline', async () => {
    let offline = true;
    const { real, g } = shownGuard(['unreachable'], { offline: () => offline });
    g.update({ isolated: true, others: true, someoneAway: true });
    g.visibility(false);
    await real.advance(90_000);
    g.visibility(true);
    await settle();
    expect(g.waiting).toBe(true);
    offline = false;
    g.dispose();
  });

  it("an ordinary check's first 'unreachable' still shows the banner at once", async () => {
    const { g } = shownGuard(['unreachable']);
    g.update({ isolated: true, others: true, someoneAway: true });
    g.needLease(true);
    await settle();
    expect(g.waiting).toBe(true);
    g.dispose();
  });
});

async function heldSeatAfterSleep(): Promise<Awaited<ReturnType<typeof newLobby>>> {
  const l = await newLobby({ settings: { playerCount: 3 } });
  const bea = join(l.host, 'Bea', 'tok-bea-0123456789');
  await settle();
  bea.clientEnd.close(); // the lobby holds Bea's seat for LOBBY_HOLD_MS
  await settle();
  l.sched.t += LOBBY_HOLD_MS + 60_000; // the host's page slept through the hold
  await l.sched.flushDue(); // it wakes: the hold timer comes due, a minute late
  return l;
}

describe('a host that woke up', () => {
  it('holds its overdue timers for WAKE_HOLD_MAX_MS at most; then each deadline has at least the floor', async () => {
    const l = await heldSeatAfterSleep();
    expect(l.host.wakingUp).toBe(true);
    expect(l.host.room.seats[1]).toMatchObject({ kind: 'human', connected: false }); // not yet opened
    await l.sched.advance(WAKE_HOLD_MAX_MS);
    expect(l.host.wakingUp).toBe(false);
    // The floor after a stop: the overdue hold gets AFTER_HOLD_MIN_MS, then the seat opens.
    expect(l.host.room.seats[1]!.kind).toBe('human');
    await l.sched.advance(AFTER_HOLD_MIN_MS);
    expect(l.host.room.seats[1]!.kind).toBe('open');
    l.host.dispose();
  });

  it('lets them go at once (after the floor) when the matchmaking service has accepted it again', async () => {
    const l = await heldSeatAfterSleep();
    l.host.regained();
    await settle();
    expect(l.host.wakingUp).toBe(false);
    await l.sched.advance(AFTER_HOLD_MIN_MS);
    expect(l.host.room.seats[1]!.kind).toBe('open');
    l.host.dispose();
  });

  it('drops them when the host session ends (its code was taken)', async () => {
    const l = await heldSeatAfterSleep();
    const before = l.host.room.seats[1];
    l.host.dispose();
    await l.sched.advance(WAKE_HOLD_MAX_MS * 2);
    expect(l.host.room.seats[1]).toEqual(before);
  });
});
