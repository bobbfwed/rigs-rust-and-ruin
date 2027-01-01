// The sound of the game. Everything is computed (sounds.ts); there are no sound files.
//
//   const audio = createAudio();                       once per page. Wakes up by itself at the first touch, click or key.
//   audio.onEvents(world, camera, ruin, sight)         after every tick that is being watched, battle or rehearsal
//   audio.aim(world, rig, part)                        half a second before a gun fires: a railgun charges
//   audio.ui('order')                                  a sound of the interface
//   audio.ambience(true)                               the wind while planning; false in menus and battles
//
// Browsers allow sound only after the player has touched the page; until then every call does nothing. A hidden
// page is silent. After a few seconds of silence the audio hardware is let go, and taken back when needed.

import { Bank } from './bank';
import { BattleSound } from './battle';
import type { Edges, Sight } from './battle';
import { OPEN, hear, heard } from './place';
import type { Ear } from './place';
import { Player } from './player';
import { LEVELS, loadMuted, saveMuted, tidyLevel } from './settings';
import type { Levels } from './settings';
import { SOUND } from './sounds';
import type { SoundId } from './sounds';
import { SOUND_GROUPS } from '../settings/actions';
import type { SoundGroup } from '../settings/actions';
import { PARTS, partIndex } from '../sim/constants';
import { jointOf } from '../sim/physics';
import type { World } from '../sim/physics';
import type { JointKey, MaterialId } from '../sim/types';
import { localStorageStore } from '../session/store';
import type { KeyStore } from '../session/store';

export type { Ear, Edges, Levels, Sight };

/** Sounds of the interface: a beam placed (by material), and what else a player does or is told. */
export type UiSound = MaterialId | 'remove' | 'refused' | 'part' | 'order' | 'ready' | 'tick' | 'round' | 'out' | 'win';
const UI: Record<UiSound, SoundId> = {
  timber: 'placeTimber', steel: 'placeSteel', stone: 'placeStone', cable: 'placeCable', plate: 'placePlate', reactive: 'placeReactive',
  remove: 'remove', refused: 'refused', part: 'part', order: 'order', ready: 'ready', tick: 'tick', round: 'round', out: 'out', win: 'win',
};
export const UI_SOUNDS = Object.keys(UI) as UiSound[];

export interface GameAudio {
  /** Call from a touch, click or key press to allow sound. Done automatically for the first one on the page. */
  unlock: () => void;
  /**
   * After every tick that is being watched. `ear` is the camera (x, y, k, w); `ruin` is `Combat.ruin`, or null; `sight` is
   * what the player sees: the engine and creaking of a rig in the dark are left out, and its shots come only from their side.
   */
  onEvents: (world: World, ear: Ear, ruin?: Edges | null, sight?: Sight | null) => void;
  /** A gun will fire in 30 ticks. Only a railgun makes use of it. */
  aim: (world: World, rig: number, part: JointKey) => void;
  ui: (name: UiSound) => void;
  /** Wind and a distant creak now and then, while planning. Rests by itself as long as a battle sounds. */
  ambience: (on: boolean) => void;
  /** Volume of each kind of sound, 0 to 1; `all` is over the others. They belong to the player's settings and are not kept here. */
  setLevels: (levels: Levels) => void;
  /** The one over everything. */
  readonly level: number;
  /** A sound of that kind, for the slider that was just let go. */
  sample: (group: SoundGroup) => void;
  /** Kept on the device. */
  mute: (on: boolean) => void;
  readonly muted: boolean;
  /** Silence at once, until `resume`: for a paused game. */
  suspend: () => void;
  resume: () => void;
  dispose: () => void;
}

export interface AudioOptions {
  store?: KeyStore;
  /** For the checks: an audio context of one's own, already running. */
  context?: BaseAudioContext;
  voices?: number;
  /** Volumes to begin with. */
  levels?: Levels;
  /** Sounds that are made already. */
  bank?: Bank;
}

/** Silent for this many seconds: the audio hardware is let go. */
const IDLE = 5;
/** No tick for this many seconds: the battle is over or stands still, and its endless sounds fade. */
const STALE = 0.35;
/** After a call to wake the hardware, sounds may wait this long for it, in ms. Later they would come out of place. */
const PATIENCE = 400;
const PULSE = 250;

export class AudioEngine implements GameAudio {
  readonly bank: Bank;
  player: Player | null = null;
  private battle: BattleSound | null = null;
  private live: AudioContext | null = null;
  private readonly store: KeyStore;
  private levels: Levels = LEVELS;
  private off: boolean;
  private readonly voices: number;
  private timer: ReturnType<typeof setInterval> | undefined;
  private paused = false;
  private wokenAt = -1e9;
  private quietSince = 0;
  private tickAt = -1e9;
  private fighting = false;
  private lastEar: Ear | null = null;
  private readonly h = heard();
  // Planning: gusts with pauses between them, in which the hardware can rest.
  private planning = false;
  /** Planning, and the wind is not turned off. */
  private airy = false;
  private gust = false;
  private gustEnd = 0;
  private nextCreak = 0;

  constructor(o: AudioOptions = {}) {
    this.bank = o.bank ?? new Bank();
    this.store = o.store ?? localStorageStore();
    this.off = loadMuted(this.store);
    if (o.levels) this.levels = o.levels;
    const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.voices = o.voices ?? (phone ? 14 : 22);
    if (o.context) { this.bank.start(); this.build(o.context); return; }
    if (typeof document === 'undefined') return;
    for (const e of GESTURES) document.addEventListener(e, this.unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', this.seen);
  }

  get level(): number { return this.levels.all; }
  get muted(): boolean { return this.off; }

  private build(ctx: BaseAudioContext): void {
    this.player = new Player(ctx, this.bank, this.voices);
    this.player.setLevels(this.levels, true);
    this.battle = new BattleSound(this.player);
  }

  // An arrow, because the page holds on to it. Stays on: phones take sound away again after a call or an alarm.
  readonly unlock = (): void => {
    if (this.off || this.paused) return;
    if (!this.live) {
      if (typeof AudioContext === 'undefined' || this.player) return;
      // Mixes with the player's own music instead of stopping it, where the browser knows how.
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';
      try {
        this.live = new AudioContext({ latencyHint: 'interactive' });
        this.build(this.live);
      } catch {
        // No sound device, or the browser refuses: the game goes on silently, and does not ask at every touch.
        this.dispose();
        return;
      }
      this.bank.start();
    }
    this.wake();
  };

  private readonly seen = (): void => {
    if (document.hidden) this.sleep();
    else if (this.airy || this.fighting) this.wake();
  };

  /** Whether a sound asked for now would come out now. Wakes the hardware if it is asleep. */
  private awake(): boolean {
    if (this.off || this.paused || !this.player) return false;
    if (!this.live) return true;
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (this.live.state === 'running') return true;
    const now = performance.now();
    if (now - this.wokenAt > 3000) this.wake();
    return now - this.wokenAt < PATIENCE;
  }

  private wake(): void {
    const c = this.live;
    if (!c || this.off || this.paused || document.hidden) return;
    this.quietSince = 0;
    if (c.state !== 'running') { this.wokenAt = performance.now(); c.resume().catch(() => undefined); }
    this.timer ??= setInterval(this.pulse, PULSE);
  }

  private sleep(): void {
    this.wokenAt = -1e9;
    clearInterval(this.timer);
    this.timer = undefined;
    this.endFight();
    this.gust = false;
    this.player?.silence();
    if (this.live && this.live.state !== 'closed') this.live.suspend().catch(() => undefined);
  }

  private endFight(): void {
    if (!this.fighting) return;
    this.fighting = false;
    this.battle?.hush();
  }

  /** Four times a second while the hardware is on. */
  private readonly pulse = (): void => {
    const p = this.player;
    if (!p || !this.live) return;
    const now = this.live.currentTime;
    if (this.fighting && now - this.tickAt > STALE) this.endFight();
    this.air(p, now);
    if (p.sweep()) { this.quietSince = 0; return; }
    if (this.quietSince === 0) this.quietSince = now;
    if (now - this.quietSince < IDLE) return;
    // Between two gusts: only the clock below keeps running, to know when the next one is due.
    if (this.live.state === 'running') this.live.suspend().catch(() => undefined);
    clearInterval(this.timer);
    this.timer = undefined;
    this.restUntilGust();
  };

  private gustTimer: ReturnType<typeof setTimeout> | undefined;
  private restUntilGust(): void {
    clearTimeout(this.gustTimer);
    if (!this.airy) return;
    this.gustTimer = setTimeout(() => { if (this.airy && !this.gust && !this.fighting) { this.gustEnd = 0; this.wake(); } }, 3000 + Math.random() * 7000);
  }

  private air(p: Player, now: number): void {
    if (this.fighting) { this.gust = false; this.gustEnd = 0; return; }
    if (!this.airy) { if (this.gust) { this.gust = false; p.level(SOUND.wind, 0, 1500, 0, 1, 0.5); } return; }
    if (now >= this.gustEnd) {
      this.gust = !this.gust;
      this.gustEnd = now + (this.gust ? 11 + Math.random() * 9 : IDLE + 4 + Math.random() * 6);
      if (this.gust) p.level(SOUND.wind, 0.55 + 0.45 * Math.random(), 1500, 0.4 * (Math.random() - 0.5), 0.85 + 0.2 * Math.random(), 2.2);
      else p.level(SOUND.wind, 0, 1500, 0, 1, 1.6);
      if (this.gust && this.nextCreak < now) this.nextCreak = now + 3 + Math.random() * 7;
    }
    if (this.gust && now >= this.nextCreak) {
      this.nextCreak = now + 14 + Math.random() * 25;
      // Far off, something of last round's still stands. For now.
      const far = Math.random() < 0.3 ? SOUND.groan : Math.random() < 0.6 ? SOUND.creakSteel : SOUND.creakTimber;
      p.play(far, far === SOUND.groan ? 0.25 : 0.4, 750, 1.2 * (Math.random() - 0.5), 0, 0.8 + 0.2 * Math.random(), 0, 'wind');
    }
  }

  onEvents(world: World, ear: Ear, ruin: Edges | null = null, sight: Sight | null = null): void {
    this.lastEar = ear;
    if (!this.awake()) return;
    if (this.timer === undefined && this.live) this.wake();
    this.fighting = true;
    this.tickAt = this.player!.ctx.currentTime;
    this.battle!.take(world, ear, ruin, sight);
  }

  aim(world: World, rig: number, part: JointKey): void {
    if (!this.lastEar || !this.awake()) return;
    const j = jointOf(world, rig, part);
    if (j < 0 || world.jPart[j] !== RAILGUN) return;
    const h = hear(this.lastEar, world.jx[j]!, world.jy[j]!, this.h);
    if (h.gain > 0.02) this.player!.play(SOUND.charge, h.gain, h.cutoff, h.pan, 0, 1, 10);
  }

  ui(name: UiSound): void {
    if (!this.awake()) return;
    if (this.live) this.wake();
    this.player!.playUi(SOUND[UI[name]]);
  }

  ambience(on: boolean): void { this.planning = on; this.blow(); }
  private blow(): void {
    // (With the wind turned off the hardware can rest all the time.)
    const on = this.planning && this.levels.wind > 0 && this.levels.all > 0;
    if (on === this.airy) return;
    this.airy = on;
    this.gustEnd = 0;
    this.gust = false;
    clearTimeout(this.gustTimer);
    if (on && this.awake() && this.live) this.wake();
    else if (!on && !this.fighting) this.player?.level(SOUND.wind, 0, 1500, 0, 1, 0.5);
  }

  setLevels(levels: Levels): void {
    const next = Object.fromEntries(SOUND_GROUPS.map((g) => [g, tidyLevel(levels[g], g)])) as Record<SoundGroup, number>;
    if (SOUND_GROUPS.every((g) => next[g] === this.levels[g])) return;
    this.levels = next;
    this.player?.setLevels(next);
    this.blow();
  }

  sample(group: SoundGroup): void {
    if (!this.awake()) return;
    if (this.live) this.wake();
    const p = this.player!;
    if (group === 'battle') p.play(SOUND.cannon, 0.8, OPEN, 0, 0, 1, 99);
    else if (group === 'engines') p.play(SOUND.jet, 0.8, OPEN, 0, 0, 1, 99);
    else if (group !== 'wind') p.playUi(SOUND.part);
    else if (!this.gust && !this.fighting) {
      // A breath of it, unless it blows already.
      p.level(SOUND.wind, 1, 1500, 0, 1, 0.3);
      clearTimeout(this.breath);
      this.breath = setTimeout(() => { if (!this.gust && !this.fighting) this.player?.level(SOUND.wind, 0, 1500, 0, 1, 0.4); }, 1500);
    }
  }
  private breath: ReturnType<typeof setTimeout> | undefined;

  mute(on: boolean): void {
    this.off = on;
    saveMuted(this.store, on);
    if (on) this.sleep();
    // (Called from a button, so this is also the touch that allows sound.)
    else this.unlock();
  }

  suspend(): void { this.paused = true; this.sleep(); }
  resume(): void { this.paused = false; if (this.airy || this.fighting) this.wake(); }

  dispose(): void {
    if (typeof document !== 'undefined') {
      for (const e of GESTURES) document.removeEventListener(e, this.unlock, { capture: true });
      document.removeEventListener('visibilitychange', this.seen);
    }
    this.planning = this.airy = false;
    clearTimeout(this.gustTimer);
    clearTimeout(this.breath);
    this.sleep();
    this.bank.stop();
    this.live?.close().catch(() => undefined);
    this.live = null;
    this.player = null;
    this.battle = null;
  }
}

/** `pointerdown` does not count as a touch for sound in every browser; the ends of a touch do. */
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;
const RAILGUN = partIndex('railgun');

export function createAudio(options?: AudioOptions): GameAudio { return new AudioEngine(options); }

/** Weapons in the order of the shop, for the demo page. */
export const WEAPONS = PARTS.filter((p) => p.shell !== undefined).map((p) => p.id);
