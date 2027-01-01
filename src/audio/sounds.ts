// Every sound of the game as a row: how loud, how important, and how it is made. All of it is computed from
// noise and ringing (dsp.ts), once, by `bake`. A new sound is a new row.

import {
  BAR, RATE, SHEET, WOOD, between, creak, drive, echo, filter, finish, glide, grains, hit, loudness, noise, peak, ping, pluck, rndFrom, seamless,
  shaken, silence, strike, swell, tone,
} from './dsp';
import type { Rnd } from './dsp';
import type { SoundGroup } from '../settings/actions';

export interface SoundRow {
  /** Loudness it is brought to (dsp.ts, `loudness`), as heard from nearby. */
  db: number;
  /** Who wins when there are too many: 3 the big moments, 2 shots and breaking, 1 knocks, 0 small stuff. */
  rank: 0 | 1 | 2 | 3;
  /** Ticks before the same sound may start again. */
  gap: number;
  /** How many slightly different ones are made. */
  takes: number;
  /** Runs without end; its strength follows the battle. */
  loop?: true;
  make: (rnd: Rnd, take: number) => Float32Array;
}
const row = (db: number, rank: SoundRow['rank'], gap: number, takes: number, make: SoundRow['make']): SoundRow => ({ db, rank, gap, takes, make });
const loop = (db: number, seconds: number, cross: number, fill: (x: Float32Array, rnd: Rnd) => void): SoundRow =>
  ({ db, rank: 2, gap: 0, takes: 1, loop: true, make: (rnd): Float32Array => { const x = silence(seconds + cross); fill(x, rnd); return seamless(x, cross); } });

/** The body of an explosion: a crack, a drop of pressure, rolling noise, and dirt coming down again. */
function blast(rnd: Rnd, o: { seconds: number; deep: number; body: number; bright: number; dirt: number; push: number; crack: number }): Float32Array {
  const x = silence(o.seconds);
  noise(x, rnd, { seconds: 0.05, gain: o.crack, env: hit(0.007), pass: 'high', cutoff: 1200 });
  tone(x, { seconds: o.body * 4, hz: glide(o.deep * 3.4, o.deep, o.body * 0.28), gain: 0.95, env: hit(o.body, 0.002), bend: 0.6 });
  // The middle of it is what the small speaker of a phone can play.
  noise(x, rnd, { seconds: o.seconds, gain: 1.6, env: hit(o.body * 0.55, 0.002), pass: 'band', cutoff: glide(o.bright * 0.6, 340, o.body * 0.5), q: 0.7 });
  noise(x, rnd, { seconds: o.seconds, gain: 1.4, env: (t) => hit(o.body * 0.8, 0.003)(t) + 0.16 * hit(o.body * 2.6, 0.05)(t), pass: 'low', cutoff: glide(o.bright, 170, o.body * 0.7), q: 0.8 });
  drive(x, o.push);
  // Uneven rolling, then the dirt.
  const roll = silence(o.seconds);
  noise(roll, rnd, { at: 0.03, seconds: o.seconds, gain: 1, env: (t) => Math.exp(-t / (o.body * 2)) * (0.55 + 0.45 * Math.sin(t * 31 + 3 * Math.sin(t * 13))), pass: 'low', cutoff: glide(900, 160, o.body), q: 0.9 });
  for (let i = 0; i < x.length; i++) x[i] = x[i]! + roll[i]! * 0.45;
  grains(x, rnd, { at: o.body * 0.8, seconds: o.seconds - o.body * 1.3, count: Math.round(o.dirt), low: 500, high: 3600, tau: 0.004, gain: 0.16, when: 1.3 });
  return finish(x, 0.15);
}

/** A heavy thing dropped on earth. */
function thud(x: Float32Array, rnd: Rnd, at: number, hz: number, tau: number, gain: number): void {
  tone(x, { at, seconds: tau * 6, hz: glide(hz * 2.2, hz, tau * 0.3), gain, env: hit(tau, 0.003), bend: 0.35 });
  noise(x, rnd, { at, seconds: tau * 4, gain: gain * 0.9, env: hit(tau * 0.45, 0.002), pass: 'low', cutoff: glide(1500, 240, tau * 0.5) });
}

/** Loose scrap falling over itself. */
function scrap(x: Float32Array, rnd: Rnd, at: number, seconds: number, count: number, gain: number, low = 260, high = 1500): void {
  for (let i = 0; i < count; i++) {
    const p = rnd();
    const t = at + p * seconds;
    const g = gain * between(rnd, 0.25, 1) * (1 - 0.6 * p);
    if (rnd() < 0.6) strike(x, rnd, t, low * (high / low) ** rnd(), rnd() < 0.5 ? BAR : SHEET, between(rnd, 0.03, 0.14), g * 0.5, 0.05);
    else strike(x, rnd, t, between(rnd, 180, 520), WOOD, between(rnd, 0.012, 0.03), g, 0.06);
  }
}

const STEEL_BODY = [168, 397, 742, 1310, 2240];

const ROWS = {
  // ---------------------------------------------------------------------------------- weapons, one shot each
  scatter: row(-15, 2, 2, 2, (rnd) => {
    const x = silence(0.62);
    for (let i = 0; i < 7; i++) noise(x, rnd, { at: i * between(rnd, 0.002, 0.0045), seconds: 0.12, gain: 0.8, env: hit(0.016), pass: 'band', cutoff: between(rnd, 1300, 3200), q: 0.8 });
    noise(x, rnd, { seconds: 0.3, gain: 0.7, env: hit(0.045), pass: 'high', cutoff: 1700 });
    tone(x, { seconds: 0.2, hz: glide(420, 170, 0.02), gain: 0.7, env: hit(0.035), bend: 0.4 });
    drive(x, 1.7);
    // The slide, back and forth.
    for (const [t, hz] of [[0.3, 1150], [0.42, 860]] as const) { strike(x, rnd, t, hz, SHEET, 0.013, 0.2); noise(x, rnd, { at: t - 0.025, seconds: 0.04, gain: 0.12, env: swell(0.04), pass: 'band', cutoff: 2600, q: 2 }); }
    return finish(x);
  }),
  cannon: row(-14, 2, 2, 2, (rnd) => {
    const x = silence(1.05);
    noise(x, rnd, { seconds: 0.04, gain: 1, env: hit(0.006), pass: 'high', cutoff: 900 });
    tone(x, { seconds: 0.6, hz: glide(470, 112, 0.03), gain: 1, env: hit(0.09, 0.002), bend: 0.7 });
    noise(x, rnd, { seconds: 0.8, gain: 2.2, env: hit(0.075, 0.002), pass: 'band', cutoff: glide(1900, 480, 0.07), q: 0.6 });
    drive(x, 1.9);
    strike(x, rnd, 0.004, 331, BAR.slice(0, 3), 0.17, 0.3);
    return finish(echo(x, 0.19, 0.2, 700), 0.1);
  }),
  mortar: row(-15, 2, 2, 2, (rnd) => {
    // A tube with a bottom: the air in it sings, and hardly anything of the bang gets out.
    const x = silence(0.85);
    tone(x, { seconds: 0.7, hz: glide(232, 98, 0.075), gain: 1.1, env: hit(0.13, 0.012), bend: 0.25 });
    noise(x, rnd, { seconds: 0.5, gain: 3.2, env: hit(0.085, 0.014), pass: 'band', cutoff: glide(430, 205, 0.09), q: 3.2 });
    noise(x, rnd, { seconds: 0.5, gain: 3.4, env: hit(0.09, 0.014), pass: 'band', cutoff: glide(1150, 590, 0.09), q: 5 });
    ping(x, 0, 1240, 0.012, 0.2);
    return finish(drive(x, 1.25), 0.1);
  }),
  drill: row(-15, 2, 2, 2, (rnd) => {
    const x = silence(0.95);
    const chop = (t: number): number => 0.45 + 0.55 * Math.max(0, Math.sin(Math.PI * 2 * (24 * t + 22 * t * t)));
    tone(x, { seconds: 0.95, hz: (t) => 105 + 190 * t, gain: 0.7, env: (t) => chop(t) * swell(1.0, 0.6)(t + 0.05), bend: 1 });
    tone(x, { seconds: 0.95, hz: (t) => 317 + 590 * t, gain: 0.6, env: (t) => chop(t) * swell(1.0, 0.8)(t + 0.05), bend: 0.8 });
    noise(x, rnd, { seconds: 0.95, gain: 1.6, env: (t) => chop(t) * hit(0.4, 0.01)(t), pass: 'band', cutoff: (t) => 1500 + 1500 * t, q: 2.5 });
    thud(x, rnd, 0, 95, 0.07, 1.2);
    return finish(drive(x, 1.3), 0.1);
  }),
  cluster: row(-15, 2, 2, 2, (rnd) => {
    const x = silence(0.8);
    thud(x, rnd, 0, 140, 0.05, 1.1);
    // The bomblets rattle in their can as it leaves.
    let t = 0.03;
    for (let i = 0; i < 11; i++) { strike(x, rnd, t, between(rnd, 620, 1500), SHEET, 0.017, 0.75 * (1 - i * 0.055)); t += 0.03 + i * 0.0045; }
    noise(x, rnd, { at: 0.01, seconds: 0.7, gain: 0.55, env: hit(0.16, 0.02), pass: 'band', cutoff: glide(4600, 2300, 0.2), q: 1.4 });
    return finish(drive(x, 1.4), 0.08);
  }),
  emp: row(-15.5, 2, 2, 2, (rnd) => {
    const x = silence(0.8);
    shaken(x, { seconds: 0.75, hz: glide(2700, 260, 0.13), ratio: 1.41, depth: glide(6, 0.6, 0.15), gain: 0.8, env: hit(0.19, 0.004) });
    shaken(x, { seconds: 0.75, hz: glide(1350, 131, 0.13), ratio: 2.13, depth: 2.2, gain: 0.5, env: hit(0.21, 0.01) });
    grains(x, rnd, { at: 0.06, seconds: 0.6, count: 40, low: 2600, high: 8500, tau: 0.0016, gain: 0.7, when: 1.2 });
    return finish(x, 0.1);
  }),
  rail: row(-14, 3, 2, 2, (rnd) => {
    const x = silence(1.5);
    // The crack: everything at once, gone at once.
    noise(x, rnd, { seconds: 0.03, gain: 2.2, env: hit(0.0035, 0.0003) });
    noise(x, rnd, { seconds: 0.25, gain: 1.4, env: hit(0.022), pass: 'high', cutoff: 2600 });
    tone(x, { seconds: 0.3, hz: glide(900, 58, 0.012), gain: 1, env: hit(0.05), bend: 0.7 });
    drive(x, 2.2);
    // The rails give back what is left of the charge, and the air closes behind the shot.
    shaken(x, { at: 0.004, seconds: 1.1, hz: glide(6400, 920, 0.11), ratio: 1.007, depth: 0.8, gain: 0.34, env: hit(0.22) });
    strike(x, rnd, 0.01, 1470, BAR.slice(0, 3), 0.42, 0.13);
    noise(x, rnd, { at: 0.05, seconds: 1.2, gain: 0.5, env: hit(0.3, 0.04), pass: 'band', cutoff: glide(5200, 900, 0.3), q: 0.9 });
    return finish(echo(x, 0.23, 0.22, 2600), 0.2);
  }),
  charge: row(-20, 2, 10, 1, (rnd) => {
    const x = silence(0.52);
    const up = (t: number): number => (t / 0.5) ** 2;
    shaken(x, { seconds: 0.5, hz: (t) => 170 + 2300 * up(t), ratio: 0.5, depth: 1.6, gain: 0.55, env: (t) => (0.12 + 0.9 * up(t)) * (0.75 + 0.25 * Math.sin(t * (120 + 900 * t))) });
    tone(x, { seconds: 0.5, hz: 100, gain: 0.25, env: up, bend: 1 });
    grains(x, rnd, { at: 0.1, seconds: 0.4, count: 26, low: 3000, high: 8000, tau: 0.001, gain: 0.5, when: 0.5 });
    return finish(x, 0.015);
  }),
  howitzer: row(-12.5, 3, 4, 2, (rnd) => {
    const x = silence(2.6);
    noise(x, rnd, { seconds: 0.06, gain: 1.2, env: hit(0.009), pass: 'high', cutoff: 500 });
    tone(x, { seconds: 1.6, hz: glide(210, 42, 0.05), gain: 1.4, env: hit(0.3, 0.003), bend: 0.8 });
    tone(x, { at: 0.045, seconds: 1.2, hz: glide(150, 61, 0.06), gain: 0.9, env: hit(0.2, 0.004), bend: 0.6 });
    noise(x, rnd, { seconds: 1.4, gain: 1.7, env: hit(0.14, 0.004), pass: 'band', cutoff: glide(1100, 300, 0.12), q: 0.7 });
    noise(x, rnd, { seconds: 2, gain: 2.1, env: (t) => hit(0.17, 0.003)(t) + 0.2 * hit(0.6, 0.1)(t), pass: 'low', cutoff: glide(2100, 150, 0.2) });
    drive(x, 2.3);
    strike(x, rnd, 0.01, 142, BAR.slice(0, 4), 0.4, 0.12);
    return finish(echo(echo(x, 0.31, 0.34, 520), 0.74, 0.25, 300), 0.4);
  }),
  surge: row(-13, 3, 20, 1, (rnd) => {
    const x = silence(1.5);
    for (const [hz, g] of [[110, 1], [165.5, 0.7], [221.5, 0.6], [332, 0.45], [441, 0.35]] as const) tone(x, { seconds: 1.4, hz: (t) => hz * (1 + 0.5 * Math.exp(-t / 0.03) - 0.12 * t), gain: g * 0.6, env: (t) => hit(0.42, 0.006)(t) * (0.8 + 0.2 * Math.sin(t * 190)), bend: 0.9 });
    noise(x, rnd, { seconds: 1.3, gain: 1.1, env: hit(0.28, 0.004), pass: 'band', cutoff: glide(5200, 1300, 0.3), q: 0.8 });
    thud(x, rnd, 0, 60, 0.16, 1.2);
    return finish(drive(x, 1.4), 0.2);
  }),
  split: row(-20, 2, 3, 2, (rnd) => {
    const x = silence(0.4);
    noise(x, rnd, { seconds: 0.1, gain: 1, env: hit(0.012), pass: 'band', cutoff: 1500, q: 0.8 });
    for (let i = 0; i < 6; i++) ping(x, 0.03 + i * 0.022 + rnd() * 0.012, between(rnd, 1500, 3300), 0.012, 0.6);
    noise(x, rnd, { at: 0.03, seconds: 0.35, gain: 0.35, env: hit(0.09, 0.03), pass: 'high', cutoff: 3000 });
    return finish(x);
  }),
  flak: row(-17, 2, 4, 2, (rnd) => {
    const x = silence(0.5);
    for (let i = 0; i < 3; i++) { noise(x, rnd, { at: i * 0.058, seconds: 0.08, gain: 1, env: hit(0.011), pass: 'band', cutoff: 1900, q: 0.9 }); tone(x, { at: i * 0.058, seconds: 0.1, hz: glide(480, 190, 0.012), gain: 0.8, env: hit(0.02), bend: 0.5 }); }
    strike(x, rnd, 0.2, 900, SHEET, 0.03, 0.16);
    return finish(drive(x, 1.4));
  }),
  airburst: row(-16, 2, 4, 2, (rnd) => {
    const x = silence(0.6);
    noise(x, rnd, { seconds: 0.5, gain: 1.4, env: hit(0.05), pass: 'band', cutoff: glide(1700, 420, 0.06), q: 0.7 });
    tone(x, { seconds: 0.25, hz: glide(320, 120, 0.02), gain: 0.7, env: hit(0.045), bend: 0.4 });
    grains(x, rnd, { at: 0.05, seconds: 0.4, count: 16, low: 1800, high: 5200, tau: 0.005, gain: 0.2 });
    return finish(drive(x, 1.3), 0.1);
  }),

  // ---------------------------------------------------------------------------------- explosions and the ground
  boomSmall: row(-15.5, 2, 2, 3, (rnd) => blast(rnd, { seconds: 1.0, deep: 78, body: 0.12, bright: 2600, dirt: 30, push: 1.7, crack: 0.8 })),
  boomMid: row(-13.5, 2, 2, 2, (rnd) => blast(rnd, { seconds: 1.7, deep: 55, body: 0.22, bright: 2200, dirt: 60, push: 2, crack: 0.8 })),
  boomBig: row(-12, 3, 3, 2, (rnd) => echo(blast(rnd, { seconds: 3.0, deep: 38, body: 0.42, bright: 1900, dirt: 120, push: 2.6, crack: 1 }), 0.36, 0.3, 420)),
  pulse: row(-14.5, 3, 5, 1, (rnd) => {
    // Everything electric gives up.
    const x = silence(1.5);
    tone(x, { seconds: 1.4, hz: glide(74, 44, 0.3), gain: 0.9, env: hit(0.36, 0.02), bend: 1 });
    shaken(x, { seconds: 1.2, hz: glide(720, 95, 0.2), ratio: 3.01, depth: glide(7, 1, 0.25), gain: 0.6, env: hit(0.28, 0.008) });
    grains(x, rnd, { at: 0.04, seconds: 1.3, count: 90, low: 2200, high: 9000, tau: 0.0014, gain: 0.8, when: 1.8 });
    return finish(x, 0.2);
  }),
  dirt: row(-22, 1, 3, 3, (rnd) => {
    const x = silence(1.0);
    thud(x, rnd, 0, 82, 0.06, 0.9);
    grains(x, rnd, { at: 0.12, seconds: 0.8, count: 70, low: 380, high: 2900, tau: 0.004, gain: 0.5, when: 1.2 });
    noise(x, rnd, { at: 0.05, seconds: 0.9, gain: 0.35, env: swell(0.9), pass: 'band', cutoff: 1300, q: 0.7 });
    return finish(x, 0.1);
  }),
  spat: row(-25, 0, 4, 3, (rnd) => {
    const x = silence(0.2);
    noise(x, rnd, { seconds: 0.15, gain: 1, env: hit(0.018), pass: 'band', cutoff: glide(1500, 500, 0.02), q: 0.9 });
    grains(x, rnd, { at: 0.01, seconds: 0.15, count: 8, low: 900, high: 3500, tau: 0.003, gain: 0.5 });
    return finish(x);
  }),
  groundFall: row(-14, 2, 30, 2, (rnd) => {
    const x = silence(2.4);
    for (let i = 0; i < 4; i++) noise(x, rnd, { at: i * 0.045 + rnd() * 0.05, seconds: 0.1, gain: 1.2, env: hit(0.012), pass: 'band', cutoff: between(rnd, 500, 1500), q: 1.3 });
    noise(x, rnd, { at: 0.1, seconds: 2.2, gain: 1.7, env: (t) => swell(2.2, 0.8)(t) * (0.6 + 0.4 * Math.sin(t * 23 + 2 * Math.sin(t * 9))), pass: 'low', cutoff: 260, q: 0.9 });
    for (let i = 0; i < 7; i++) thud(x, rnd, 0.35 + rnd() * 1.4, between(rnd, 55, 105), 0.07, between(rnd, 0.4, 1));
    grains(x, rnd, { at: 0.2, seconds: 2, count: 150, low: 300, high: 2400, tau: 0.005, gain: 0.5 });
    return finish(drive(x, 1.5), 0.3);
  }),
  crumble: row(-14, 3, 45, 1, (rnd) => {
    const x = silence(3.4);
    // The rock lets go with a few long cracks before it moves.
    let t = 0;
    for (let i = 0; i < 9; i++) { noise(x, rnd, { at: t, seconds: 0.12, gain: between(rnd, 0.5, 1.4), env: hit(0.014), pass: 'band', cutoff: between(rnd, 420, 2100), q: 1.6 }); t += between(rnd, 0.02, 0.13); }
    tone(x, { at: 0.2, seconds: 3, hz: (s) => 46 - 5 * s + 3 * Math.sin(s * 17), gain: 0.8, env: swell(3), bend: 1 });
    noise(x, rnd, { at: 0.2, seconds: 3.1, gain: 2.2, env: (s) => swell(3.1, 0.7)(s) * (0.55 + 0.45 * Math.sin(s * 19 + 3 * Math.sin(s * 7))), pass: 'low', cutoff: glide(900, 300, 1), q: 0.9 });
    for (let i = 0; i < 12; i++) thud(x, rnd, 0.6 + rnd() * 2, between(rnd, 42, 90), 0.1, between(rnd, 0.4, 1.1));
    grains(x, rnd, { at: 0.3, seconds: 2.9, count: 240, low: 260, high: 2100, tau: 0.006, gain: 0.8, when: 0.9 });
    return finish(drive(x, 1.7), 0.5);
  }),
  stones: row(-24, 0, 5, 3, (rnd) => {
    const x = silence(0.45);
    for (let i = 0; i < 4; i++) { const t = i === 0 ? 0 : rnd() * 0.3; strike(x, rnd, t, between(rnd, 260, 620), [1, 1.73, 2.61], 0.011, i === 0 ? 1 : 0.5); noise(x, rnd, { at: t, seconds: 0.04, gain: 0.4, env: hit(0.008), pass: 'band', cutoff: 1700, q: 0.8 }); }
    return finish(x);
  }),

  // ---------------------------------------------------------------------------------- struck, by material
  hitTimber: row(-20, 1, 3, 3, (rnd) => {
    const x = silence(0.3);
    strike(x, rnd, 0, between(rnd, 270, 330), WOOD, 0.028, 1);
    noise(x, rnd, { seconds: 0.08, gain: 0.7, env: hit(0.009), pass: 'band', cutoff: 1500, q: 0.8 });
    grains(x, rnd, { at: 0.01, seconds: 0.18, count: 10, low: 1200, high: 3800, tau: 0.003, gain: 0.3 });
    return finish(x);
  }),
  hitSteel: row(-19, 1, 3, 3, (rnd) => {
    const x = silence(1.0);
    noise(x, rnd, { seconds: 0.03, gain: 0.8, env: hit(0.004), pass: 'high', cutoff: 1500 });
    strike(x, rnd, 0, between(rnd, 360, 470), BAR, 0.19, 0.8, 0.02);
    strike(x, rnd, 0.002, between(rnd, 690, 800), SHEET, 0.07, 0.4);
    tone(x, { seconds: 0.2, hz: glide(240, 110, 0.02), gain: 0.5, env: hit(0.035) });
    return finish(x, 0.2);
  }),
  hitStone: row(-20, 1, 3, 3, (rnd) => {
    const x = silence(0.4);
    noise(x, rnd, { seconds: 0.06, gain: 1.3, env: hit(0.007), pass: 'band', cutoff: 2300, q: 0.7 });
    strike(x, rnd, 0, between(rnd, 460, 560), [1, 1.73, 2.61, 3.9], 0.014, 0.9);
    grains(x, rnd, { at: 0.02, seconds: 0.3, count: 26, low: 700, high: 3000, tau: 0.003, gain: 0.5, when: 1.6 });
    return finish(x);
  }),
  hitCable: row(-21, 1, 4, 2, (rnd) => {
    const x = silence(1.0);
    pluck(x, rnd, 0, between(rnd, 118, 140), 1.0, 0.8, 0.35, 0.991);
    pluck(x, rnd, 0.002, between(rnd, 263, 290), 0.7, 0.35, 0.2, 0.985);
    filter(x, 'high', 170);
    return finish(x, 0.3);
  }),
  hitPlate: row(-18.5, 1, 3, 3, (rnd) => {
    const x = silence(0.6);
    strike(x, rnd, 0, between(rnd, 175, 205), SHEET, 0.075, 1.1, 0.02);
    noise(x, rnd, { seconds: 0.06, gain: 0.8, env: hit(0.007), pass: 'band', cutoff: 1100, q: 0.8 });
    // It rattles on its bolts.
    for (let i = 0; i < 5; i++) strike(x, rnd, 0.05 + i * 0.027, between(rnd, 900, 1300), SHEET.slice(0, 3), 0.01, 0.22 * (1 - i * 0.16));
    return finish(drive(x, 1.4), 0.1);
  }),
  hitReactive: row(-19, 1, 3, 2, (rnd) => {
    const x = silence(0.5);
    strike(x, rnd, 0, between(rnd, 520, 600), [1, 1.34, 2.2, 3.1], 0.035, 0.9);
    noise(x, rnd, { seconds: 0.4, gain: 0.5, env: hit(0.07, 0.01), pass: 'high', cutoff: 3400 });
    tone(x, { seconds: 0.15, hz: glide(260, 130, 0.02), gain: 0.6, env: hit(0.03) });
    return finish(x);
  }),
  /** Reactive plate swallows an explosion: a flat slap outward. */
  reactiveSpent: row(-14.5, 2, 4, 2, (rnd) => {
    const x = silence(0.8);
    noise(x, rnd, { seconds: 0.3, gain: 1.8, env: hit(0.026), pass: 'band', cutoff: 1250, q: 0.6 });
    tone(x, { seconds: 0.3, hz: glide(520, 105, 0.016), gain: 1, env: hit(0.05), bend: 0.7 });
    drive(x, 2);
    strike(x, rnd, 0.01, 610, SHEET, 0.12, 0.3);
    noise(x, rnd, { at: 0.03, seconds: 0.7, gain: 0.3, env: hit(0.18, 0.05), pass: 'high', cutoff: 3200 });
    return finish(x, 0.1);
  }),

  // ---------------------------------------------------------------------------------- under load
  creakTimber: row(-25, 0, 9, 4, (rnd, k) => {
    const s = between(rnd, 0.45, 0.95);
    const x = silence(s + 0.1);
    const f = between(rnd, 34, 62);
    creak(x, rnd, { seconds: s, rate: (t) => f * (1 + (k % 2 === 0 ? 0.9 : -0.35) * Math.sin((Math.PI * t) / s)), rough: 0.22, body: [380, 655, 1120, 1890, 2900].map((h) => h * between(rnd, 0.92, 1.08)), q: 9, gain: 1, env: (t) => swell(s, 0.7)(t) * (0.7 + 0.3 * Math.sin(t * 21)) });
    return finish(x, 0.05);
  }),
  creakSteel: row(-24, 0, 12, 4, (rnd) => {
    const s = between(rnd, 0.7, 1.35);
    const x = silence(s + 0.35);
    const f = between(rnd, 62, 104);
    const up = rnd() < 0.5 ? 0.35 : -0.25;
    creak(x, rnd, { seconds: s, rate: (t) => f * (1 + (up * t) / s + 0.05 * Math.sin(t * 27)), rough: 0.09, body: STEEL_BODY.map((h) => h * between(rnd, 0.9, 1.1)), q: 26, gain: 1, env: swell(s, 1.3) });
    return finish(x, 0.25);
  }),
  creakStone: row(-26, 0, 12, 3, (rnd) => {
    const s = between(rnd, 0.4, 0.8);
    const x = silence(s + 0.05);
    creak(x, rnd, { seconds: s, rate: between(rnd, 85, 130), rough: 0.75, body: [310, 820, 1650], q: 3, gain: 0.8, env: swell(s) });
    grains(x, rnd, { seconds: s, count: 34, low: 600, high: 2600, tau: 0.003, gain: 0.5 });
    return finish(x);
  }),
  creakCable: row(-26, 0, 14, 3, (rnd) => {
    // Strands giving one by one under a rising pull.
    const x = silence(0.9);
    const hz = between(rnd, 190, 260);
    shaken(x, { seconds: 0.85, hz: (t) => hz * (1 + 0.12 * t), ratio: 2.76, depth: 0.7, gain: 0.4, env: (t) => swell(0.85, 1.5)(t) * (0.6 + 0.4 * Math.sin(t * 95)) });
    for (let i = 0; i < 4; i++) pluck(x, rnd, 0.08 + rnd() * 0.6, hz * between(rnd, 1.9, 3.2), 0.25, 0.3, 0.25, 0.975);
    return finish(x, 0.1);
  }),
  /** The whole rig is unhappy. */
  groan: row(-20.5, 1, 80, 3, (rnd) => {
    const s = between(rnd, 1.5, 2.1);
    const x = silence(s + 0.5);
    const f = between(rnd, 38, 52);
    creak(x, rnd, { seconds: s, rate: (t) => f * (1.25 - (0.5 * t) / s + 0.06 * Math.sin(t * 11)), rough: 0.12, body: [118, 231, 402, 688, 1180].map((h) => h * between(rnd, 0.9, 1.1)), q: 17, gain: 1, env: swell(s, 0.9) });
    creak(x, rnd, { at: s * 0.35, seconds: s * 0.6, rate: (t) => 78 - 20 * t, rough: 0.2, body: [520, 1010, 1890], q: 12, gain: 0.25, env: swell(s * 0.6) });
    return finish(filter(drive(x, 1.2), 'low', 850), 0.3);
  }),

  // ---------------------------------------------------------------------------------- breaking
  snapTimber: row(-17, 2, 3, 4, (rnd) => {
    const x = silence(0.5);
    let t = 0;
    for (let i = 0; i < 3; i++) {
      noise(x, rnd, { at: t, seconds: 0.05, gain: i === 1 ? 1.5 : 0.8, env: hit(0.006, 0.0004), pass: 'band', cutoff: between(rnd, 1100, 2300), q: 0.7 });
      strike(x, rnd, t, between(rnd, 330, 520), WOOD, 0.02, i === 1 ? 1 : 0.6);
      t += between(rnd, 0.012, 0.04);
    }
    grains(x, rnd, { at: 0.03, seconds: 0.4, count: 34, low: 1100, high: 4600, tau: 0.0025, gain: 0.7, when: 1.7 });
    return finish(drive(x, 1.4), 0.05);
  }),
  snapSteel: row(-16.5, 2, 3, 4, (rnd) => {
    const x = silence(1.3);
    noise(x, rnd, { seconds: 0.03, gain: 1.6, env: hit(0.003, 0.0003), pass: 'high', cutoff: 700 });
    tone(x, { seconds: 0.25, hz: glide(420, 88, 0.016), gain: 1, env: hit(0.05), bend: 0.6 });
    drive(x, 1.6);
    // Let go under tension: the ring sags a little as it dies.
    const hz = between(rnd, 520, 760);
    for (let i = 0; i < 4; i++) tone(x, { seconds: 1.2, hz: glide(hz * BAR[i]! * 1.045 * between(rnd, 0.98, 1.02), hz * BAR[i]!, 0.06), gain: 0.42 / (1 + i * 0.4), env: hit(0.2 / (1 + i * 0.4)) });
    strike(x, rnd, 0.05, 300, SHEET, 0.06, 0.25);
    return finish(x, 0.3);
  }),
  snapStone: row(-17, 2, 3, 3, (rnd) => {
    const x = silence(0.8);
    noise(x, rnd, { seconds: 0.08, gain: 1.7, env: hit(0.01, 0.0004), pass: 'band', cutoff: 1900, q: 0.6 });
    strike(x, rnd, 0, 390, [1, 1.73, 2.61], 0.017, 1);
    for (let i = 0; i < 9; i++) { const t = 0.07 + rnd() ** 1.3 * 0.55; strike(x, rnd, t, between(rnd, 280, 900), [1, 1.73, 2.61], 0.01, between(rnd, 0.2, 0.7)); }
    grains(x, rnd, { at: 0.03, seconds: 0.65, count: 80, low: 600, high: 3200, tau: 0.003, gain: 0.55, when: 1.5 });
    return finish(drive(x, 1.4), 0.1);
  }),
  snapCable: row(-17.5, 2, 3, 3, (rnd) => {
    // A crack like a whip, and the loose end sings through the air.
    const x = silence(1.0);
    noise(x, rnd, { seconds: 0.04, gain: 1.6, env: hit(0.004, 0.0003), pass: 'high', cutoff: 1300 });
    pluck(x, rnd, 0, between(rnd, 150, 185), 0.8, 0.8, 0.3, 0.986);
    noise(x, rnd, { at: 0.03, seconds: 0.5, gain: 1.6, env: (t) => swell(0.5, 1.4)(t) * (0.5 + 0.5 * Math.sin(t * 80)), pass: 'band', cutoff: (t) => 900 + 2600 * Math.sin((Math.PI * t) / 0.5), q: 5 });
    strike(x, rnd, between(rnd, 0.35, 0.5), 880, BAR.slice(0, 3), 0.05, 0.3);
    return finish(x, 0.2);
  }),
  snapPlate: row(-16.5, 2, 3, 3, (rnd) => {
    const x = silence(0.95);
    noise(x, rnd, { seconds: 0.35, gain: 1.7, env: (t) => hit(0.1)(t) * (rnd() < 0.55 ? 1 : 0.25), pass: 'band', cutoff: glide(2600, 750, 0.12), q: 1 });
    strike(x, rnd, 0, 160, SHEET, 0.1, 1);
    drive(x, 1.6);
    strike(x, rnd, 0.22, 235, SHEET, 0.12, 0.35);
    strike(x, rnd, 0.36, 255, SHEET, 0.08, 0.2);
    return finish(x, 0.15);
  }),
  /** A rig comes down: groaning, then everything it was made of. */
  collapse: row(-13.5, 3, 80, 3, (rnd) => {
    const x = silence(3.0);
    creak(x, rnd, { seconds: 1.3, rate: (t) => 66 - 26 * t, rough: 0.15, body: [96, 214, 388, 655, 1170], q: 15, gain: 1.1, env: swell(1.3, 0.8) });
    noise(x, rnd, { at: 0.25, seconds: 2.4, gain: 1.6, env: (t) => swell(2.4, 0.9)(t) * (0.6 + 0.4 * Math.sin(t * 29)), pass: 'low', cutoff: 240, q: 0.8 });
    for (let i = 0; i < 9; i++) thud(x, rnd, 0.35 + rnd() * 1.3, between(rnd, 58, 120), 0.07, between(rnd, 0.4, 1.1));
    scrap(x, rnd, 0.15, 2.3, 46, 0.75);
    grains(x, rnd, { at: 0.1, seconds: 2.4, count: 90, low: 900, high: 4200, tau: 0.003, gain: 0.45, when: 1.2 });
    return finish(drive(x, 1.6), 0.35);
  }),
  clatter: row(-20, 1, 9, 4, (rnd) => {
    const x = silence(0.75);
    scrap(x, rnd, 0, 0.5, 8, 0.9);
    thud(x, rnd, 0, between(rnd, 90, 130), 0.045, 0.7);
    return finish(x, 0.1);
  }),

  // ---------------------------------------------------------------------------------- getting about
  landLight: row(-20.5, 1, 12, 3, (rnd) => {
    const x = silence(0.5);
    thud(x, rnd, 0, 96, 0.055, 1);
    scrap(x, rnd, 0.01, 0.18, 4, 0.45, 380, 1500);
    return finish(x, 0.08);
  }),
  landHeavy: row(-15, 2, 14, 3, (rnd) => {
    const x = silence(1.1);
    thud(x, rnd, 0, 52, 0.13, 1.5);
    noise(x, rnd, { seconds: 0.5, gain: 1.7, env: hit(0.07), pass: 'band', cutoff: 520, q: 0.8 });
    drive(x, 1.6);
    scrap(x, rnd, 0.02, 0.5, 12, 0.7, 210, 1100);
    creak(x, rnd, { at: 0.08, seconds: 0.6, rate: (t) => 80 - 40 * t, rough: 0.15, body: STEEL_BODY, q: 18, gain: 0.35, env: swell(0.6) });
    return finish(x, 0.15);
  }),
  jet: row(-16.5, 2, 6, 2, (rnd) => {
    const x = silence(0.8);
    const env = (t: number): number => (t < 0.02 ? t / 0.02 : t < 0.15 ? 1 : Math.exp(-(t - 0.15) / 0.11));
    noise(x, rnd, { seconds: 0.8, gain: 1.4, env, pass: 'band', cutoff: glide(1900, 620, 0.2), q: 0.6 });
    noise(x, rnd, { seconds: 0.8, gain: 2, env: (t) => env(t) * (0.7 + 0.3 * Math.sin(t * 260)), pass: 'low', cutoff: 210, q: 1.2 });
    noise(x, rnd, { seconds: 0.08, gain: 1, env: hit(0.012), pass: 'low', cutoff: 900 });
    return finish(drive(x, 1.5), 0.15);
  }),

  /** Side jets open: a valve, and a short breath. Their hiss (`hiss`) goes on from there. */
  sideOn: row(-25, 1, 14, 2, (rnd) => {
    const x = silence(0.32);
    strike(x, rnd, 0, 930, SHEET.slice(0, 4), 0.011, 0.5);
    noise(x, rnd, { at: 0.004, seconds: 0.3, gain: 0.9, env: hit(0.07, 0.008), pass: 'band', cutoff: glide(3100, 1900, 0.08), q: 0.8 });
    noise(x, rnd, { seconds: 0.12, gain: 0.5, env: hit(0.02, 0.003), pass: 'low', cutoff: 420 });
    return finish(x, 0.06);
  }),
  /** Legs shoot out: a bolt drawn back, compressed air, and two iron feet on the ground. */
  legsOut: row(-17, 2, 20, 2, (rnd) => {
    const x = silence(1.05);
    strike(x, rnd, 0, 410, SHEET, 0.03, 0.7);
    noise(x, rnd, { at: 0.01, seconds: 0.2, gain: 0.9, env: hit(0.05, 0.006), pass: 'band', cutoff: glide(2900, 1200, 0.06), q: 1.1 });
    for (const [t, hz] of [[0.105, 178], [0.14, 203]] as const) {
      thud(x, rnd, t, 74, 0.07, 1);
      strike(x, rnd, t, hz, BAR, 0.16, 0.7);
      strike(x, rnd, t + 0.002, hz * 3.1, SHEET, 0.045, 0.45);
    }
    drive(x, 1.4);
    // The rig goes up on them.
    creak(x, rnd, { at: 0.22, seconds: 0.7, rate: (t) => 58 + 40 * t, rough: 0.1, body: STEEL_BODY, q: 18, gain: 0.3, env: swell(0.7) });
    return finish(x, 0.15);
  }),
  /** And fold away again. */
  legsIn: row(-20, 1, 20, 2, (rnd) => {
    const x = silence(0.6);
    for (let i = 0; i < 5; i++) strike(x, rnd, i * 0.034, 880 - i * 45, SHEET.slice(0, 3), 0.01, 0.4);
    noise(x, rnd, { seconds: 0.2, gain: 0.35, env: swell(0.2), pass: 'band', cutoff: 1900, q: 1.4 });
    for (const t of [0.19, 0.245]) { strike(x, rnd, t, between(rnd, 250, 300), SHEET, 0.045, 0.9); strike(x, rnd, t, 610, BAR.slice(0, 3), 0.06, 0.3); }
    return finish(drive(x, 1.2), 0.1);
  }),

  // ---------------------------------------------------------------------------------- dome and Core
  domeHit: row(-14, 2, 4, 2, (rnd) => {
    const x = silence(1.0);
    shaken(x, { seconds: 0.95, hz: glide(610, 330, 0.09), ratio: 2.41, depth: glide(3.5, 0.3, 0.12), gain: 0.8, env: hit(0.2, 0.002) });
    strike(x, rnd, 0, 1130, [1, 1.51, 2.39], 0.16, 0.22);
    thud(x, rnd, 0, 85, 0.06, 0.8);
    return finish(x, 0.2);
  }),
  domeOut: row(-15, 3, 10, 1, (rnd) => {
    const x = silence(1.4);
    shaken(x, { seconds: 1.3, hz: (t) => 420 * Math.exp(-t * 2.3) + 38, ratio: 1.01, depth: 2, gain: 0.8, env: (t) => hit(0.55, 0.004)(t) * (0.7 + 0.3 * Math.sin(t * 160 * Math.exp(-t))) });
    noise(x, rnd, { seconds: 0.3, gain: 0.8, env: hit(0.04), pass: 'high', cutoff: 2200 });
    grains(x, rnd, { seconds: 0.9, count: 46, low: 2400, high: 7000, tau: 0.004, gain: 0.3, when: 1.6 });
    return finish(x, 0.2);
  }),
  coreHit: row(-15, 3, 5, 2, (rnd) => {
    // The one thing in the rig that is not scrap: a cracked bell with something alive in it.
    const x = silence(1.2);
    for (const [r, g, t] of [[1, 0.8, 0.34], [1.06, 0.5, 0.3], [2.02, 0.7, 0.24], [2.74, 0.65, 0.19], [4.1, 0.5, 0.12], [5.45, 0.3, 0.07]] as const) ping(x, 0, 208 * r, t, g * 0.7);
    noise(x, rnd, { seconds: 0.05, gain: 1, env: hit(0.006), pass: 'band', cutoff: 1700, q: 0.7 });
    thud(x, rnd, 0, 66, 0.08, 0.9);
    return finish(drive(x, 1.5), 0.25);
  }),
  /** The ruin eats at a Core. */
  coreBurn: row(-22, 1, 40, 2, (rnd) => {
    const x = silence(0.75);
    noise(x, rnd, { seconds: 0.7, gain: 0.6, env: (t) => swell(0.7)(t) * (0.6 + 0.4 * Math.sin(t * 57)), pass: 'band', cutoff: 3300, q: 1.2 });
    grains(x, rnd, { seconds: 0.65, count: 46, low: 1800, high: 6000, tau: 0.002, gain: 0.7 });
    tone(x, { seconds: 0.7, hz: 208, gain: 0.22, env: swell(0.7), bend: 0.6 });
    return finish(x, 0.1);
  }),
  coreOut: row(-13.5, 3, 10, 1, (rnd) => {
    // The clamps let go, and what they held hums on its own.
    const x = silence(1.5);
    for (const [t, hz] of [[0, 260], [0.07, 310], [0.12, 225]] as const) { strike(x, rnd, t, hz, SHEET, 0.09, 0.9); noise(x, rnd, { at: t, seconds: 0.04, gain: 0.8, env: hit(0.005), pass: 'high', cutoff: 900 }); }
    thud(x, rnd, 0.12, 70, 0.1, 1);
    drive(x, 1.5);
    for (const [hz, g] of [[208, 0.4], [220.5, 0.3], [416, 0.18]] as const) tone(x, { at: 0.12, seconds: 1.3, hz: (t) => hz * (1 + 0.35 * t), gain: g, env: swell(1.3, 0.7) });
    return finish(x, 0.25);
  }),
  /** The one big sound. */
  coreLost: row(-8.5, 3, 20, 1, (rnd) => {
    const x = silence(5);
    // A breath in ...
    noise(x, rnd, { seconds: 0.13, gain: 1, env: (t) => (t / 0.13) ** 3, pass: 'band', cutoff: (t) => 500 + 26000 * t, q: 0.8 });
    // ... and out.
    const b = 0.13;
    noise(x, rnd, { at: b, seconds: 0.1, gain: 1.6, env: hit(0.012, 0.0003) });
    tone(x, { at: b, seconds: 3.4, hz: glide(260, 31, 0.07), gain: 1.9, env: hit(0.6, 0.002), bend: 0.9 });
    tone(x, { at: b + 0.06, seconds: 2.4, hz: glide(170, 53, 0.12), gain: 1.1, env: hit(0.42, 0.01), bend: 0.8 });
    noise(x, rnd, { at: b, seconds: 4.6, gain: 3, env: (t) => hit(0.32, 0.002)(t) + 0.3 * hit(1.2, 0.2)(t), pass: 'low', cutoff: glide(3400, 140, 0.4) });
    drive(x, 2.6);
    // The hum that every Core has runs down for the last time.
    for (const [hz, g] of [[416, 0.2], [441, 0.16], [624, 0.11], [208, 0.26]] as const) tone(x, { at: b + 0.05, seconds: 3.2, hz: (t) => hz * Math.exp(-t * 0.85) * (1 + 0.012 * Math.sin(t * 38)), gain: g * 1.4, env: hit(1.05, 0.05), bend: 0.5 });
    scrap(x, rnd, 0.6, 3, 40, 0.22);
    grains(x, rnd, { at: 0.5, seconds: 3.4, count: 160, low: 400, high: 3600, tau: 0.004, gain: 0.2, when: 1.4 });
    return finish(drive(echo(echo(x, 0.42, 0.3, 600), 0.97, 0.22, 340), 1.7), 0.8);
  }),
  crate: row(-21, 2, 10, 1, (rnd) => {
    const x = silence(0.7);
    strike(x, rnd, 0, 250, WOOD, 0.035, 1);
    for (const [t, hz] of [[0.07, 1180], [0.13, 1420], [0.21, 1770]] as const) strike(x, rnd, t, hz, BAR.slice(0, 3), 0.075, 0.4, 0.01);
    return finish(x, 0.15);
  }),
  thunder: row(-19, 1, 60, 2, (rnd) => {
    const x = silence(4.2);
    let t = 0.05;
    for (let i = 0; i < 6; i++) { noise(x, rnd, { at: t, seconds: 2.2, gain: between(rnd, 0.6, 1.6), env: hit(between(rnd, 0.25, 0.6), between(rnd, 0.03, 0.16)), pass: 'low', cutoff: glide(between(rnd, 320, 620), 130, 0.5), q: 0.8 }); t += between(rnd, 0.12, 0.5); }
    noise(x, rnd, { at: 0.1, seconds: 4, gain: 0.6, env: swell(4, 0.8), pass: 'low', cutoff: 120 });
    return finish(drive(x, 1.4), 1);
  }),

  // ---------------------------------------------------------------------------------- without end
  engine: loop(-23, 2, 0.25, (x, rnd) => {
    // A small old engine: strokes that never come quite evenly, through a rusty exhaust.
    creak(x, rnd, { seconds: x.length / RATE, rate: 41, rough: 0.07, body: [82, 164, 251, 505, 1190], q: 3.2, gain: 1, env: (t) => 0.85 + 0.15 * Math.sin(t * Math.PI * 8) });
    noise(x, rnd, { seconds: x.length / RATE, gain: 0.05, env: 1, pass: 'band', cutoff: 2400, q: 0.8 });
    filter(drive(x, 1.5), 'low', 620);
  }),
  wheels: loop(-25, 2.4, 0.3, (x, rnd) => {
    const s = x.length / RATE;
    noise(x, rnd, { seconds: s, gain: 0.7, env: (t) => 0.7 + 0.3 * Math.sin(t * 14 + Math.sin(t * 5)), pass: 'band', cutoff: 420, q: 0.7 });
    grains(x, rnd, { seconds: s, count: 210, low: 400, high: 2600, tau: 0.004, gain: 0.55, when: 1 });
    for (let i = 0; i < 9; i++) strike(x, rnd, rnd() * s, between(rnd, 380, 900), SHEET, 0.02, 0.16);
  }),
  /** A belt: iron links fall on the ground one after the other, never quite in time, over a low rumble. */
  tracks: loop(-24, 2.4, 0.3, (x, rnd) => {
    const s = x.length / RATE;
    noise(x, rnd, { seconds: s, gain: 0.8, env: (t) => 0.75 + 0.25 * Math.sin(t * 17 + Math.sin(t * 6)), pass: 'low', cutoff: 250, q: 0.9 });
    // Fifteen links a second: at the speed of the picture that is one for every link that comes down.
    for (let i = 0; i < s * 15; i++) {
      const t = (i + between(rnd, -0.16, 0.16)) / 15;
      if (t < 0) continue;
      const loud = i % 4 === 0 ? 1 : between(rnd, 0.45, 0.8);
      strike(x, rnd, t, between(rnd, 330, 420), SHEET.slice(0, 5), 0.016, 0.5 * loud);
      strike(x, rnd, t + 0.012, between(rnd, 1050, 1500), BAR.slice(0, 2), 0.012, 0.22 * loud);
    }
    grains(x, rnd, { seconds: s, count: 90, low: 500, high: 2300, tau: 0.004, gain: 0.3, when: 1 });
    // One roller wants oil.
    creak(x, rnd, { seconds: s, rate: (t) => 46 + 12 * Math.sin(t * 5.2), rough: 0.2, body: [1180, 2050], q: 14, gain: 0.07, env: (t) => Math.max(0, Math.sin(t * 5.2)) });
  }),
  tilt: loop(-23, 1.6, 0.2, (x, rnd) => {
    const s = x.length / RATE;
    tone(x, { seconds: s, hz: (t) => 196 + 3 * Math.sin(t * 25), gain: 0.5, env: (t) => 0.75 + 0.25 * Math.sin(t * Math.PI * 2 * 15), bend: 1 });
    tone(x, { seconds: s, hz: (t) => 787 + 14 * Math.sin(t * 25), gain: 0.16, env: 1, bend: 0.4 });
    creak(x, rnd, { seconds: s, rate: 30, rough: 0.05, body: [900, 1720], q: 6, gain: 0.35, env: 1 });
  }),
  dome: loop(-26, 3, 0.4, (x, rnd) => {
    const s = x.length / RATE;
    for (const [hz, g] of [[100, 0.6], [150.4, 0.4], [201, 0.3], [302.7, 0.2]] as const) tone(x, { seconds: s, hz, gain: g, env: (t) => 0.75 + 0.25 * Math.sin(t * hz * 0.021), bend: 0.4 });
    noise(x, rnd, { seconds: s, gain: 0.12, env: 1, pass: 'band', cutoff: 3000, q: 3 });
  }),
  wind: loop(-30, 6, 1.5, (x, rnd) => {
    const s = x.length / RATE;
    noise(x, rnd, { seconds: s, gain: 1, env: (t) => 0.6 + 0.4 * Math.sin(t * 0.9 + 1), pass: 'band', cutoff: (t) => 380 + 130 * Math.sin(t * 1.3) + 60 * Math.sin(t * 3.1), q: 1.6 });
    noise(x, rnd, { seconds: s, gain: 0.5, env: (t) => 0.5 + 0.5 * Math.sin(t * 1.7), pass: 'band', cutoff: (t) => 830 + 190 * Math.sin(t * 0.8 + 2), q: 5 });
    noise(x, rnd, { seconds: s, gain: 0.7, env: 1, pass: 'low', cutoff: 170 });
  }),
  storm: loop(-19, 5, 1, (x, rnd) => {
    const s = x.length / RATE;
    noise(x, rnd, { seconds: s, gain: 1.5, env: (t) => 0.75 + 0.25 * Math.sin(t * 2.3), pass: 'low', cutoff: (t) => 330 + 90 * Math.sin(t * 1.9), q: 0.9 });
    noise(x, rnd, { seconds: s, gain: 0.6, env: (t) => 0.6 + 0.4 * Math.sin(t * 3.4 + Math.sin(t)), pass: 'band', cutoff: (t) => 1150 + 420 * Math.sin(t * 1.1), q: 1.6 });
    // Rust, by the ton, against rust.
    grains(x, rnd, { seconds: s, count: 700, low: 1800, high: 6500, tau: 0.0018, gain: 0.35, when: 1 });
  }),
  flood: loop(-24, 5, 1, (x, rnd) => {
    const s = x.length / RATE;
    noise(x, rnd, { seconds: s, gain: 0.9, env: (t) => 0.6 + 0.4 * Math.sin(t * 2.1 + Math.sin(t * 0.9)), pass: 'band', cutoff: (t) => 520 + 160 * Math.sin(t * 1.7), q: 0.9 });
    // Bubbles rise in pitch as they come up.
    for (let i = 0; i < 70; i++) { const hz = between(rnd, 240, 900), len = between(rnd, 0.03, 0.09); tone(x, { at: rnd() * s, seconds: len, hz: (t) => hz * (1 + t * 7), gain: between(rnd, 0.1, 0.4), env: swell(len) }); }
  }),

  // ---------------------------------------------------------------------------------- the interface: short and dry
  placeTimber: row(-29, 2, 0, 2, (rnd) => { const x = silence(0.14); strike(x, rnd, 0, 410, WOOD, 0.013, 1); noise(x, rnd, { seconds: 0.02, gain: 0.4, env: hit(0.003), pass: 'band', cutoff: 1900 }); return finish(x); }),
  placeSteel: row(-29, 2, 0, 2, (rnd) => { const x = silence(0.28); strike(x, rnd, 0, 740, BAR.slice(0, 4), 0.045, 1, 0.01); noise(x, rnd, { seconds: 0.015, gain: 0.4, env: hit(0.002), pass: 'high', cutoff: 2000 }); return finish(x, 0.06); }),
  placeStone: row(-29, 2, 0, 2, (rnd) => { const x = silence(0.16); strike(x, rnd, 0, 610, [1, 1.73, 2.61], 0.009, 1); grains(x, rnd, { at: 0.015, seconds: 0.11, count: 10, low: 900, high: 2800, tau: 0.003, gain: 0.5 }); return finish(x); }),
  placeCable: row(-29.5, 2, 0, 2, (rnd) => { const x = silence(0.3); pluck(x, rnd, 0, 233, 0.3, 0.9, 0.3, 0.972); filter(x, 'high', 160); return finish(x, 0.08); }),
  placePlate: row(-28.5, 2, 0, 2, (rnd) => { const x = silence(0.2); strike(x, rnd, 0, 330, SHEET, 0.022, 1, 0.01); noise(x, rnd, { seconds: 0.02, gain: 0.5, env: hit(0.003), pass: 'band', cutoff: 1300 }); return finish(x); }),
  placeReactive: row(-28.5, 2, 0, 2, (rnd) => { const x = silence(0.22); strike(x, rnd, 0, 530, [1, 1.34, 2.2], 0.018, 1, 0.01); strike(x, rnd, 0.06, 1240, [1, 2.2], 0.02, 0.5, 0.01); return finish(x); }),
  remove: row(-29, 2, 0, 2, (rnd) => { const x = silence(0.22); creak(x, rnd, { seconds: 0.1, rate: (t) => 130 + 900 * t, rough: 0.1, body: [900, 1900], q: 5, gain: 0.7, env: swell(0.1) }); strike(x, rnd, 0.11, 480, SHEET, 0.013, 0.8); return finish(x); }),
  refused: row(-26.5, 2, 0, 1, (rnd) => { const x = silence(0.26); for (const t of [0, 0.095]) { strike(x, rnd, t, 214, SHEET.slice(0, 5), 0.026, 1, 0);
    strike(x, rnd, t, 505, SHEET.slice(0, 2), 0.012, 0.7, 0); noise(x, rnd, { at: t, seconds: 0.03, gain: 0.35, env: hit(0.006), pass: 'low', cutoff: 700 }); } return finish(x); }),
  part: row(-27, 2, 0, 2, (rnd) => { const x = silence(0.36); for (let i = 0; i < 4; i++) strike(x, rnd, i * 0.042, 1500 + i * 60, SHEET.slice(0, 3), 0.007, 0.6, 0.01); strike(x, rnd, 0.185, 330, SHEET, 0.034, 1); noise(x, rnd, { at: 0.185, seconds: 0.03, gain: 0.5, env: hit(0.004), pass: 'band', cutoff: 1500 }); return finish(x, 0.05); }),
  order: row(-29.5, 2, 0, 2, (rnd) => { const x = silence(0.1); strike(x, rnd, 0, 1150, WOOD.slice(0, 3), 0.006, 1); strike(x, rnd, 0.032, 690, WOOD.slice(0, 3), 0.009, 0.7); return finish(x); }),
  ready: row(-24.5, 2, 0, 1, (rnd) => {
    // A big lever, thrown.
    const x = silence(0.6);
    noise(x, rnd, { seconds: 0.09, gain: 0.35, env: swell(0.09), pass: 'band', cutoff: 1500, q: 2 });
    strike(x, rnd, 0.09, 233, SHEET, 0.05, 1);
    strike(x, rnd, 0.092, 610, BAR.slice(0, 2), 0.03, 0.7);
    noise(x, rnd, { at: 0.09, seconds: 0.03, gain: 0.7, env: hit(0.004), pass: 'band', cutoff: 1300 });
    strike(x, rnd, 0.1, 784, BAR.slice(0, 2), 0.13, 0.22, 0);
    return finish(x, 0.12);
  }),
  tick: row(-26.5, 2, 0, 1, (rnd) => { const x = silence(0.09); strike(x, rnd, 0, 1760, WOOD.slice(0, 3), 0.007, 1, 0); strike(x, rnd, 0, 587, WOOD.slice(0, 2), 0.012, 0.6, 0); return finish(x); }),
  round: row(-22.5, 3, 0, 1, (rnd) => {
    // The works' hooter, on its last pressure.
    const x = silence(0.95);
    const env = (t: number): number => (t < 0.05 ? t / 0.05 : t < 0.55 ? 1 : Math.exp(-(t - 0.55) / 0.09));
    for (const [hz, g] of [[196, 0.7], [233.5, 0.6], [392.8, 0.5], [588.5, 0.35]] as const) tone(x, { seconds: 0.95, hz: (t) => hz * (1 - 0.12 * Math.exp(-t / 0.035) - (t > 0.55 ? (t - 0.55) * 0.35 : 0)), gain: g * 0.5, env, bend: 0.9 });
    noise(x, rnd, { seconds: 0.9, gain: 0.25, env, pass: 'band', cutoff: 1500, q: 0.8 });
    return finish(filter(x, 'low', 2600), 0.08);
  }),
  out: row(-22.5, 3, 0, 1, (rnd) => {
    const x = silence(1.3);
    for (const [t, hz] of [[0, 392], [0.2, 311], [0.42, 196]] as const) strike(x, rnd, t, hz, [1, 2.02, 2.74, 4.1], t > 0.4 ? 0.24 : 0.09, 0.8, 0.004);
    thud(x, rnd, 0.42, 75, 0.08, 0.7);
    return finish(x, 0.3);
  }),
  win: row(-21.5, 3, 0, 1, (rnd) => {
    // Three pipes and a girder. As close to a fanfare as this place gets.
    const x = silence(2.0);
    for (const [t, hz, l] of [[0, 392, 0.12], [0.16, 494, 0.12], [0.32, 587, 0.14], [0.52, 784, 0.42]] as const) { strike(x, rnd, t, hz, [1, 2.756, 5.404], l, 0.8, 0.003); noise(x, rnd, { at: t, seconds: 0.02, gain: 0.25, env: hit(0.003), pass: 'high', cutoff: 1500 }); }
    for (const hz of [196, 294]) strike(x, rnd, 0.52, hz, [1, 2, 2.756], 0.38, 0.5, 0.003);
    return finish(x, 0.4);
  }),

  // ---------------------------------------------------------------------------------- flying, and what it flies on
  // (Last, because the number of a sound decides the chance in it: so those above stay exactly as they are.)
  /** Thrusters catch: a soft thump of gas, and up into the roar. */
  burnOn: row(-19.5, 2, 12, 3, (rnd) => {
    const x = silence(0.75);
    tone(x, { seconds: 0.4, hz: glide(168, 74, 0.05), gain: 0.8, env: hit(0.075, 0.012), bend: 0.4 });
    noise(x, rnd, { seconds: 0.7, gain: 1.8, env: hit(0.13, 0.03), pass: 'band', cutoff: glide(340, 780, 0.09), q: 0.7 });
    noise(x, rnd, { seconds: 0.7, gain: 1.4, env: hit(0.17, 0.035), pass: 'low', cutoff: 260 });
    return finish(drive(x, 1.3), 0.2);
  }),
  /** And let go: the last of the gas burns off, the bell ticks. */
  burnOff: row(-25, 1, 12, 2, (rnd) => {
    const x = silence(0.8);
    noise(x, rnd, { seconds: 0.6, gain: 1.6, env: hit(0.11, 0.015), pass: 'band', cutoff: glide(640, 260, 0.12), q: 0.8 });
    for (const t of [0.24, 0.39, 0.62]) strike(x, rnd, t + rnd() * 0.04, between(rnd, 1300, 1700), BAR.slice(0, 2), 0.012, 0.11);
    return finish(x, 0.15);
  }),
  /** The last drop: coughs further and further apart. */
  sputter: row(-19, 2, 40, 2, (rnd) => {
    const x = silence(1.3);
    let t = 0;
    for (let i = 0; i < 7; i++) {
      const g = 1 - i * 0.1;
      tone(x, { at: t, seconds: 0.14, hz: glide(210, 88, 0.02), gain: 0.7 * g, env: hit(0.028, 0.003), bend: 0.5 });
      noise(x, rnd, { at: t, seconds: 0.16, gain: 1.7 * g, env: hit(0.032, 0.004), pass: 'band', cutoff: glide(1100, 480, 0.04), q: 0.8 });
      t += 0.075 + i * 0.026 + rnd() * 0.045;
    }
    noise(x, rnd, { at: t, seconds: 0.35, gain: 0.35, env: hit(0.12, 0.03), pass: 'high', cutoff: 2300 });
    return finish(drive(x, 1.3), 0.15);
  }),
  /** A fuel tank goes up: no crack like a shell's but a deep breath that catches, rolls and is gone. Then the drum comes down. */
  tankBlast: row(-13, 3, 4, 2, (rnd) => {
    const x = silence(2.1);
    noise(x, rnd, { seconds: 0.09, gain: 0.8, env: swell(0.09), pass: 'band', cutoff: 1500, q: 0.8 });
    tone(x, { at: 0.035, seconds: 1.1, hz: glide(190, 47, 0.09), gain: 1.1, env: hit(0.23, 0.02), bend: 0.6 });
    noise(x, rnd, { at: 0.03, seconds: 1.6, gain: 2.4, env: hit(0.21, 0.045), pass: 'band', cutoff: glide(900, 330, 0.25), q: 0.6 });
    // The fire rolls upward and tears.
    noise(x, rnd, { at: 0.08, seconds: 1.7, gain: 2, env: (t) => swell(1.7, 0.6)(t) * Math.exp(-t / 0.42) * (0.6 + 0.4 * Math.sin(t * 47 + 4 * Math.sin(t * 17))), pass: 'low', cutoff: glide(1500, 300, 0.4), q: 0.8 });
    drive(x, 1.8);
    for (const [t, hz] of [[0.02, 236], [0.92, 262], [1.06, 247]] as const) strike(x, rnd, t, hz, SHEET, 0.07, t > 0.5 ? 0.3 : 0.45);
    grains(x, rnd, { at: 0.25, seconds: 1.5, count: 45, low: 900, high: 3600, tau: 0.003, gain: 0.22, when: 1.4 });
    return finish(x, 0.3);
  }),
  /** Thrusters at work. Heard for up to forty seconds on end: so mostly low, broad, without a tone to it, and never quite the same for six seconds. */
  burn: loop(-25, 6, 1.4, (x, rnd) => {
    const s = x.length / RATE;
    noise(x, rnd, { seconds: s, gain: 1.5, env: (t) => 0.8 + 0.12 * Math.sin(t * 5.1 + Math.sin(t * 1.7)) + 0.08 * Math.sin(t * 13.7), pass: 'low', cutoff: (t) => 250 + 40 * Math.sin(t * 1.1), q: 0.7 });
    noise(x, rnd, { seconds: s, gain: 0.75, env: (t) => 0.75 + 0.25 * Math.sin(t * 7.3 + 2 * Math.sin(t * 2.3)), pass: 'band', cutoff: (t) => 560 + 90 * Math.sin(t * 0.9 + 1), q: 0.6 });
    // Small tears in the flame.
    grains(x, rnd, { seconds: s, count: 110, low: 300, high: 1100, tau: 0.006, gain: 0.2, when: 1 });
  }),
  /** Side jets at work: a soft hiss. */
  hiss: loop(-29, 3, 0.6, (x, rnd) => {
    const s = x.length / RATE;
    noise(x, rnd, { seconds: s, gain: 0.7, env: (t) => 0.85 + 0.15 * Math.sin(t * 9 + Math.sin(t * 4)), pass: 'band', cutoff: (t) => 2300 + 260 * Math.sin(t * 2.1), q: 0.7 });
    noise(x, rnd, { seconds: s, gain: 0.35, env: 1, pass: 'band', cutoff: 760, q: 0.8 });
  }),

  // ---------------------------------------------------------------------------------- missions of the campaign
  /** A cog is picked up: brass that rings, one step up, and a ratchet's click. */
  cog: row(-18, 3, 6, 2, (rnd) => {
    const x = silence(1.1);
    strike(x, rnd, 0, 1046, [1, 2.4, 3.9], 0.16, 0.7, 0.002);
    strike(x, rnd, 0.09, 1568, [1, 2.4, 3.9], 0.26, 0.8, 0.002);
    for (let i = 0; i < 3; i++) strike(x, rnd, 0.02 + i * 0.03, 2500, BAR.slice(0, 2), 0.006, 0.3);
    return finish(x, 0.25);
  }),
  /** A shell strikes a lamp that holds: glass that sings. */
  lampHit: row(-20, 2, 4, 2, (rnd) => {
    const x = silence(0.6);
    strike(x, rnd, 0, 2100, [1, 1.52, 2.31], 0.07, 0.8, 0.001);
    noise(x, rnd, { seconds: 0.05, gain: 0.5, env: hit(0.008), pass: 'high', cutoff: 2600 });
    return finish(x, 0.12);
  }),
  /** And one that does not: it bursts, and the pieces come down. */
  lampOut: row(-16.5, 3, 4, 3, (rnd) => {
    const x = silence(1.4);
    noise(x, rnd, { seconds: 0.3, gain: 1, env: hit(0.035, 0.001), pass: 'high', cutoff: 2200 });
    tone(x, { seconds: 0.25, hz: glide(420, 90, 0.05), gain: 0.5, env: hit(0.05, 0.002), bend: 0.3 });
    for (let i = 0; i < 12; i++) strike(x, rnd, 0.04 + rnd() * rnd() * 0.8, between(rnd, 2300, 5200), [1, 1.61], 0.03, 0.12 + rnd() * 0.22, 0.001);
    return finish(x, 0.3);
  }),
  /** A mine's lid, a moment before the bang fills everything. */
  mine: row(-17, 2, 4, 2, (rnd) => {
    const x = silence(0.5);
    strike(x, rnd, 0, 1700, BAR.slice(0, 3), 0.02, 0.9);
    strike(x, rnd, 0.03, 640, SHEET, 0.07, 0.8);
    return finish(x, 0.1);
  }),
  /** A can of fuel: the cap, and a few gulps. */
  can: row(-19, 2, 6, 2, (rnd) => {
    const x = silence(0.9);
    strike(x, rnd, 0, 820, SHEET.slice(0, 3), 0.03, 0.6);
    for (let i = 0; i < 4; i++) tone(x, { at: 0.1 + i * 0.13, seconds: 0.12, hz: glide(210 + i * 45, 340 + i * 60, 0.05), gain: 0.7 - i * 0.1, env: hit(0.045, 0.012), bend: 0.2 });
    noise(x, rnd, { at: 0.08, seconds: 0.5, gain: 0.4, env: hit(0.2, 0.05), pass: 'band', cutoff: 700, q: 0.8 });
    return finish(x, 0.15);
  }),
} satisfies Record<string, SoundRow>;

export type SoundId = keyof typeof ROWS;
export const SOUND_IDS = Object.keys(ROWS) as SoundId[];
export const SOUNDS: readonly SoundRow[] = SOUND_IDS.map((id) => ROWS[id]);
/** Number of each sound, for lists by number. */
export const SOUND: Readonly<Record<SoundId, number>> = Object.fromEntries(SOUND_IDS.map((id, i) => [id, i])) as Record<SoundId, number>;

/** What has a volume of its own in the settings, below the one over everything. */
export type Kind = Exclude<SoundGroup, 'all'>;
export const KINDS: readonly Kind[] = ['battle', 'engines', 'ui', 'wind'];
/**
 * Which volume each sound follows. `engines` is all that a rig does by itself; `battle` is what happens to it and around it, also how it comes down on the
 * ground and the roar of the ruin; `wind` is the one while planning, which goes on softly in a battle. (A test checks that every sound is in here once.)
 */
export const MEMBERS: Readonly<Record<Kind, readonly SoundId[]>> = {
  battle: [
    'scatter', 'cannon', 'mortar', 'drill', 'cluster', 'emp', 'rail', 'charge', 'howitzer', 'surge', 'split', 'flak', 'airburst', 'boomSmall', 'boomMid', 'boomBig', 'pulse',
    'dirt', 'spat', 'groundFall', 'crumble', 'stones', 'hitTimber', 'hitSteel', 'hitStone', 'hitCable', 'hitPlate', 'hitReactive', 'reactiveSpent',
    'snapTimber', 'snapSteel', 'snapStone', 'snapCable', 'snapPlate', 'collapse', 'clatter', 'landLight', 'landHeavy', 'domeHit', 'domeOut', 'coreHit', 'coreBurn', 'coreOut', 'coreLost',
    'crate', 'thunder', 'storm', 'flood', 'tankBlast', 'cog', 'lampHit', 'lampOut', 'mine', 'can',
  ],
  engines: ['creakTimber', 'creakSteel', 'creakStone', 'creakCable', 'groan', 'jet', 'sideOn', 'legsOut', 'legsIn', 'engine', 'wheels', 'tracks', 'tilt', 'dome', 'burnOn', 'burnOff', 'sputter', 'burn', 'hiss'],
  ui: ['placeTimber', 'placeSteel', 'placeStone', 'placeCable', 'placePlate', 'placeReactive', 'remove', 'refused', 'part', 'order', 'ready', 'tick', 'round', 'out', 'win'],
  wind: ['wind'],
};
/** The same by the number of the sound. */
export const KIND_OF: readonly Kind[] = SOUND_IDS.map((id) => KINDS.find((k) => MEMBERS[k].includes(id)) ?? 'battle');

/** Whether it belongs to the interface: those are heard past everything that dampens a battle. */
export const isUi = (sound: number): boolean => sound >= SOUND.placeTimber && sound <= SOUND.win;

/** Makes one take of a sound at its proper loudness, never above full scale. */
export function bake(sound: number, take: number): Float32Array<ArrayBuffer> {
  const r = SOUNDS[sound]!;
  const x = r.make(rndFrom(sound * 977 + take * 131 + 7), take);
  const g = Math.min(10 ** ((r.db - loudness(x)) / 20), 0.98 / peak(x));
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i]! * g;
  return y;
}

/** The order of making: what a player can hear first comes first. */
export function bakeOrder(): { sound: number; take: number }[] {
  const jobs: { sound: number; take: number; at: number }[] = [];
  SOUNDS.forEach((r, sound) => { for (let take = 0; take < r.takes; take++) jobs.push({ sound, take, at: (isUi(sound) || sound === SOUND.wind ? 0 : 1000) + take * 200 + sound }); });
  return jobs.sort((a, b) => a.at - b.at).map(({ sound, take }) => ({ sound, take }));
}
