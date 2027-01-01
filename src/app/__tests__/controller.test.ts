// The app controller over the in-memory hub: who this device is, hosting and joining, solo play, the
// words of every failure and banner, notices, chat, and what happens when the room is lost.

import { describe, expect, it } from 'vitest';
import type { Conn, HostHandle, JoinErrorKind, Transport } from '../../net/conn';
import { JoinError } from '../../net/conn';
import { HOST_DEVICE_TEXT, REPLACED_TEXT } from '../../online/onlineRoom';
import { planOf } from '../../session/__tests__/helpers';
import { memoryStore } from '../../session/store';
import { NAME_KEY, NOT_CONNECTED_TEXT, SENDING_TEXT, TOKEN_KEY, cleanCodeInput, inviteUrl, joinErrorMessage, pageAddress } from '../controller';
import type { AppDeps } from '../controller';
import { fakeRules } from '../../session/fakeRules';
import { lobbyInfo } from '../lobby';
import { tick } from '../../online/__tests__/helpers';
import type { AppWorld } from './helpers';
import { codeOf, device, match, run, until, world } from './helpers';

const round = (d: { ctrl: { room: { match: { round: number } | null } | null } }): number => d.ctrl.room?.match?.round ?? 0;

describe('identity and links', () => {
  it('keeps the name and a 32-hex device token under this game\'s own keys', () => {
    const w = world();
    const a = device(w);
    expect(NAME_KEY.startsWith('rrr.') && TOKEN_KEY.startsWith('rrr.')).toBe(true);
    expect(a.ctrl.token).toMatch(/^[0-9a-f]{32}$/);
    expect(a.identity.get(TOKEN_KEY)).toBe(a.ctrl.token);
    a.ctrl.setName('  Dora ');
    expect(a.identity.get(NAME_KEY)).toBe('Dora');
    const again = device(w, { identity: a.identity });
    expect(again.ctrl.token).toBe(a.ctrl.token);
    expect(again.ctrl.state.name).toBe('Dora');
    a.ctrl.setName('x'.repeat(40));
    expect(a.ctrl.state.name).toHaveLength(20);
  });

  it('nothing waits for a name: without one a player has one of their device, always the same, and it is not kept as theirs', async () => {
    const w = world(), a = device(w), b = device(w);
    await run(w, a.ctrl.host());
    await run(w, b.ctrl.join(codeOf(a)));
    const names = a.ctrl.room!.seats.slice(0, 2).map(s => s.name);
    expect(names).toEqual([a.ctrl.spareName, b.ctrl.spareName]);
    for (const n of names) expect(n).toMatch(/^Player \d{3}$/);
    expect(device(w, { identity: a.identity }).ctrl.spareName).toBe(names[0]);
    expect([a.identity.get(NAME_KEY), a.ctrl.state.name]).toEqual([null, '']);
    const c = device(w);
    await run(w, c.ctrl.solo());
    expect(c.ctrl.screen).toBe('lobby');
  });

  it('the name can be changed in the lobby: the others see it soon after the last key, or at once', async () => {
    const w = world(), a = device(w, { name: 'Ann' }), b = device(w);
    await run(w, a.ctrl.host());
    await run(w, b.ctrl.join(codeOf(a)));
    const seen = (): string => a.ctrl.room!.seats[1]!.name;
    for (const t of ['B', 'Be', 'Bea']) b.ctrl.setName(t);
    expect(seen()).toBe(b.ctrl.spareName);
    await until(w, () => seen() === 'Bea');
    expect(b.identity.get(NAME_KEY)).toBe('Bea');
    b.ctrl.setName('Bo');
    await run(w, b.ctrl.setReady(true)); // (Pressed with the keyboard still open.)
    expect(a.ctrl.room!.seats[1]).toMatchObject({ name: 'Bo', ready: true });
    b.ctrl.setName('');
    b.ctrl.sendName();
    await until(w, () => seen() === b.ctrl.spareName);
  });

  it('?join= fills in the code and focuses Join; it does not join by itself', () => {
    const w = world();
    const named = memoryStore();
    named.set(NAME_KEY, 'Ann');
    const withName = device(w, { search: '?join=kqmtv', identity: named }).ctrl;
    expect(withName.state).toMatchObject({ joinCode: 'KQMTV', focus: 'join' });
    expect(withName.screen).toBe('menu');
    expect(device(w, { search: '?join=KQMTV&t=local' }).ctrl.state).toMatchObject({ focus: 'join', transportKind: 'local' });
  });

  it('cleans typed and pasted codes, and builds links from the page address only', () => {
    expect(cleanCodeInput('kq-mt')).toBe('KQMT');
    expect(cleanCodeInput('io1kqmtvzz')).toBe('KQMTV');
    expect(cleanCodeInput('https://x.test/?join=abcde')).toBe('ABCDE');
    expect(pageAddress('https://example.test/rigs/?t=local&debug#x')).toBe('https://example.test/rigs/');
    expect(inviteUrl('https://example.test/rigs/?debug', 'KQMTV', false)).toBe('https://example.test/rigs/?join=KQMTV');
    expect(inviteUrl('https://example.test/rigs/', 'KQMTV', true)).toBe('https://example.test/rigs/?join=KQMTV&t=local');
  });
});

describe('hosting and joining', () => {
  it('the host goes to the lobby; others join by code and by invite link', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' }), c = device(w, { name: 'Cy' });
    await run(w, a.ctrl.host());
    expect(a.ctrl.screen).toBe('lobby');
    b.ctrl.setJoinCode(codeOf(a).toLowerCase());
    await run(w, b.ctrl.join());
    expect(b.ctrl.mySeat).toBe(1);
    await run(w, a.ctrl.copyInvite());
    expect(a.copied).toEqual([`https://example.test/rigs/?join=${codeOf(a)}`]);
    expect(a.ctrl.state.notice).toMatch(/Invite link copied/);
    await run(w, c.ctrl.join(a.copied[0]));
    expect(c.ctrl.mySeat).toBe(2);
  });

  it('shows the invite link in a text box when copying is not possible', async () => {
    const w = world();
    const a = device(w, { name: 'Ann', clipboard: false });
    await run(w, a.ctrl.host());
    await run(w, a.ctrl.copyInvite());
    expect(a.ctrl.state.linkBox?.text).toContain('?join=');
  });

  it('words every join failure plainly', async () => {
    const w = world();
    for (const kind of ['no-room', 'broker-unreachable', 'no-route', 'timeout'] as JoinErrorKind[]) {
      const failing: Transport = {
        host: (): Promise<HostHandle> => Promise.reject(new JoinError(kind, 'x')),
        join: (): Promise<Conn> => Promise.reject(new JoinError(kind, 'x')),
      };
      const d = device(w, { name: 'Ann', transport: () => failing });
      await d.ctrl.join('ABCDE');
      expect(d.ctrl.screen).toBe('menu');
      expect(d.ctrl.state.error).toBe(joinErrorMessage(kind, 'ABCDE'));
    }
    const d = device(w, { name: 'Dee' });
    await run(w, d.ctrl.join('ZZZZZ'));
    expect(d.ctrl.state.error).toMatch(/no room with the code ZZZZZ/);
    await d.ctrl.join('AB1');
    expect(d.ctrl.state.error).toMatch(/five letters/);
    const a = device(w, { name: 'Ann' });
    await run(w, a.ctrl.host());
    await run(w, a.ctrl.configure({ playerCount: 2 }));
    await run(w, device(w, { name: 'Bea' }).ctrl.join(codeOf(a)));
    await run(w, d.ctrl.join(codeOf(a)));
    expect(d.ctrl.state.error).toBe('The room is full.');
    expect(d.ctrl.screen).toBe('menu');
  });

  it('a page of another version is told both versions with Refresh; the host hears who it was', async () => {
    const w = world();
    const ann = device(w, { name: 'Ann', app: '0.2.2+aaaaaaa' }), bea = device(w, { name: 'Bea', app: '0.2.3+bbbbbbb' });
    await run(w, ann.ctrl.host());
    await run(w, bea.ctrl.join(codeOf(ann)));
    expect(bea.ctrl.state.online).toBeNull();
    expect(bea.ctrl.state.error).toMatch(/0\.2\.02.*0\.2\.03.*refresh the page/);
    expect(bea.ctrl.state.errorReload).toBe(true);
    expect(ann.ctrl.state.notice).toMatch(/^Bea could not join: their game is version 0\.2\.03 and yours is 0\.2\.02/);
    bea.ctrl.dismissError();
    expect(bea.ctrl.state.errorReload).toBe(false);
  });

  it('without a connection: hosting and joining say so at once, solo play works', async () => {
    const w = world();
    const d = device(w, { name: 'Ann', offline: true });
    await d.ctrl.host();
    expect(d.ctrl.state.error).toMatch(/Hosting a game needs an internet connection.*Single Player works without one/);
    await d.ctrl.join('KQMTV');
    expect(d.ctrl.state.error).toMatch(/Joining a game needs an internet connection/);
    expect(d.asked).toEqual([]);
    await run(w, d.ctrl.solo());
    expect(d.asked).toEqual(['solo']);
    expect(d.ctrl.screen).toBe('lobby');
  });
});

describe('solo', () => {
  it('fills the seats with bots, has no time limit, plays rounds, and leaving ends the room', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' });
    await run(w, a.ctrl.solo());
    expect(a.ctrl.state.solo).toBe(true);
    expect(a.ctrl.room!.settings.planMs).toBe(0);
    expect(a.ctrl.room!.seats.map(s => s.kind)).toEqual(['human', 'bot', 'bot', 'bot']);
    await run(w, a.ctrl.configure({ playerCount: 8 }));
    expect(a.ctrl.room!.seats.filter(s => s.kind === 'bot')).toHaveLength(7);
    await run(w, a.ctrl.configure({ playerCount: 3 }));
    expect(lobbyInfo(a.ctrl.room!, 0).canStart).toBe(true); // no Ready needed with bots only
    expect(a.ctrl.wantsScreenOn).toBe(false);
    expect(await run(w, a.ctrl.start())).toBe(true);
    await until(w, () => a.ctrl.screen === 'game');
    expect(a.ctrl.wantsScreenOn).toBe(true);
    expect(a.ctrl.msLeft(a.ctrl.room!.deadline)).toBeNull();
    for (const r of [1, 2]) {
      await until(w, () => round(a) === r && a.ctrl.room!.phase === 'planning');
      a.ctrl.setDraft(planOf(r));
      expect(await run(w, a.ctrl.setReady(true))).toBe(true);
    }
    await until(w, () => round(a) === 3 || a.ctrl.room!.phase === 'finished');
    expect(a.ctrl.chatAvailable).toBe(false);
    expect(a.ctrl.sendChat('anyone?')).toBe('offline');
    const code = codeOf(a);
    a.ctrl.leave();
    expect(a.ctrl.screen).toBe('menu');
    await until(w, () => !w.hub.isTaken(code));
  });

  /** A solo match with a time limit, in its first planning. */
  async function timed(): Promise<{ w: ReturnType<typeof world>; a: ReturnType<typeof device> }> {
    const w = world();
    const a = device(w, { name: 'Ann' });
    await run(w, a.ctrl.solo());
    await run(w, a.ctrl.configure({ planMs: 90_000 }));
    await run(w, a.ctrl.start());
    await until(w, () => a.ctrl.screen === 'game');
    return { w, a };
  }

  it('pauses when the page is hidden while planning time runs, and goes on with the full time on Resume', async () => {
    const { w, a } = await timed();
    const full = a.ctrl.msLeft(a.ctrl.room!.deadline)!;
    /** Let the virtual time run on. */
    const pass = (ms: number): Promise<void> => { const at = w.clock.now(); return until(w, () => w.clock.now() - at >= ms); };
    await pass(20_000);
    a.ctrl.pageVisibility(true);
    await until(w, () => a.ctrl.paused);
    expect(a.ctrl.wantsScreenOn).toBe(false);
    w.clock.t += 10 * 60_000; // (no timer runs: the match stands still)
    a.ctrl.pageVisibility(false);
    expect(a.ctrl).toMatchObject({ paused: true });
    expect(a.ctrl.room).toMatchObject({ phase: 'planning', deadline: null });
    expect(round(a)).toBe(1);
    a.ctrl.resume();
    await until(w, () => !a.ctrl.paused);
    expect(a.ctrl.msLeft(a.ctrl.room!.deadline)).toBeGreaterThanOrEqual(full - 1000);
  });

  it('pauses for a page put to sleep too, and when planning begins while the page is hidden', async () => {
    const first = await timed();
    first.a.ctrl.pageLeaving(true);
    await until(first.w, () => first.a.ctrl.paused);
    const { w, a } = await timed();
    await run(w, a.ctrl.setReady(true, planOf(1)));
    await until(w, () => a.ctrl.room!.phase === 'battle');
    a.ctrl.pageVisibility(true);
    await until(w, () => a.ctrl.paused); // the battle too
    expect(a.ctrl.wantsScreenOn).toBe(false);
    a.ctrl.pageVisibility(false);
    a.ctrl.resume();
    await until(w, () => !a.ctrl.paused);
    expect(a.ctrl.room!.phase).toBe('battle');
    await until(w, () => round(a) === 2);
  });

  it('pauses when a battle begins while the page is hidden', async () => {
    const { w, a } = await timed();
    void a.ctrl.setReady(true, planOf(1));
    a.ctrl.pageVisibility(true);
    a.ctrl.resume(); // (the planning pause)
    await run(w, a.ctrl.setReady(true, planOf(1)));
    await until(w, () => a.ctrl.room!.phase === 'battle' && a.ctrl.paused);
    expect(a.ctrl.state.online!.runner.ticks).toBeLessThan(3);
  });

  it('does not pause a planning without a time limit, nor a match with other people', async () => {
    const w = world();
    const s = device(w, { name: 'Ann' });
    await run(w, s.ctrl.solo());
    await run(w, s.ctrl.start());
    await until(w, () => s.ctrl.screen === 'game');
    s.ctrl.pageVisibility(true);
    expect(s.ctrl.paused).toBe(false);
    const w2 = world();
    const a = device(w2, { name: 'Ann' }), b = device(w2, { name: 'Bea' });
    await run(w2, a.ctrl.host());
    await run(w2, a.ctrl.configure({ playerCount: 2, planMs: 90_000 }));
    await run(w2, b.ctrl.join(codeOf(a)));
    for (const d of [a, b]) await run(w2, d.ctrl.setReady(true));
    await run(w2, a.ctrl.start());
    await until(w2, () => b.ctrl.screen === 'game');
    a.ctrl.pageVisibility(true);
    expect(a.ctrl.room!.paused).toBeUndefined();
    expect(a.ctrl.room!.deadline).not.toBeNull();
  });
});

describe('in a room', () => {
  it('teams, live acts and messages to the team go through', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    a.ctrl.live({ t: 'steer', x: 5 }); // no room: nothing happens
    await match(w, a, b);
    expect(a.ctrl.teams || a.ctrl.teamChat).toBe(false);
    a.ctrl.live({ t: 'steer', x: 5 }); // planning
    for (const d of [a, b]) await run(w, d.ctrl.setReady(true, planOf(1)));
    await until(w, () => b.ctrl.room!.phase === 'battle');
    b.ctrl.live({ t: 'eject', angle: 90 });
    await until(w, () => a.ctrl.state.online!.hostSession!.room.battle!.live.length === 1);
    expect(a.ctrl.state.online!.hostSession!.room.battle!.live[0]).toMatchObject({ seat: 1, act: { t: 'eject', angle: 90 } });
    await until(w, () => round(a) === 2 && round(b) === 2);
    expect(a.ctrl.divergenceCount).toBe(0);
    a.ctrl.leave(); b.ctrl.leave();
    const c = device(w, { name: 'Cy' }), d = device(w, { name: 'Dee' });
    await run(w, c.ctrl.host());
    await run(w, c.ctrl.configure({ teams: true, live: true }));
    await run(w, d.ctrl.join(codeOf(c)));
    expect(c.ctrl.teams && d.ctrl.teamChat).toBe(true);
    expect(await run(w, d.ctrl.setTeam(1, 0))).toBe(true);
    expect(d.ctrl.sendChat('left', true)).toBe('sent');
    await until(w, () => c.ctrl.room!.chat.length === 1);
    expect(c.ctrl.room!.chat[0]).toMatchObject({ team: 0 });
    expect(await run(w, d.ctrl.setTeam(0, 1))).toBe(false);
    expect(d.ctrl.state.error).toBe('Only the host can move other players.');
  });

  it('Play again brings both back to the lobby; only the host may', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    await match(w, a, b);
    b.ctrl.sendChat('Good luck');
    const over = (): boolean => a.ctrl.room!.phase === 'finished' && b.ctrl.room!.phase === 'finished';
    for (let r = 1; r < 60; r++) {
      await until(w, () => over() || [a, b].every(d => round(d) === r && d.ctrl.room!.phase === 'planning'));
      if (over()) break;
      for (const d of [a, b]) await run(w, d.ctrl.setReady(true, planOf(r)));
    }
    expect(await run(w, b.ctrl.playAgain())).toBe(false);
    expect(await run(w, a.ctrl.playAgain())).toBe(true);
    await until(w, () => b.ctrl.screen === 'lobby');
    expect(a.ctrl.screen).toBe('lobby');
    expect(b.ctrl.room!.seats.map(s => [s.name, s.ready])).toEqual([['Ann', false], ['Bea', false]]);
    expect(b.ctrl.room!.chat).toHaveLength(1);
    expect(b.ctrl.mySeat).toBe(1);
  });

  it('a refused command shows its message', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    await run(w, a.ctrl.host());
    await run(w, b.ctrl.join(codeOf(a)));
    expect(await run(w, b.ctrl.start())).toBe(false);
    expect(b.ctrl.state.error).toBe('Only the host can do that.');
    expect(await run(w, a.ctrl.start())).toBe(false);
    expect(a.ctrl.state.error).toBe('Every seat needs a player or a bot.');
  });

  it('skipping the battle ends it here at once; the next planning comes when everyone is done', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    await match(w, a, b);
    await run(w, a.ctrl.setReady(true, planOf(1)));
    await run(w, b.ctrl.setReady(true, planOf(2)));
    await until(w, () => a.ctrl.state.online!.runner.running && b.ctrl.state.online!.runner.running);
    a.ctrl.skipBattle();
    await until(w, () => !a.ctrl.state.online!.runner.running);
    expect(b.ctrl.state.online!.runner.running).toBe(true); // Bea watches on
    await until(w, () => round(a) === 2 && round(b) === 2);
    expect(a.ctrl.divergenceCount).toBe(0);
  });

  it('chat goes both ways, and knows its own messages', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    expect(a.ctrl.chatAvailable).toBe(false); // the start menu
    await run(w, a.ctrl.host());
    await run(w, b.ctrl.join(codeOf(a)));
    expect(a.ctrl.chatAvailable && b.ctrl.chatConnected).toBe(true);
    expect(b.ctrl.sendChat('Hello from Bea')).toBe('sent');
    await until(w, () => a.ctrl.room!.chat.length === 1);
    const first = a.ctrl.room!.chat[0]!;
    expect(first).toMatchObject({ seat: 1, name: 'Bea', text: 'Hello from Bea' });
    expect(b.ctrl.isOwnChat(first)).toBe(true);
    expect(a.ctrl.isOwnChat(first)).toBe(false);
    // Someone who sat in Bea's seat before, under another name, is not Bea.
    expect(b.ctrl.isOwnChat({ ...first, id: 999, name: 'Old Bea' })).toBe(false);
  });
});

describe('before the host has answered (170 ms each way)', () => {
  /** As `run` and `until`, but the messages travel by the clock: it goes on also while some are under way. */
  async function slowly<T>(w: AppWorld, what: Promise<T> | (() => boolean)): Promise<T | undefined> {
    let done = false, value: T | undefined;
    if (typeof what !== 'function') void what.then((v) => { value = v; done = true; });
    for (let n = 0; n < 3000; n++) {
      for (let k = 0; k < 4; k++) await tick();
      if (typeof what === 'function' ? what() : done) return value;
      w.clock.fireNext();
    }
    throw new Error('slowly: it never happens');
  }

  it('a guest sees their own Ready, name and message at once, and what is kept or told goes by the host', async () => {
    const w = world({ delivery: { delayMs: 170 } }), a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    await slowly(w, a.ctrl.host());
    await slowly(w, b.ctrl.join(codeOf(a)));
    const guest = b.ctrl, client = guest.state.online!.client, seat = guest.mySeat!;
    guest.setName('Bo');
    void guest.setReady(true);
    guest.sendChat('hi');
    expect(guest.room!.seats[seat]).toMatchObject({ name: 'Bo', ready: true });
    expect(client.room!.seats[seat]).toMatchObject({ name: 'Bea', ready: false });
    const early = guest.room!.chat.at(-1)!;
    expect([early.name, early.text, guest.isOwnChat(early), client.room!.chat]).toEqual(['Bo', 'hi', true, []]);
    await slowly(w, () => guest.room === client.room);
    expect(guest.room!.seats[seat]).toMatchObject({ name: 'Bo', ready: true });
    expect(guest.isOwnChat(guest.room!.chat.at(-1)!)).toBe(true);
    expect(a.ctrl.room!.seats).toEqual(guest.room!.seats);
  });

  it('a bet shows at once; one the host refuses is the one before again', async () => {
    const out: AppDeps['rules'] = { ...fakeRules, createMatch: (s) => { const m = fakeRules.createMatch(s); m.rigs[1]!.alive = false; return m; } };
    const w = world({ delivery: { delayMs: 170 } }), a = device(w, { name: 'Ann', rules: out }), b = device(w, { name: 'Bea', rules: out }), c = device(w, { name: 'Cy', rules: out });
    await slowly(w, a.ctrl.host());
    await slowly(w, a.ctrl.configure({ playerCount: 3, planMs: 0 }));
    for (const d of [b, c]) await slowly(w, d.ctrl.join(codeOf(a)));
    for (const d of [a, b, c]) await slowly(w, d.ctrl.setReady(true));
    expect(await slowly(w, a.ctrl.start())).toBe(true);
    await slowly(w, () => [b, c].every(d => d.ctrl.screen === 'game'));
    const first = b.ctrl.bet(0);
    expect(b.ctrl.myBet).toBe(0);
    expect(await slowly(w, first)).toBe(true);
    const host = a.ctrl.state.online!.hostSession as unknown as { bets: { place(): string | null } };
    const seen: (number | null)[] = [];
    b.ctrl.subscribe(() => { if (seen.at(-1) !== b.ctrl.myBet) seen.push(b.ctrl.myBet); });
    host.bets.place = (): string => 'No.';
    const second = b.ctrl.bet(2);
    expect(b.ctrl.myBet).toBe(2);
    expect(await slowly(w, second)).toBe(false);
    expect([seen, b.ctrl.state.error]).toEqual([[2, 0], 'No.']);
    // Whoever still plays cannot bet: nothing of it shows.
    void c.ctrl.bet(0);
    expect(c.ctrl.myBet).toBeNull();
  });
});

describe('connection trouble', () => {
  it('a dropped and returning player is announced; a request without an answer says "Sending", then joins again', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    await run(w, a.ctrl.host());
    await run(w, a.ctrl.configure({ playerCount: 2 }));
    await run(w, b.ctrl.join(codeOf(a)));
    w.hub.links()[0]!.mute('to-joiner');
    const seen: string[] = [];
    b.ctrl.subscribe(() => { const t = b.ctrl.banner?.text; if (t && seen.at(-1) !== t) seen.push(t); });
    expect(await run(w, b.ctrl.setReady(true))).toBe(true);
    expect(seen.slice(0, 2)).toEqual([SENDING_TEXT, NOT_CONNECTED_TEXT]);
    expect(b.ctrl.banner).toBeNull();

    await run(w, a.ctrl.setReady(true));
    expect(await run(w, a.ctrl.start())).toBe(true);
    await until(w, () => b.ctrl.screen === 'game');
    const notices: string[] = [];
    a.ctrl.subscribe(() => { const t = a.ctrl.state.notice; if (t && notices.at(-1) !== t) notices.push(t); });
    w.hub.kill(b.transports.at(-1)!);
    await until(w, () => notices.some(t => t.includes('Bea')));
    b.ctrl.leave();
    const back = device(w, { name: 'Bea', identity: b.identity });
    await run(w, back.ctrl.join(codeOf(a)));
    expect(back.ctrl.mySeat).toBe(1);
    await until(w, () => notices.filter(t => t.includes('Bea')).length >= 2);
  });

  it('the older of two tabs says so and can play here instead; the host\'s own device is told it hosts', async () => {
    const w = world();
    const ann = device(w, { name: 'Ann' });
    await run(w, ann.ctrl.host());
    const identity = memoryStore();
    const tab1 = device(w, { name: 'Bea', identity }), tab2 = device(w, { name: 'Bea', identity });
    await run(w, tab1.ctrl.join(codeOf(ann)));
    await run(w, tab2.ctrl.join(codeOf(ann)));
    await until(w, () => tab1.ctrl.banner?.kind === 'closed');
    expect(tab1.ctrl.banner).toEqual({ kind: 'closed', text: REPLACED_TEXT, actions: ['play-here', 'menu'] });
    await run(w, tab1.ctrl.playHere());
    await until(w, () => tab2.ctrl.banner?.kind === 'closed' && tab1.ctrl.banner === null);
    expect(tab1.ctrl.mySeat).toBe(1);
    const again = device(w, { name: 'Ann', identity: ann.identity });
    await run(w, again.ctrl.join(codeOf(ann)));
    expect(again.ctrl.state.error).toBe(HOST_DEVICE_TEXT);
    expect(ann.ctrl.banner).toBeNull();
  });

  it('a removed player sees why at once, and can join again to take the seat back', async () => {
    const w = world();
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    await match(w, a, b);
    const before = b.ctrl.state;
    expect(await run(w, a.ctrl.kick(1))).toBe(true);
    await until(w, () => b.ctrl.banner?.kind === 'closed');
    expect(b.ctrl.state).not.toBe(before); // views redraw on a change of the state
    expect(b.ctrl.banner).toEqual({
      kind: 'closed', actions: ['rejoin', 'menu'],
      text: `The host removed you from this match; a bot plays your seat. You can join again with the room code ${codeOf(a)}.`,
    });
    expect(await run(w, b.ctrl.setReady(true, planOf(1)))).toBe(false); // nothing more reaches the host
    await run(w, b.ctrl.rejoin());
    expect(b.ctrl.mySeat).toBe(1);
    expect(b.ctrl.screen).toBe('game');
    await until(w, () => a.ctrl.room!.seats[1]!.connected && !a.ctrl.room!.seats[1]!.autopilot);
  });

  it('when nobody can host the code: "lost", then host it from my copy', async () => {
    const w = world({ releaseDelayMs: Infinity });
    const a = device(w, { name: 'Ann' }), b = device(w, { name: 'Bea' });
    await match(w, a, b);
    const old = codeOf(a);
    w.hub.kill(a.transports[0]!);
    await until(w, () => b.ctrl.banner?.kind === 'reconnecting');
    expect(b.ctrl.banner!.text).toMatch(/you will take over as host/);
    await until(w, () => b.ctrl.banner?.kind === 'lost');
    expect(b.ctrl.banner!.actions).toEqual(['host-copy', 'menu']);
    await run(w, b.ctrl.hostFromMyCopy());
    expect(codeOf(b)).not.toBe(old);
    expect(b.ctrl.isHost).toBe(true);
    expect(b.ctrl.mySeat).toBe(1);
    expect(b.ctrl.screen).toBe('game');
    expect(round(b)).toBe(1);
    expect(b.ctrl.banner).toBeNull();
  });
});
