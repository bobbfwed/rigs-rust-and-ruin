// The part of tools/playpage.mjs that runs inside the page. It never plays by itself: it looks at the page's own battle, lets the simulated
// hands of tools/playmission decide, and asks for what they want to be done with keys, mouse or fingers (`__act`, answered by fingers.mjs).
// What comes of that goes through the page's own controls, or it does not happen.

import * as sim from '../../src/sim/index';
import * as phys from '../../src/sim/physics';
import * as terrain from '../../src/sim/terrain';
import { hash3, makeRng, rngFloat } from '../../src/sim/fixed';
import { gauges, gunNow, surgeOf } from '../../src/ui/game/pilot';
import { FOLDED, beamOps, bentBy, braced, flightWords, legsOf, mirrorKey, partOps, placeOn, placesOf, sits } from '../../src/ui/game/building';
import { comesDown, fallsHard } from '../../src/ui/game/flightSigns';
import { bodyOf, fly } from '../../src/ui/game/hopAim';
import { AIM_SECONDS, mouseAim } from '../../src/ui/game/liveAim';
import { isGuard, isWeapon } from '../../src/ui/game/timelineMath';
import { ringRadius } from '../../src/ui/game/ring';
import { hitTest } from '../../src/ui/game/hit';
import { exact } from '../../src/ui/campaign/goals';
import { makeBuilder, weigh } from '../playmission/build.mjs';
import { makeEyes, namesOf } from '../playmission/eyes.mjs';
import { SKILLS, makeHands } from '../playmission/hands.mjs';
import { makeMe } from '../playmission/me.mjs';
import { makeStory } from '../playmission/story.mjs';

const S = { sim, phys, terrain, hash3, makeRng, rngFloat, gauges, gunNow, surgeOf, beamOps, partOps, mirrorKey, braced, legsOf, sits, bentBy, FOLDED, flightWords, comesDown, fallsHard, fly, bodyOf, AIM_SECONDS, isGuard, isWeapon };
const game = () => window.__game, act = (a) => window.__act(JSON.stringify(a));

// --- building ---------------------------------------------------------------------------------------

/** A rig in words that can be compared: what it is made of, not which way the guns point. */
const inWords = (rig) => ({
  parts: rig.parts.map((p) => `${p.kind}@${p.at}`).sort(), beams: rig.beams.map((b) => `${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}:${b.mat}`).sort(),
  rest: [rig.credits, rig.gear ?? 'gyro', sim.tuned(rig, 'engine'), sim.tuned(rig, 'tread')].join(),
});
const facings = (rig) => new Map(rig.parts.filter((p) => isWeapon(p.kind)).map((p) => [p.at, p.facing]));

/** Every step of a solution's `build`, with what the rig has to be after it. */
export function stepsOf(id, solution) {
  const { b, result } = makeBuilder(S, sim.createMission(id)), steps = [];
  const names = ['beam', 'part', 'cut', 'unpart', 'split', 'tune', 'gear'];
  const spy = (to, mirror) => Object.fromEntries(names.filter((n) => n in to).map((n) => [n, (...a) => { const ok = to[n](...a); steps.push({ what: n, a, mirror, want: inWords(result().rig) }); return ok; }]));
  const own = Object.defineProperties({ ...spy(b, false), mirror: (fn) => b.mirror((m) => fn(spy(m, true))) }, { money: { get: () => b.money }, spent: { get: () => b.spent } });
  solution.build?.(own);
  const r = result();
  return { steps, refused: r.refused, facings: [...facings(r.rig)], says: weigh(S, sim.createMission(id), r.ops, r.rig).lines };
}
export const rigNow = () => inWords(game().ed.model.rig);
export const facingsNow = () => [...facings(game().ed.model.rig)];
/** What the tool says of the first rig before anything is built. */
export function firstRig(id) { const state = sim.createMission(id), { result } = makeBuilder(S, state), r = result(); return weigh(S, state, r.ops, r.rig).lines; }

/**
 * Where on the screen the hand has to go for a step, tried with the page's own rules for what lies under a finger. `far`: nothing there answers
 * as it should, one has to look from closer by. `off`: it lies outside the free part of the picture.
 */
export function spot(what, a, touch) {
  const { ed, pic } = game(), cam = pic.r.camera, rig = ed.rig, build = ed.closeUp;
  const at = (x, y) => [cam.toScreenX(rig.x + x * 10), cam.toScreenY(rig.y + y * 10)];
  const free = ([x, y]) => x > 3 && y > 3 && x < innerWidth - 3 && y < innerHeight - 3 && document.elementFromPoint(x, y) === pic.canvas;
  const under = ([x, y]) => hitTest(rig, cam, x, y, touch, build);
  if (what === 'cut') {
    const k0 = sim.jointKey(a[0], a[1]), k1 = sim.jointKey(a[2], a[3]);
    let off = true;
    // (From its middle outward: there may be another beam or a part over it.)
    for (const u of [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7]) {
      const q = at(a[0] + (a[2] - a[0]) * u, a[1] + (a[3] - a[1]) * u), h = under(q);
      if (!free(q)) continue;
      off = false;
      if (h.t === 'beam' && Math.min(h.a, h.b) === Math.min(k0, k1) && Math.max(h.a, h.b) === Math.max(k0, k1)) return { at: q };
    }
    return off ? { off } : { far: true };
  }
  const q = at(a[0], a[1]), k = sim.jointKey(a[0], a[1]);
  if (!free(q)) return { off: true };
  // The free end of a beam: any point of the grid.
  if (what === 'end') return { at: q };
  const h = under(q);
  if ((h.t === 'joint' || h.t === 'part') && h.k === k) return { at: q, full: rig.parts.some((p) => p.at === k) };
  const beam = h.t === 'beam' && what !== 'unpart' ? rig.beams.find((b) => b.a === h.a && b.b === h.b) : null;
  return beam && placeOn(rig, cam, placesOf(rig), beam, q[0], q[1], touch).k === k ? { at: q, middle: true } : { far: true };
}
/** Which point of the grid the beam or the part in the hand would go to now. */
export const inHand = () => { const t = game().ed.tag; return t ? t.at : null; };
export const key = (x, y) => sim.jointKey(x, y);

// --- playing -----------------------------------------------------------------------------------------

/** The middle of a control, and whether a finger there reaches it. */
function control(selector) {
  const e = document.querySelector(selector), r = e?.getBoundingClientRect();
  if (!r?.width) return null;
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  return { at: [x, y], free: e.contains(document.elementFromPoint(x, y)) };
}
/** After a button has been pressed the page needs a moment; for so long what was asked for counts as done. */
const TAKES = 400;
/** The clock on the page is read this often, in ticks. */
const CLOCK_EVERY = 90;

/**
 * Gets ready to play the next battle, from its first moment on. `less`: ms taken off the time from seeing to acting, for what the way through
 * the browser costs. Everything there is to say later stands in `window.__told`.
 */
export function playNext(id, solution, { seed, touch, skill = 'average', less = 0 }) {
  const before = game().battle, how = { ...SKILLS[skill], delay: SKILLS[skill].delay - less };
  const told = window.__told = { begun: false, over: false, error: null, result: null, ticks: 0, frames: 0, ms: 0, late: [], clock: 0, clocks: 0, covered: 0, unreachable: {}, lines: () => [] };
  const wait = () => {
    if (window.__told !== told) return;
    const c = game().battle;
    // (A mission waits for its player's first move. The solutions count their seconds from the start, so that is made here.)
    if (c && c !== before) window.__app.firstMove();
    if (c && c !== before && c.tick >= 1 && !c.done && game().pilot.mode !== 'none') begin(c); else requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);

  function begin(c) {
    const real = game().pilot, shots = [], now = () => (c.tick * 1000) / 60, def = sim.missionById(id);
    let want = null, sent = null;
    const pressed = {}, waits = [];
    /** Presses a button of the page, or its key. */
    const press = (what, selector, k) => {
      if (real.mode === 'none') return;
      const at = touch ? control(selector) : null;
      if (touch && !at?.free) told.unreachable[what] = (told.unreachable[what] ?? 0) + 1;
      if (!touch || at) act({ press: k, at: at?.at, free: at?.free, selector });
    };
    /** A switch: pressed only if it does not stand like that already, or is on its way there. */
    const turn = (what, is, on, selector, k) => { const p = pressed[what], stands = p && performance.now() - p.t < TAKES ? p.on : is; if (stands !== on) { pressed[what] = { on, t: performance.now() }; press(what, selector, k); } };
    const same = (a, b) => a.length === b.length && a.every((q, i) => q === b[i]);
    const does = {
      hold(what, on) {
        // (The Core is lost: there are no buttons any more. What was held can still be let go.)
        if (on && real.mode === 'none') return;
        waits.push({ what, on, tick: c.tick, t: performance.now() });
        const at = !touch ? null : what === 'left' || what === 'right' ? control('.pilot-stick span') : control(`[data-hold="${what}"]`);
        if (touch && on && !at?.free) told.unreachable[what] = (told.unreachable[what] ?? 0) + 1;
        // (With the mouse on a button of the page a click would press that: then Space fires.)
        const clear = touch || (sent !== null && document.elementFromPoint(...sent) === game().pic.canvas);
        if (!clear && on && what === 'fire') told.covered++;
        act({ hold: what, on, at: at?.at, free: at?.free, selector: `[data-hold="${what}"]`, space: !clear });
      },
      level: () => real.gear === 'legs' && press('level', '[data-do="level"]', 't'),
      setAuto: (on) => turn('auto', real.auto, on, '[data-do="auto"]', 'g'),
      setGuards: (_c, _seat, on) => turn('guards', real.guards, on, '[data-do="guards"]', 'f'),
      twice: (what) => press(what, `[data-do="${what}"]`, what === 'eject' ? 'x' : 'c'),
      pick(_c, _seat, gun) {
        const guns = c.rigs[0].parts.filter((p) => isWeapon(p.kind)), n = guns.findIndex((p) => p.at === gun);
        if (gun === null ? !real.allGuns : !same(real.guns, [gun])) press('gun', gun === null ? '[data-do="all-guns"]' : `[data-do="gun-${gun}"]`, String(n + 1));
      },
    };
    // What the hands take for the pilot: they see the real one, but whatever they do goes out as input.
    const pilot = new Proxy({}, {
      get(_, k) { if (k in does) return does[k]; const v = real[k]; return typeof v === 'function' ? v.bind(real) : v; },
      set(_, k, v) { if (k !== 'aim') throw new Error(`the hands set ${String(k)}, and there is no control for that`); want = v; return true; },
    });
    const story = makeStory(S, c, pilot, namesOf(def), shots), say = (t) => story.say(t);
    const hands = makeHands(S, pilot, how, makeRng(hash3(seed, 77, 5)), now, say), eyes = makeEyes(S, c, pilot, how.delay, shots);
    eyes.push();
    const { me, check } = makeMe(S, c, pilot, eyes, hands, how, say, () => {}, (t) => story.aimAt(t)), task = solution.play(me);
    let ended = false, last = c.tick;
    Object.assign(told, { begun: true, from: c.tick, t0: performance.now(), lines: () => story.lines().map((l) => `${(l.tick / 60).toFixed(1).padStart(6)}  ${l.text}`) });
    // What the page's own pilot tells the battle is overheard for the story: hops, Level, the beam.
    const app = window.__app, live = app.live;
    const asked = [];
    app.live = (a) => { story.act(a); asked.push({ act: JSON.stringify(a), tick: c.tick }); live.call(app, a); };
    // (The try begins with Auto on, as the first one did: somebody who switched it off switches it on again.)
    if (!real.auto) does.setAuto(null, null, true);

    /** The mouse goes to where the arrow gets the angle and the power that are wanted, or the thumb on the ring. */
    function point() {
      if (!want || real.mode !== 'rig') return;
      const W = innerWidth, H = innerHeight, a = (want.angle * Math.PI) / 180;
      let q;
      if (touch) {
        const r = document.querySelector('.pilot-pad').getBoundingClientRect(), d = ringRadius(want.power);
        if (!r.width) return;
        q = [r.x + r.width / 2 + Math.cos(a) * d, r.y + r.height / 2 - Math.sin(a) * d];
      } else {
        const j = c.world.rigCore[c.rigOf[0]], g = real.lead === undefined ? { x: c.world.jx[j], y: c.world.jy[j] } : gunNow(c, 0, real.lead, real.aim.angle), k = game().pic.r.camera;
        if (!g) return;
        const x = (g.x - k.x) * k.k + W / 2, y = (g.y - k.y) * k.k + H / 2;
        let lo = 9, hi = 2000;
        for (let i = 0; i < 24; i++) { const d = (lo + hi) / 2, m = mouseAim(x, y, x + Math.cos(a) * d, y - Math.sin(a) * d, W, H); if (m.power < want.power) lo = d; else hi = d; }
        q = [Math.max(1, Math.min(W - 2, x + Math.cos(a) * hi)), Math.max(1, Math.min(H - 2, y - Math.sin(a) * hi))];
      }
      if (!sent || Math.hypot(q[0] - sent[0], q[1] - sent[1]) > 0.4) { sent = q; act({ aim: q }); }
    }
    /** The clocks over the picture (time left, time to hold out, time for a challenge) against that of the battle: seconds they are off by at most. */
    function clocks() {
      const compare = (selector, ticks) => {
        const m = /(\d+):(\d\d)/.exec(document.querySelector(selector)?.textContent ?? '');
        if (!m) return;
        told.clocks++;
        told.clock = Math.max(told.clock, Math.abs(Number(m[1]) * 60 + Number(m[2]) - Math.ceil(Math.max(0, ticks - c.tick) / 60)));
      };
      compare('[data-clock]', sim.combatTicks(c.before));
      if (def.goal.t === 'survive') compare('[data-goal="goal"]', def.goal.secs * 60);
      def.cogs.forEach((q, n) => { if (q.t === 'time') compare(`[data-goal="c${n + 1}"]`, q.secs * 60); });
    }
    function frame() {
      if (window.__told !== told) return;
      told.frames++;
      for (let i = 0; i < waits.length; i++) if (real.mode === 'none') waits.splice(i--, 1); else if (real.held.has(waits[i].what) === waits[i].on) { const q = waits[i], ms = performance.now() - q.t; if (!told.late.some((o) => o >= ms)) told.latest = `${q.what} ${q.on ? 'down' : 'up'} at ${(q.tick / 60).toFixed(1)} s`; told.late.push(ms); waits.splice(i--, 1); }
      for (; last < c.tick; last++) {
        told.ticks++;
        if (!ended) { try { if (task.next().done) ended = true; } catch (e) { told.error = e.stack; ended = true; hands.letGo(); } check(); }
        hands.tick(); eyes.push(); story.tick();
        if (last % CLOCK_EVERY === 0 && c.mission.endAt < 0) clocks();
      }
      if (c.done || game().battle !== c || game().summary) {
        app.live = live;
        const r = sim.missionResult(c);
        // How many ticks later than it was said each act counted in the battle: that way through the page is not in `late`.
        const counted = c.live.filter((q) => q.seat === 0).map((q) => ({ act: JSON.stringify(q.act), tick: q.tick })), lag = [];
        for (const q of counted) { const i = asked.findIndex((o) => o.act === q.act && o.tick <= q.tick); if (i >= 0) { lag.push(q.tick - asked[i].tick); asked.splice(0, i + 1); } }
        told.lag = lag;
        Object.assign(told, { over: true, ms: performance.now() - told.t0, result: { ...r, time: exact(r.ticks) }, never: waits.filter((q) => performance.now() - q.t > 500).map((q) => `${q.what} ${q.on ? 'down' : 'up'}`) });
        act({ end: true });
        return;
      }
      point();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
}
