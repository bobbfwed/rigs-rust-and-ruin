// What the page says about the account: every state and every error has its words, and each says what to do next.
import { describe, expect, it } from 'vitest';
import type { AccountState } from '../../account/sync';
import type { AccountErrorCode } from '../../account/types';
import type { Doing } from '../accountText';
import { accountWord, errorText, fileText, hereText, nameOf, otherWay, signInNote, stateText, unsyncedText, waitingText, whenText } from '../accountText';

const NOW = new Date(2026, 11, 29, 14, 32).getTime();
const state = (o: Partial<AccountState>): AccountState => ({ status: 'synced', person: null, syncedAt: NOW - 60_000, error: null, waitingRigs: 0, dirty: false, ...o });
const CODES: AccountErrorCode[] = ['BLOCKED', 'OFFLINE', 'OTHER_WAY', 'EXPIRED', 'OTHER_PERSON', 'FULL', 'DENIED', 'FAILED'];
const DOINGS: Doing[] = ['signIn', 'signOut', 'replace', 'adopt', 'delete', 'keep', 'sync'];

describe('the button', () => {
  it('has a word or two for every state', () => {
    const words = (['out', 'unknown', 'syncing', 'synced', 'waiting', 'expired', 'foreign', 'erased'] as const).map(status => accountWord(state({ status }), 'ready'));
    expect(words).toEqual(['Sign in', 'Connecting', 'Syncing', 'Synced', 'Not synced yet', 'Sign in again', 'Please decide', 'Please decide']);
    expect(accountWord(state({ dirty: true }), 'ready')).toBe('Not synced yet');
    expect(accountWord(state({ status: 'unknown' }), 'failed')).toBe('Not synced yet');
  });
});

describe('an error', () => {
  it('that the player has made on purpose says nothing', () => { for (const d of DOINGS) expect(errorText('CLOSED', d)).toBeNull(); });
  it('of every other kind is said in whole sentences, never by its code', () => {
    for (const code of CODES) for (const d of DOINGS) {
      const text = errorText(code, d, 'github')!;
      expect(text).toMatch(/^[A-Z].*\.$/);
      expect(text).not.toMatch(/[A-Z]{3,}/);
    }
  });
  it('names the other provider when the address has an account there', () => {
    expect(errorText('OTHER_WAY', 'signIn', 'github')).toBe('You already have an account with this address through Google. Continue with Google now, and from then on both open the same account.');
    expect(errorText('OTHER_WAY', 'signIn', 'google')).toContain('through GitHub');
    expect(otherWay('google')).toBe('github');
  });
});

describe('the offer above the missions', () => {
  it('is there only while the progress goes into no account', () => {
    for (const status of ['unknown', 'syncing', 'synced', 'waiting', 'foreign', 'erased'] as const) expect(signInNote(state({ status }))).toBeNull();
    expect(signInNote(null)).toBeNull();
  });
  it('says that nobody has to, and what it means not to', () => {
    for (const status of ['out', 'expired'] as const) {
      const { title, text } = signInNote(state({ status }))!;
      expect(title).toMatch(/^Sign in .*save your progress$/);
      expect(text).toMatch(/You do not have to.*not guaranteed to be saved\.$/);
    }
    expect(signInNote(state({ status: 'out' }))!.title).toContain('Google or GitHub');
  });
});

describe('how things stand', () => {
  it('with the time', () => {
    const at = whenText(NOW - 60_000, NOW);
    expect(at).toMatch(/^at .*31/);
    expect(whenText(NOW - 86_400_000, NOW)).toMatch(/^on 28 Dec 2026 at /);
    expect(stateText(state({}), NOW)).toBe(`Synced ${at}. Your cogs, rigs, and name are in your account.`);
    expect(stateText(state({ status: 'syncing', syncedAt: null }), NOW)).toBe('Syncing.');
  });
  it('after an error says why, and when it is tried again', () => {
    const text = stateText(state({ status: 'waiting', error: { code: 'OFFLINE', nextTry: NOW + 60_000 } }), NOW);
    expect(text).toMatch(/^Not synced yet\. The account does not answer, .* The next try is at .*33.*\. Last synced at .*31.*\.$/);
    expect(stateText(state({ status: 'waiting', syncedAt: null, error: { code: 'FAILED', nextTry: null } }), NOW)).not.toMatch(/next try|Last/);
  });
  it('and what has no room', () => {
    expect(stateText(state({ dirty: true }), NOW)).toContain('save it to a file');
    expect([waitingText(0), waitingText(1)!.slice(0, 18), waitingText(3)!.slice(0, 18)]).toEqual([null, 'One more design is', '3 more designs are']);
    expect(unsyncedText('OFFLINE')).toMatch(/does not answer.*it is lost\.$/);
    expect(unsyncedText(null)).toContain('no room');
  });
  it('and what is here', () => { expect(hereText(1, 2)).toBe('1 cog, 2 saved designs, your last rigs, and your player name'); });
  it('who it is', () => { expect([nameOf(null), nameOf({ uid: 'u', name: null, email: 'a@example.test', providers: [] })]).toEqual(['your account', 'a@example.test']); });
});

it('beside the file it is the old sentence without accounts, and true with one', () => {
  const alone = 'Keeps your cogs and designs, or takes them to another device.';
  expect(fileText(null)).toBe(alone);
  expect(fileText(state({ status: 'out' }))).toBe(`${alone} Signed in, you find them on every device.`);
  expect(fileText(state({}))).toMatch(/are in your account\./);
  expect(fileText(state({ dirty: true }))).toMatch(/Not everything/);
  expect(fileText(state({ status: 'erased' }))).toBe(alone);
});
