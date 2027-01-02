import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import { deviceFacts } from '../device';
import type { Report } from '../reports';
import { PICTURE_MOST, REPORTS_KEY, REPORT_MOST, facts, parcelFields, parcelOf, readReport, reportBox, wordsOf } from '../reports';
import { clock } from './clock';

const device = deviceFacts({ ua: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0 Mobile', model: 'Pixel 8', platformVersion: '16', touches: 5, coarse: true, installed: true, width: 844, height: 390, ratio: 2 });
const report = (more: Partial<Report> = {}): Report => ({
  kind: 'broken', text: 'The crane does not let go.', app: '0.2.5', at: '2027-01-05T12:00Z', device, ms: 17, slow: 34, errors: ['Error: a at main.js:1:2'],
  screen: 'game', game: 'mission', phase: 'battle', round: 2, players: 1, bots: 2, host: true, live: true, teams: false, mission: 's2m04', map: 's2m04', gravity: 'normal', seed: 5, rig: '[1]', link: '', said: '', ...more,
});
const PIC = 'data:image/webp;base64,AAAA';

describe('a report of a problem', () => {
  it('comes back as it was sent, with the picture only if there is one', () => {
    const p = parcelOf(report({ text: 'Grüße\n日本' }), PIC);
    expect(readReport(parcelFields(p))).toEqual({ report: report({ text: 'Grüße\n日本' }), pic: PIC, done: false });
    expect(Object.keys(parcelFields(parcelOf(report(), null)))).toEqual(['v', 'data']);
    expect(parcelOf(report(), 'data:image/svg+xml;base64,AAAA').pic).toBe('');
    expect(parcelOf(report(), PIC + 'A'.repeat(PICTURE_MOST)).pic).toBe('');
  });
  it('fits the limit in every script: the rig goes first', () => {
    const p = parcelOf(report({ text: '\u65e5'.repeat(1000), rig: 'x'.repeat(4000), errors: Array.from({ length: 5 }, () => '\u65e5'.repeat(200)), said: '\u65e5'.repeat(200) }), null);
    expect(p.data.length).toBeLessThanOrEqual(REPORT_MOST); expect(readReport({ data: p.data })!.report.text).toHaveLength(1000);
  });
  it('everything that is sent is said before', () => {
    const r = report(), shown = facts(r).map(([, v]) => v).join('|');
    for (const v of ['0.2.5', '2027-01-05 12:00', 's2m04', 'battle', '2', 'Pixel 8', 'Android 16', 'Chrome 140', '840 x 390', 'Error: a', '[1]', '59, in slow moments 29']) expect(shown).toContain(v);
    expect(facts(report({ game: '', screen: 'menu' })).map(([k]) => k)).not.toContain('Round');
  });
  it('words: no more than there is room for, and no signs that cannot be seen', () => {
    expect([wordsOf('  a\r\nb\u0007c  '), wordsOf('y'.repeat(2000)).length]).toEqual(['a\nb c', 1000]);
  });
  it('what anybody may have written is not trusted', () => {
    expect([readReport({ data: 'no' }), readReport({ data: '5' }), readReport({})]).toEqual([null, null, null]);
    expect(readReport({ data: '{"kind":"toString","text":5,"device":7,"errors":[1,"a"],"game":"x"}', pic: 'https://a', done: 'yes' })).toMatchObject({ pic: '', done: false, report: { kind: 'other', text: '', game: '', errors: ['', 'a'], device: { kind: 'computer' } } });
  });
  it('waits on the device without a network, and goes later', async () => {
    const c = clock(), store = memoryStore(), sent: unknown[] = []; let on = false;
    const box = reportBox(store, c.sched, async (p) => { if (!on) throw new Error('offline'); sent.push(p); return 'ok'; }), p = parcelOf(report(), PIC);
    expect([await box.put(p), store.get(REPORTS_KEY) !== null]).toEqual([false, true]);
    on = true; const again = reportBox(store, c.sched, async (q) => { sent.push(q); return 'ok'; }); again.plan(); await c.pass(10_000);
    expect([sent, store.get(REPORTS_KEY)]).toEqual([[p], null]);
  });
});
