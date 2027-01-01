// Listening without ears: plays sounds and a whole battle through the real chain into memory, measures them and
// draws them. Development only (demo.ts); the measuring script is explore/sound/check.mjs.

import { memoryStore } from '../session/store';
import { battle } from '../sim/scenarios';
import { Bank } from './bank';
import { RATE as RATE_OF, filter, loudness, peak } from './dsp';
import { AudioEngine } from './index';
import { OPEN } from './place';
import { LEVELS } from './settings';
import type { Levels } from './settings';
import { SOUND, SOUNDS, SOUND_IDS, isUi } from './sounds';
import type { SoundId } from './sounds';

const RATE = 48000;
/** The chain runs this long before the sound, as it does in the game. */
const LEAD = 0.4;
let shared: Bank | null = null;
export async function bankOfAll(): Promise<Bank> {
  if (!shared) { shared = new Bank(); shared.start(); }
  await shared.ready;
  return shared;
}

const FULL: Levels = { ...LEVELS, all: 1 };
async function stage(seconds: number, levels: Levels = FULL): Promise<{ ctx: OfflineAudioContext; audio: AudioEngine }> {
  const bank = await bankOfAll();
  const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE);
  return { ctx, audio: new AudioEngine({ context: ctx, store: memoryStore(), bank, levels }) };
}

/** One sound as heard close by at full volume, through everything up to the loudspeaker. */
export async function render(id: SoundId, levels?: Levels): Promise<AudioBuffer> {
  const r = SOUNDS[SOUND[id]]!;
  const { ctx, audio } = await stage(r.loop ? 3 : (await bankOfAll()).pick(SOUND[id])!.duration * 1.02 + 0.1 + LEAD, levels);
  void ctx.suspend(LEAD).then(() => {
    if (r.loop) audio.player!.level(SOUND[id], 1, OPEN, 0, 1);
    else if (isUi(SOUND[id])) audio.player!.playUi(SOUND[id]);
    else audio.player!.play(SOUND[id], 1, OPEN, 0, 0, 1, 99);
    return ctx.resume();
  });
  const b = await ctx.startRendering();
  const cut = new AudioBuffer({ length: b.length - Math.round(LEAD * RATE), numberOfChannels: 2, sampleRate: RATE });
  for (const c of [0, 1]) cut.copyToChannel(b.getChannelData(c).slice(Math.round(LEAD * RATE)), c);
  return cut;
}

export interface Measure { id: string; peak: number; loud: number; seconds: number; meant: number; centre: number; bands: number[]; phone: number }
/** Edges of the bands in which weapons are compared, in Hz. */
const BANDS = [0, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const a = re[i]!; re[i] = re[j]!; re[j] = a; const b = im[i]!; im[i] = im[j]!; im[j] = b; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len);
      const p = i + k, q = p + len / 2;
      const a = re[q]! * c - im[q]! * s, b = re[q]! * s + im[q]! * c;
      re[q] = re[p]! - a; im[q] = im[p]! - b; re[p] = re[p]! + a; im[p] = im[p]! + b;
    }
  }
}

/** Power by frequency for every stretch of `size` samples. */
function spectra(x: Float32Array, size = 1024, hop = 256): Float64Array[] {
  const out: Float64Array[] = [];
  for (let at = 0; at + size <= x.length; at += hop) {
    const re = new Float64Array(size), im = new Float64Array(size), p = new Float64Array(size / 2);
    for (let i = 0; i < size; i++) re[i] = x[at + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
    fft(re, im);
    for (let i = 0; i < size / 2; i++) p[i] = (re[i]! * re[i]! + im[i]! * im[i]!) / (size * size);
    out.push(p);
  }
  return out;
}

const mono = (b: AudioBuffer): Float32Array => { const l = b.getChannelData(0), r = b.getChannelData(1); return l.map((v, i) => (v + r[i]!) * Math.SQRT1_2); };

export async function measure(id: SoundId, levels?: Levels): Promise<Measure> {
  const b = await render(id, levels);
  const x = mono(b);
  const top = Math.max(peak(b.getChannelData(0)), peak(b.getChannelData(1)));
  let end = x.length - 1;
  while (end > 0 && Math.abs(x[end]!) < 0.0005) end--;
  const bands = new Array<number>(BANDS.length - 1).fill(0);
  let sum = 0, mean = 0;
  for (const p of spectra(x)) for (let i = 1; i < p.length; i++) {
    const hz = (i * RATE) / 1024;
    const k = BANDS.findIndex((f, j) => hz >= f && hz < (BANDS[j + 1] ?? 0));
    if (k >= 0) bands[k] = bands[k]! + p[i]!;
    sum += p[i]!;
    mean += p[i]! * Math.log2(hz);
  }
  const bank = await bankOfAll();
  const small = filter(filter(x.slice(), 'high', 350 * (RATE_OF / RATE)), 'high', 350 * (RATE_OF / RATE));
  return { id, phone: loudness(small, RATE), peak: top, loud: loudness(x, RATE), seconds: end / RATE, meant: bank.pick(SOUND[id])!.duration, centre: 2 ** (mean / sum), bands: bands.map((v) => v / sum) };
}

/** A picture of sounds side by side: time to the right, pitch upwards (50 Hz to 16 kHz), brighter is louder. */
export async function pictures(ids: readonly SoundId[], seconds = 1.6, columns = 4): Promise<string> {
  const w = 300, h = 220;
  const c = document.createElement('canvas');
  c.width = columns * w;
  c.height = Math.ceil(ids.length / columns) * h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#05060f';
  g.fillRect(0, 0, c.width, c.height);
  for (const [n, id] of ids.entries()) {
    const x0 = (n % columns) * w + 34, y0 = Math.floor(n / columns) * h + 22, pw = w - 44, ph = h - 40;
    const s = spectra(mono(await render(id)).slice(0, Math.round(seconds * RATE)), 1024, 128);
    for (let px = 0; px < pw; px++) {
      const p = s[Math.floor((px / pw) * s.length)]!;
      for (let py = 0; py < ph; py++) {
        const hz = 50 * 320 ** (1 - py / ph);
        const db = 10 * Math.log10(p[Math.max(1, Math.round((hz * 1024) / RATE))]! + 1e-14);
        const v = Math.min(1, Math.max(0, (db + 95) / 70));
        g.fillStyle = `hsl(${250 - 215 * v} 90% ${v * 72}%)`;
        g.fillRect(x0 + px, y0 + py, 1, 1);
      }
    }
    g.fillStyle = '#ffe0a0';
    g.font = '13px system-ui';
    g.fillText(`${id} (${seconds} s)`, x0, y0 - 7);
    g.font = '10px system-ui';
    for (const hz of [100, 1000, 10000]) g.fillText(hz >= 1000 ? `${hz / 1000}k` : `${hz}`, x0 - 26, y0 + ph * (1 - Math.log(hz / 50) / Math.log(320)) + 3);
  }
  return c.toDataURL('image/png');
}

export interface BattleMeasure { peak: number; parts: number[]; played: Record<string, number>; mostVoices: number }
/** A whole battle through the chain, tick by tick. `piledUp`: all eight rigs in one place, the worst case. */
export async function renderBattle(ticks: number, piledUp = false, voices = 22, levels: Levels = FULL): Promise<BattleMeasure & { buffer: AudioBuffer }> {
  const { ctx } = await stage(ticks / 60);
  const audio = new AudioEngine({ context: ctx, store: memoryStore(), bank: await bankOfAll(), voices, levels });
  const b = battle();
  const played: Record<string, number> = {};
  let most = 0;
  const p = audio.player!;
  const play = p.play.bind(p);
  p.play = (s, ...rest): void => { played[SOUND_IDS[s]!] = (played[SOUND_IDS[s]!] ?? 0) + 1; play(s, ...rest); most = Math.max(most, p.voices.active(ctx.currentTime)); };
  const w = b.world;
  const camera = { x: 0, y: 0, k: 0.8, w: 1400 };
  const ruin = { kind: 'storm' as const, left: 400, right: 1e6, floor: 1e6 };
  for (let i = 0; i < ticks; i++) {
    void ctx.suspend(i / 60).then(() => {
      b.tick();
      const r = Math.floor(i / 240) % w.nr;
      camera.x = w.jx[w.rigCore[r]!]!;
      camera.y = w.jy[w.rigCore[r]!]!;
      // Seen from so far that all eight are in the picture, or a camera that goes from rig to rig.
      camera.k = piledUp ? 1400 / 9000 : 0.8;
      audio.onEvents(w, camera, ruin);
      return ctx.resume();
    });
  }
  const buffer = await ctx.startRendering();
  const x = mono(buffer);
  const parts: number[] = [];
  for (let at = 0; at < x.length; at += RATE) parts.push(Math.round(loudness(x.subarray(at, at + RATE), RATE) * 10) / 10);
  return { buffer, peak: Math.max(peak(buffer.getChannelData(0)), peak(buffer.getChannelData(1))), parts, played, mostVoices: most };
}

/** Eight rigs coming down in the same tick, a howitzer hit on each, and a Core lost: does it clip? */
export async function worst(): Promise<{ peak: number; loud: number }> {
  const { ctx, audio } = await stage(6);
  const p = audio.player!;
  const all: SoundId[] = ['collapse', 'boomBig', 'howitzer', 'snapSteel', 'snapTimber', 'groundFall', 'landHeavy', 'coreHit'];
  for (const id of all) for (let i = 0; i < 3; i++) p.play(SOUND[id], 1.4, OPEN, (i - 1) * 0.5, 0, 1, 50);
  p.play(SOUND.coreLost, 1, OPEN, 0, 0.1, 1, 99);
  const b = await ctx.startRendering();
  return { peak: Math.max(peak(b.getChannelData(0)), peak(b.getChannelData(1))), loud: loudness(mono(b), RATE) };
}

/** Milliseconds per tick that sound costs on this page, with live audio nodes: average, 99th percentile and worst. */
export async function cost(ticks = 1200): Promise<{ mean: number; p99: number; worst: number; warmWorst: number }> {
  const { audio } = await stage(1);
  const b = battle();
  const w = b.world;
  const camera = { x: 0, y: 0, k: 0.8, w: 1400 };
  const t: number[] = [];
  for (let i = 0; i < ticks; i++) {
    b.tick();
    const r = Math.floor(i / 240) % w.nr;
    camera.x = w.jx[w.rigCore[r]!]!;
    camera.y = w.jy[w.rigCore[r]!]!;
    const a = performance.now();
    audio.onEvents(w, camera);
    t.push(performance.now() - a);
  }
  const s = [...t].sort((x, y) => x - y);
  const cut = (v: number): number => Math.round(v * 1000) / 1000;
  return { mean: cut(t.reduce((x, y) => x + y, 0) / ticks), p99: cut(s[Math.floor(ticks * 0.99)]!), worst: cut(s[ticks - 1]!), warmWorst: cut(Math.max(...t.slice(120))) };
}

