// Players on different builds in one room. Every browser runs the battles itself, so only equal builds
// play together: a page of another build is told the host's version, and the host hears who must refresh.

import { describe, it, expect } from 'vitest';
import { ClientSession } from '../clientSession';
import { fakeRules } from '../fakeRules';
import type { HostSession } from '../hostSession';
import { memoryPair } from '../memoryConn';
import { PROTOCOL } from '../protocol';
import { versionMismatchText } from '../versionText';
import { join, link, newLobby, settle, tok } from './helpers';

const heardBy = (host: HostSession): Array<{ name: string; app: string | null }> => {
  const heard: Array<{ name: string; app: string | null }> = [];
  host.onVersionRefused(r => heard.push(r));
  return heard;
};

describe('versions at joining', () => {
  it('the same build joins', async () => {
    const { host } = await newLobby({ appVersion: '0.2.3+aaaaaaa' });
    const { client } = join(host, 'Bea', tok('bea'), { appVersion: '0.2.3+aaaaaaa' });
    await settle();
    expect(client.status).toBe('joined');
  });

  it('another build of the same release is refused', async () => {
    const { host } = await newLobby({ appVersion: '0.2.3+aaaaaaa' });
    const heard = heardBy(host);
    const { client } = join(host, 'Bea', tok('bea'), { appVersion: '0.2.3+bbbbbbb' });
    await settle();
    expect(client).toMatchObject({ status: 'closed', closedWhy: 'version' });
    expect(heard).toEqual([{ name: 'Bea', app: '0.2.3+bbbbbbb' }]);
    expect(versionMismatchText(client.hostApp, '0.2.3+bbbbbbb')).toContain('different copy of 0.2.03');
  });

  it('another release is refused: the page learns the host\'s version, the host who must refresh', async () => {
    const { host } = await newLobby({ appVersion: '0.2.2+aaaaaaa' });
    const heard = heardBy(host);
    const { client } = join(host, 'Bea', tok('bea'), { appVersion: '0.2.3+bbbbbbb' });
    await settle();
    expect(client).toMatchObject({ status: 'closed', closedWhy: 'version', hostApp: '0.2.2+aaaaaaa' });
    expect(heard).toEqual([{ name: 'Bea', app: '0.2.3+bbbbbbb' }]);
    expect(host.room.seats.filter(s => s.kind === 'human')).toHaveLength(1);
    expect(versionMismatchText(client.hostApp, '0.2.3+bbbbbbb')).toBe('The host is on 0.2.02 and you are on 0.2.03. Everyone refresh the page, then join again.');
  });

  it('a page that does not say its version is refused', async () => {
    const { host } = await newLobby();
    const { clientEnd } = link(host);
    const got: unknown[] = [];
    clientEnd.onmessage = (m): void => { got.push(m); };
    clientEnd.send({ t: 'hello', v: PROTOCOL, name: 'Old', token: tok('old') });
    await settle();
    expect(got).toEqual([{ t: 'closed', why: 'version', app: 'dev' }]);
  });

  it('a host whose welcome names another build is not played with either', async () => {
    const { host } = await newLobby();
    const [a, b] = memoryPair();
    const bea = new ClientSession(b, { name: 'Bea', token: tok('bea'), rules: fakeRules, appVersion: '0.2.3+bbbbbbb' });
    a.send({ t: 'welcome', v: PROTOCOL, seat: 1, room: host.room, now: 0, app: '0.2.4+ccccccc' });
    await settle();
    expect(bea).toMatchObject({ status: 'closed', closedWhy: 'version', hostApp: '0.2.4+ccccccc' });
  });
});
