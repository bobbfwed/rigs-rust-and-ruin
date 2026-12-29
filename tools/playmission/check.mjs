// Measures the hands from outside: by the keys that really go down in the game's Pilot, by the acts it sends to the battle, and by where the arrow is
// at every tick. The programs in here ask for far more than a person can do. And it measures how well those hands fly.

import { SKILLS } from './hands.mjs';
import { buildTry, playTry } from './try.mjs';

let made = 0;
/** Flat ground at y = 800, and what the test wants above it. */
function field(S, more = {}, pieces = []) {
  const id = `check-${++made}`;
  S.sim.addMission({
    id, title: 'Check', hint: '-', map: { w: 2600, h: 1000, pieces: [S.slab(S.sim.DIRT, 0, 2600, 800, 200), S.slab(S.sim.ANCHOR, 0, 2600, 980, 20), ...pieces] },
    seed: 3, wind: 0, light: 1, start: { x: 400, y: 740 }, rig: 'starter', money: 2000, mats: ['timber', 'steel'], parts: ['wheel', 'thruster', 'tank', 'cannon'], secs: 40, foes: [], things: [],
    goal: { t: 'reach', zone: { x: 2500, y: 0, w: 90, h: 90 } }, cogs: [{ t: 'time', secs: 10 }, { t: 'money', most: 100 }, { t: 'time', secs: 15 }], ...more,
  });
  return S.sim.createMission(id);
}
const LEDGE = { x: 1000, y: 500, wide: 200 };
const RIGS = {
  'cart, 1 thruster': { rig: 'bare', build: (b) => { b.mirror((m) => m.part(2, 2, 'wheel')); b.part(0, 2, 'thruster'); b.part(0, -2, 'tank'); } },
  'starter, 2 thrusters': { rig: 'starter', build: (b) => { b.mirror((m) => { m.part(2, 0, 'thruster'); m.part(2, -2, 'tank'); }); } },
};

/** One part of the work, for one pair of hands. */
export function checkHands(S, { part, skill, seed, rig }) {
  const keys = [], acts = [], aims = [], places = [], seen = [], out = {};
  const spy = (what, at, a, b) => {
    if (what === 'key') keys.push([at, a, b]);
    if (what === 'act') acts.push([at, a]);
    if (what === 'tick') { const w = a.c.world; places.push(w.jx[w.rigCore[a.c.rigOf[0]]]); aims.push({ ...a.pilot.aim }); seen.push(a.me.see().me.x); }
  };
  const play = (state, fn, build = () => {}) => playTry(S, state, buildTry(S, state, build).ops, fn, { skill, seed, spy });

  if (part === 'keys') {
    // Every key, every tick, in every order.
    const names = ['left', 'right', 'up', 'leanl', 'leanr', 'brace', 'fire'];
    play(field(S, { secs: 15 }), function* (me) { for (let i = 0; ; i++) { const k = names[(i * 5) % 7]; if (i % 3) me.hold(k); else me.release(k); if (i % 40 === 0) me.hold(...names); yield; } });
    const down = new Set(), since = new Map();
    out.rate = 0; out.fingers = 0; out.shortest = Infinity;
    for (const [i, [t, k, on]] of keys.entries()) {
      out.rate = Math.max(out.rate, keys.slice(i).filter(([u]) => u < t + 1000 - 1e-6).length);
      if (since.has(k)) out.shortest = Math.min(out.shortest, t - since.get(k));
      since.set(k, t);
      if (on) down.add(k); else down.delete(k);
      out.fingers = Math.max(out.fingers, [...down].filter((q) => q !== 'fire').length);
    }
    // (What the battle is told: the lean of a key grows by itself, so its steps are no presses.)
    const told = acts.filter(([, a]) => ['drive', 'brace', 'burn', 'hop'].includes(a.t));
    out.acts = Math.max(0, ...told.map(([t], i) => told.slice(i).filter(([u]) => u < t + 60).length));
  }
  if (part === 'reaction') {
    // Lets go as soon as it sees that it is past x = 700.
    play(field(S, { secs: 10 }), function* (me) { me.hold('right'); yield* me.until((v) => v.me.x >= 700); me.release('right'); });
    const crossed = places.findIndex((x) => x >= 695) + 1, let_ = keys.find(([, k, on]) => k === 'right' && !on)[0];
    out.reaction = let_ - (crossed * 1000) / 60;
    out.start = keys[0][0];
    // And at every tick, what is seen is where it was that long ago.
    const back = Math.round((SKILLS[skill].delay * 60) / 1000);
    out.late = seen.slice(back).every((x, i) => Math.abs(x - places[i]) <= 5.001);
  }
  if (part === 'aim') {
    // Big swings with all the time in the world; small corrections; and one that asks for another aim at every tick.
    const big = [], small = [], marks = [];
    play(field(S, { secs: 40 }), function* (me) {
      for (let i = 0; i < 24; i++) { const to = i % 2 ? [40, 40] : [130, 90]; me.aim(...to); marks.push([seen.length, to]); yield* me.wait(0.8); big.push([...to, aims.at(-1)]); }
      for (let i = 0; i < 20; i++) { const to = i % 2 ? [40, 40] : [46, 44]; me.aim(...to); yield* me.wait(0.6); if (i) small.push([...to, aims.at(-1)]); }
      for (let i = 0; ; i++) { me.aim((i * 97) % 180, 10 + ((i * 31) % 90)); yield; }
    });
    const turn = (a, b) => ((((b - a + 180) % 360) + 360) % 360) - 180;
    out.fastest = 0;
    for (let i = 6; i < aims.length; i++) out.fastest = Math.max(out.fastest, Math.abs(turn(aims[i - 6].angle, aims[i].angle)) * 10);
    out.swing = marks.map(([n, [a]]) => { let i = n; while (i < aims.length && Math.abs(turn(aims[i].angle, a)) > 8) i++; return ((i - n) * 1000) / 60; });
    out.big = big.map(([a, p, q]) => [turn(a, q.angle), q.power - p]); out.small = small.map(([a, p, q]) => [turn(a, q.angle), q.power - p]);
  }
  if (part === 'fly') {
    const { x, y, wide } = LEDGE, r = RIGS[rig], state = field(S, { rig: r.rig }, [S.slab(S.sim.ROCK, x - wide / 2, x + wide / 2, y, 30)]);
    let at = 0, stands = false;
    playTry(S, state, buildTry(S, state, r.build).ops, function* (me) {
      yield* me.wait(0.5);
      yield* me.flyTo(x, y - 110);
      yield* me.land({ x });
      at = me.see().t;
      yield* me.wait(1.5);
      const v = me.see();
      stands = v.me.onGround && Math.abs(v.me.lean) < 45 && Math.abs(v.me.x - x) < wide / 2 + 15 && Math.abs(v.me.bottom - y) < 25;
      me.giveUp();
    }, { skill, seed, spy });
    Object.assign(out, { stands, secs: at });
  }
  return out;
}

const spread = (list) => Math.sqrt(list.reduce((n, x) => n + x * x, 0) / Math.max(1, list.length));

/** Does it all, on several cores, and says what holds. */
export async function report(team, skill) {
  const how = SKILLS[skill], lines = [`Hands: ${skill}`];
  let faults = 0;
  const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1), all = (part, n, more = {}) => Promise.all(seeds(n).map((seed) => team.ask('hands', { part, skill, seed, ...more })));
  const say = (ok, text) => { if (!ok) faults++; lines.push(`  ${ok ? 'holds' : 'FAILS'}  ${text}`); };
  const [keys, late, aim] = await Promise.all([all('keys', 10), all('reaction', 40), all('aim', 10)]);
  const most = (list) => Math.max(...list), least = (list) => Math.min(...list);
  say(most(keys.map((k) => k.rate)) <= how.rate, `at most ${how.rate} changes of keys within any second: measured ${most(keys.map((k) => k.rate))}; acts of those keys told to the battle: ${most(keys.map((k) => k.acts))}`);
  say(most(keys.map((k) => k.fingers)) <= 2, `at most 2 steering keys down at once: measured ${most(keys.map((k) => k.fingers))}`);
  say(least(keys.map((k) => k.shortest)) >= 45, `a key stays down or up for a moment: shortest ${Math.round(least(keys.map((k) => k.shortest)))} ms`);
  say(late.every((r) => r.late), `what is seen is the world of ${how.delay} ms ago, at every tick`);
  const r = late.map((q) => q.reaction);
  say(least(r) >= how.delay - 20, `from what happens to the key: ${Math.round(least(r))} to ${Math.round(most(r))} ms`);
  const s = late.map((q) => q.start);
  say(least(s) >= 0 && most(s) <= how.jitter + 17 && most(s) - least(s) > how.jitter / 2, `a key goes down later than meant by ${Math.round(least(s))} to ${Math.round(most(s))} ms (limit ${how.jitter}, in ticks of 17)`);
  const swings = aim.flatMap((q) => q.swing), big = aim.flatMap((q) => q.big), small = aim.flatMap((q) => q.small);
  say(least(swings) >= 200, `a swing of 90 degrees takes ${Math.round(least(swings))} to ${Math.round(most(swings))} ms`);
  say(most(aim.map((q) => q.fastest)) <= 900, `the arrow never turns faster than ${Math.round(most(aim.map((q) => q.fastest)))} degrees a second, whatever is asked`);
  const e = [spread(big.map((q) => q[0])), spread(big.map((q) => q[1])), spread(small.map((q) => q[0])), spread(small.map((q) => q[1]))];
  say(e[0] > how.deg * 0.8 && e[0] < how.deg * 1.2 && e[1] > how.power * 0.75, `after a big swing the aim is off by ${e[0].toFixed(1)} degrees and ${e[1].toFixed(1)} of power (one sigma)`);
  say(e[2] < e[0] && e[2] > 0.3, `after a small correction by ${e[2].toFixed(1)} degrees and ${e[3].toFixed(1)}`);
  lines.push(`Flying onto a ledge ${LEDGE.wide} wide, 300 up and 600 away (flyTo, then land), 40 pairs of hands each:`);
  for (const rig of Object.keys(RIGS)) {
    const list = await all('fly', 40, { rig }), n = list.filter((q) => q.stands).length;
    lines.push(`  ${rig}: ${Math.round((n / list.length) * 100)}% stand on it, after ${(list.reduce((a, q) => a + q.secs, 0) / list.length).toFixed(1)} s`);
  }
  return { lines, faults };
}
