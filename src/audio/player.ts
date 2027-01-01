// The audio nodes: a fixed set of voices, the endless sounds, and the chain that keeps the sum from clipping.
//
//   voice: source -> low-pass (distance) -> gain -> side -> its group -> rest --+-> compressor -> trim -> soft limit -> volume
//   the big sound (Core lost) ----------------------------------- its group -----+
//   interface sounds -------------------------------------------- their group ---------------^ (past the compressor)
//
// The volume of a group comes before the compressor: turned down, its sounds no longer press down the others either.
// `rest` dips for a moment under the big sound. The soft limit is a curve that never reaches 1, whatever comes in.

import type { Bank } from './bank';
import { OPEN } from './place';
import { gainOf } from './settings';
import type { Levels } from './settings';
import { KIND_OF, SOUND, SOUNDS } from './sounds';
import type { Kind } from './sounds';
import { Voices } from './voices';

const STEAL = 0.012;
/** The compressor's automatic make-up is about this much; taken out again, so that quiet sounds stay as they are. */
const TRIM = 0.7;
/** An endless sound that has been silent this long is switched off. */
const LINGER = 1.2;

type World = Exclude<Kind, 'ui'>;
const WORLD: readonly World[] = ['battle', 'engines', 'wind'];
/** How long a volume takes to get there, so that nothing clicks. */
const EASE = 0.03;
/** What an interface sound keeps: as much as a battle sound in the middle loses by being split to both sides. */
const UI_GAIN = Math.SQRT1_2;

interface Voice { kind: World; source: AudioBufferSourceNode | null; low: BiquadFilterNode; gain: GainNode; side: StereoPannerNode }
interface Endless { source: AudioBufferSourceNode; low: BiquadFilterNode; gain: GainNode; side: StereoPannerNode; at: number; cut: number; pan: number; rate: number; silentSince: number }

/** Straight up to about a half, then ever flatter towards 0.97. */
export function limitCurve(points = 2049): Float32Array<ArrayBuffer> {
  const c = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1;
    // The curve covers inputs up to 4: see `squeeze` below.
    const v = Math.abs(x) * 4;
    const y = v < 0.5 ? v : 0.5 + 0.47 * Math.tanh((v - 0.5) / 0.47);
    c[i] = x < 0 ? -y : y;
  }
  return c;
}

export class Player {
  readonly voices: Voices;
  private readonly nodes: Voice[] = [];
  private readonly loops: (Endless | null)[] = SOUNDS.map(() => null);
  private readonly rest: GainNode;
  private readonly big: GainNode;
  private readonly ui: GainNode;
  private readonly volume: GainNode;
  private readonly groups: Readonly<Record<World, GainNode>>;
  /** Loudness of each kind, as it was set last. */
  private readonly gains: Record<Kind, number> = { battle: 1, engines: 1, ui: 1, wind: 1 };

  constructor(readonly ctx: BaseAudioContext, private readonly bank: Bank, voices: number) {
    this.voices = new Voices(voices);
    this.volume = ctx.createGain();
    this.volume.connect(ctx.destination);
    const limit = ctx.createWaveShaper();
    limit.curve = limitCurve();
    limit.connect(this.volume);
    const squeeze = ctx.createGain();
    squeeze.gain.value = 0.25;
    squeeze.connect(limit);
    const trim = ctx.createGain();
    trim.gain.value = TRIM;
    trim.connect(squeeze);
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -8;
    press.knee.value = 6;
    press.ratio.value = 3;
    press.attack.value = 0.003;
    press.release.value = 0.16;
    press.connect(trim);
    // A compressor that has never heard anything begins by holding everything down for a tenth of a second, and
    // browsers switch it off while nothing comes in. A whisper far below hearing keeps it awake.
    const whisper = ctx.createConstantSource();
    whisper.offset.value = 1e-5;
    whisper.connect(press);
    whisper.start();
    this.rest = ctx.createGain();
    this.rest.connect(press);
    const group = (): GainNode => { const g = ctx.createGain(); g.connect(this.rest); return g; };
    this.groups = { battle: group(), engines: group(), wind: group() };
    this.big = ctx.createGain();
    this.big.connect(press);
    this.ui = ctx.createGain();
    this.ui.gain.value = UI_GAIN;
    this.ui.connect(squeeze);
    for (let i = 0; i < voices; i++) this.nodes.push({ kind: 'battle', source: null, ...this.strand(this.groups.battle) });
  }

  private strand(to: AudioNode): { low: BiquadFilterNode; gain: GainNode; side: StereoPannerNode } {
    const low = this.ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.Q.value = -3;
    low.frequency.value = OPEN;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const side = this.ctx.createStereoPanner();
    low.connect(gain);
    gain.connect(side);
    side.connect(to);
    return { low, gain, side };
  }

  /** `atOnce`: for the beginning, when nothing sounds yet. */
  setLevels(levels: Levels, atOnce = false): void {
    const set = (p: AudioParam, gain: number): void => { if (atOnce) p.value = gain; else p.setTargetAtTime(gain, this.ctx.currentTime, EASE); };
    for (const k of WORLD) set(this.groups[k].gain, this.gains[k] = gainOf(levels[k]));
    // (The big sound is one of the battle, but has to stay out of the group: that is what steps back for it.)
    set(this.big.gain, this.gains.battle);
    this.gains.ui = gainOf(levels.ui);
    set(this.ui.gain, this.gains.ui * UI_GAIN);
    set(this.volume.gain, gainOf(levels.all));
  }

  /** `as`: the group it shall follow, if not its own. */
  play(sound: number, gain: number, cutoff: number, pan: number, delay: number, rate: number, score: number, as?: World): void {
    const own = KIND_OF[sound]!, kind = as ?? (own === 'ui' ? 'battle' : own);
    // (One that nobody hears must not take the voice of one that is heard.)
    if (this.gains[kind] === 0) return;
    const buffer = this.bank.pick(sound);
    if (!buffer) return;
    const now = this.ctx.currentTime;
    const i = this.voices.take(sound, now, now + delay + buffer.duration / rate + 0.05, score);
    if (i < 0) return;
    if (sound === SOUND.coreLost) { this.voices.end[i] = now; this.playBig(buffer, gain, cutoff, pan, delay, rate); return; }
    let v = this.nodes[i]!;
    let t = now;
    if (this.voices.stolen && v.source) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(0, now, STEAL / 4);
      t += STEAL;
      v.source.stop(t);
      if (v.kind !== kind) {
        // What is fading does so in its own group: the new sound gets a strand of its own.
        const old = v;
        old.source!.onended = (): void => old.side.disconnect();
        v = this.nodes[i] = { kind, source: null, ...this.strand(this.groups[kind]) };
      }
    } else {
      v.source?.disconnect();
      if (v.kind !== kind) { v.side.disconnect(); v.side.connect(this.groups[kind]); v.kind = kind; }
    }
    v.gain.gain.setValueAtTime(gain, t);
    v.low.frequency.setValueAtTime(Math.min(cutoff, OPEN), t);
    v.side.pan.setValueAtTime(pan, t);
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rate;
    s.connect(v.low);
    s.start(t + delay);
    v.source = s;
  }

  /** The one big sound has a way of its own, and everything else steps back for it. */
  private playBig(buffer: AudioBuffer, gain: number, cutoff: number, pan: number, delay: number, rate: number): void {
    const t = this.ctx.currentTime + delay;
    const v = this.strand(this.big);
    v.gain.gain.value = gain;
    v.low.frequency.value = Math.min(cutoff, OPEN);
    v.side.pan.value = pan * 0.6;
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rate;
    s.connect(v.low);
    s.onended = (): void => v.side.disconnect();
    s.start(t);
    this.bigEnd = t + buffer.duration / rate;
    const g = this.rest.gain;
    g.cancelScheduledValues(t);
    // (As far as the big sound itself is turned down, nothing has to make room for it.)
    g.setTargetAtTime(1 - 0.55 * this.gains.battle, t + 0.1, 0.02);
    g.setTargetAtTime(1, t + 1.1, 0.5);
  }

  /** An interface sound: at once, in the middle, past the voices and the compressor. */
  playUi(sound: number, gain = 1): void {
    if (this.gains.ui === 0) return;
    const buffer = this.bank.pick(sound);
    if (!buffer) return;
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = 0.98 + 0.04 * Math.random();
    if (gain !== 1) { const g = this.ctx.createGain(); g.gain.value = gain; s.connect(g); g.connect(this.ui); } else s.connect(this.ui);
    s.start();
    this.uiEnd = Math.max(this.uiEnd, this.ctx.currentTime + buffer.duration + 0.05);
  }
  private uiEnd = 0;
  private bigEnd = 0;

  level(sound: number, gain: number, cutoff: number, pan: number, rate: number, ease = 0.09): void {
    const now = this.ctx.currentTime;
    // (Its group is turned off: then it need not run. In a battle this is asked every tick, so it comes back by itself.)
    if (this.gains[KIND_OF[sound]!] === 0) gain = 0;
    let l = this.loops[sound]!;
    if (!l) {
      if (gain <= 0) return;
      const buffer = this.bank.pick(sound);
      if (!buffer) return;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      l = { source, ...this.strand(this.groups[KIND_OF[sound] as World]), at: 0, cut: 0, pan: 0, rate: 0, silentSince: Infinity };
      l.low.frequency.value = cutoff;
      l.side.pan.value = pan;
      source.playbackRate.value = rate;
      source.connect(l.low);
      source.start(now, Math.random() * buffer.duration);
      this.loops[sound] = l;
    }
    // Only what has really changed is told to the audio thread.
    if (Math.abs(gain - l.at) > 0.015 || (gain === 0 && l.at !== 0)) { l.at = gain; l.gain.gain.setTargetAtTime(gain, now, ease); }
    if (gain <= 0) { if (l.silentSince === Infinity) l.silentSince = now; return; }
    l.silentSince = Infinity;
    if (Math.abs(cutoff - l.cut) > l.cut * 0.04) { l.cut = cutoff; l.low.frequency.setTargetAtTime(Math.min(cutoff, OPEN), now, 0.1); }
    if (Math.abs(pan - l.pan) > 0.03) { l.pan = pan; l.side.pan.setTargetAtTime(pan, now, 0.1); }
    if (Math.abs(rate - l.rate) > 0.012) { l.rate = rate; l.source.playbackRate.setTargetAtTime(rate, now, 0.12); }
  }

  /** Switches off endless sounds that have faded. Returns true while anything can be heard. */
  sweep(): boolean {
    const now = this.ctx.currentTime;
    let on = Math.max(this.voices.lastEnd(), this.uiEnd, this.bigEnd) > now;
    for (let i = 0; i < this.loops.length; i++) {
      const l = this.loops[i];
      if (!l) continue;
      if (now - l.silentSince > LINGER) { l.source.stop(); l.side.disconnect(); this.loops[i] = null; } else on = true;
    }
    return on;
  }

  /** Cuts everything off at once. */
  silence(): void {
    for (const v of this.nodes) { v.source?.disconnect(); v.source = null; v.gain.gain.cancelScheduledValues(0); }
    this.voices.clear();
    this.loops.forEach((l, i) => { if (l) { l.source.stop(); l.side.disconnect(); this.loops[i] = null; } });
    this.uiEnd = 0;
    this.bigEnd = 0;
  }
}
