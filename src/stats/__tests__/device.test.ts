import { describe, expect, it } from 'vitest';
import type { Told } from '../device';
import { deviceFacts, plainError } from '../device';
import { FrameTimes } from '../frames';

const told = (ua: string, more: Partial<Told> = {}): Told => ({ ua, touches: 0, coarse: false, installed: false, width: 1463, height: 777, ratio: 1, lang: 'en-GB', ...more });
const brief = (t: Told): string => { const f = deviceFacts(t); return [f.kind, f.model, f.sys, f.web].join('|'); };

describe('what kind of device it is', () => {
  it('phones, tablets, and computers', () => {
    const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
    expect(brief(told(android, { model: 'Pixel 8', platformVersion: '16.0.0', touches: 5 }))).toBe('phone|Pixel 8|Android 16|Chrome 140');
    expect(brief(told(android))).toBe('phone||Android 10|Chrome 140');
    expect(brief(told('Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Safari/537.36'))).toBe('tablet|SM-X710|Android 14|Samsung Internet 27');
    expect(brief(told('Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0'))).toBe('phone||Android 15|Firefox 146');
    expect(brief(told('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'))).toBe('phone|iPhone|iOS 18|Safari 18');
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';
    expect([brief(told(mac, { touches: 5 })), brief(told(mac))]).toEqual(['tablet|iPad|iOS 26|Safari 26', 'computer||macOS|Safari 26']);
    const edge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0';
    expect([brief(told(edge, { platformVersion: '15.0.0' })), brief(told(edge, { platformVersion: '10.0.0' })), brief(told(edge))]).toEqual(['computer||Windows 11|Edge 142', 'computer||Windows 10|Edge 142', 'computer||Windows|Edge 142']);
    expect(brief(told('something else'))).toBe('computer|||');
  });

  it('is coarse: steps instead of sizes, no region of the language, nothing twice', () => {
    expect(deviceFacts(told('x', { ratio: 1.1000000238, memory: 8, cores: 20 }))).toMatchObject({ view: '1450x750', ratio: 1, mem: 8, cores: 16, lang: 'en' });
    expect(deviceFacts(told('Mozilla/5.0 (Linux; Android 10; K) Mobile Chrome/140.0', { model: 'Pixel 8', width: 923, height: 412, ratio: 2.625, memory: 8, cores: 9 }))).toMatchObject({ view: '920x410', ratio: 0, mem: 0, cores: 0 });
    expect(deviceFacts(told('Android Mobile', { model: 'Bob\u2019s <b>phone</b>\n' + 'x'.repeat(99) })).model).toMatch(/^Bobs bphone\/bx{20,40}$/);
  });

  it('an error says where in the program, and nothing else', () => {
    expect(plainError('TypeError: x is undefined at https://a.example/game/assets/main-Ab3.js?join=ABCDE:12:345 (me@mail.example)')).toBe('TypeError: x is undefined at main-Ab3.js:12:345 ((mail))');
    expect(plainError('Failed: https://a.example/?join=ABCDE 0123456789abcdef0123')).toBe('Failed: (address) (id)');
    expect(plainError('y'.repeat(500))).toHaveLength(120);
  });
});

describe('how evenly the pictures come', () => {
  it('the middle one, the worst of twenty, and stalls', () => {
    const f = new FrameTimes();
    for (let i = 0; i < 200; i++) f.add(16.7);
    expect(f.read()).toBeNull();
    for (let i = 0; i < 200; i++) f.add(i % 8 === 0 ? 45 : 16.7);
    f.add(900); f.add(60_000); f.add(-1); f.add(NaN);
    expect(f.read()).toEqual({ ms: 17, slow: 45, stalls: 1 });
    f.clear(); expect(f.read()).toBeNull();
  });
});
