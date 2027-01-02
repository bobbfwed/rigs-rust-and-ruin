import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import type { Answer } from '../slots';
import { Outbox, placeRequest, plainJson, putSomewhere } from '../slots';
import { clock } from './clock';

const base = { project: 'p', key: 'k' };
describe('a numbered place of a day', () => {
  it('is one request that can only make something new', () => {
    const r = placeRequest(base, 'visits', '2027-01-05-0007', { v: 1, data: '{}' });
    expect(r.url).toBe('https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents:commit?key=k');
    expect(JSON.parse(r.body)).toEqual({ writes: [{ update: { name: 'projects/p/databases/(default)/documents/visits/2027-01-05-0007', fields: { v: { integerValue: '1' }, data: { stringValue: '{}' } } }, currentDocument: { exists: false } }] });
  });
  it('another one is tried if it is taken, but not for ever', async () => {
    const asked: string[] = [], numbers = [0, 0.5, 0.99999];
    let status = [403, 409, 200];
    const post = async (_: string, body: string): Promise<number> => { asked.push(/visits\/([\d-]+)/.exec(body)![1]!); return status.shift() ?? 403; };
    expect(await putSomewhere(base, 'visits', '2027-01-05', {}, post, () => numbers.shift()!)).toBe('ok');
    expect(asked).toEqual(['2027-01-05-0000', '2027-01-05-1500', '2027-01-05-2999']);
    status = []; expect(await putSomewhere(base, 'visits', '2027-01-05', {}, post)).toBe('refused'); expect(asked).toHaveLength(6);
    status = [429]; expect(await putSomewhere(base, 'visits', '2027-01-05', {}, post)).toBe('refused'); expect(asked).toHaveLength(7);
    status = [503]; await expect(putSomewhere(base, 'visits', '2027-01-05', {}, post)).rejects.toThrow('503');
  });
  it('text of any language takes one byte for each character, and reads back the same', () => {
    const t = plainJson({ a: 'Grüße 日本 \u{1f600}\n' });
    expect([/^[ -~]*$/.test(t), JSON.parse(t)]).toEqual([true, { a: 'Grüße 日本 \u{1f600}\n' }]);
  });
});

describe('what waits to go out', () => {
  const make = (o: { most?: number; small?: boolean } = {}): { box: Outbox<string>; sent: string[]; answer: { is: Answer | 'offline' }; c: ReturnType<typeof clock>; store: ReturnType<typeof memoryStore>; on: { is: boolean } } => {
    const c = clock(), store = memoryStore(), sent: string[] = [], answer = { is: 'ok' as Answer | 'offline' }, on = { is: true };
    if (o.small) { const set = store.set; store.set = (k, v): boolean => set(k, v) && v.length < 60; }
    const box = new Outbox<string>({ store, sched: c.sched, key: 'rrr.t', most: o.most ?? 3, keepMs: 86_400_000, ok: (x): x is string => typeof x === 'string', less: t => t.slice(0, 3), on: () => on.is, send: async (t) => { if (answer.is === 'offline') throw new Error('offline'); if (answer.is === 'ok') sent.push(t); return answer.is; } });
    return { box, sent, answer, c, store, on };
  };
  it('goes at once, or later in the same order', async () => {
    const t = make();
    expect(await t.box.put('a')).toBe(true);
    t.answer.is = 'offline'; expect([await t.box.put('b'), await t.box.put('c'), t.box.waiting]).toEqual([false, false, 2]);
    t.answer.is = 'ok'; await t.c.pass(11 * 60_000);
    expect([t.sent, t.box.waiting, t.store.get('rrr.t')]).toEqual([['a', 'b', 'c'], 0, null]);
  });
  it('the network is back: now, but not after a refusal', async () => {
    const t = make();
    t.answer.is = 'offline'; await t.box.put('a'); t.answer.is = 'ok'; t.box.plan(true); await t.c.pass(5000); expect(t.sent).toEqual(['a']);
    t.answer.is = 'refused'; await t.box.put('b'); t.answer.is = 'ok'; t.box.plan(true); await t.c.pass(3_600_000); expect(t.sent).toEqual(['a']);
    await t.c.pass(6 * 3_600_000); expect(t.sent).toEqual(['a', 'b']);
  });
  it('keeps only a few, and not for ever', async () => {
    const t = make({ most: 2 });
    t.answer.is = 'refused'; for (const x of ['a', 'b', 'c']) await t.box.put(x);
    expect(JSON.parse(t.store.get('rrr.t')!).map((w: { item: string }) => w.item)).toEqual(['b', 'c']);
    await t.c.pass(2 * 86_400_000); expect(t.box.waiting).toBe(0);
  });
  it('a store without room gets the short form; switched off, nothing comes back', async () => {
    const t = make({ small: true }); t.answer.is = 'offline'; await t.box.put('x'.repeat(90));
    expect(t.store.get('rrr.t')).toContain('"xxx"');
    const u = make(); u.answer.is = 'offline'; const going = u.box.put('a'); u.on.is = false; await going; expect(u.store.get('rrr.t')).toBeNull();
  });
});
