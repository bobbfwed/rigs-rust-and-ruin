// The hands of a person: whatever a try asks for goes through here, and comes out late, a little off, and no faster than fingers are.
// They end at the game's own `Pilot` (src/ui/game/pilot.ts), as the keys and the mouse do.

/**
 * What a hand can do. `delay`: from seeing to acting, ms (used by the eyes). `jitter`: a key goes down or up by up to so many ms later than meant.
 * `rate`: changes of keys within any second. `deg`, `power`: how far off the aim lands after a big swing (one sigma). `swing`: seconds for one of 90
 * degrees. `guess`: error of the first estimate of a distance for a shot. `feel`: how far off the feeling for the own rig is in flight. `lapse`: how
 * often, of all looks while flying, the hand goes on with what it did for a moment too long.
 */
export const SKILLS = {
  casual: { delay: 330, jitter: 100, rate: 5, deg: 3.5, power: 6, swing: 0.45, guess: 0.12, feel: 0.22, lapse: 0.14 },
  average: { delay: 250, jitter: 70, rate: 6, deg: 2.5, power: 4, swing: 0.35, guess: 0.08, feel: 0.14, lapse: 0.09 },
  good: { delay: 210, jitter: 45, rate: 6, deg: 1.7, power: 2.5, swing: 0.3, guess: 0.05, feel: 0.08, lapse: 0.03 },
};

/** Names of the keys, as a try writes them, and as the game calls what they hold. */
const KEYS = { left: 'left', right: 'right', up: 'jump', leanl: 'leanl', leanr: 'leanr', brace: 'brace', fire: 'fire' };
/** Of these no more than two at once: one hand, or one thumb. */
const STEERS = new Set(['left', 'right', 'up', 'leanl', 'leanr', 'brace']);
const FINGERS = 2;
/** A key is down, or up, for at least so many ms. A press that finds no finger free is dropped after a while. */
const LEAST = 50, WAITS = 300;
/** After a swing the aim still settles for so many ms; and this near an aim counts as the same. */
const SETTLES = 150, SAME_DEG = 0.75, SAME_POWER = 0.75;
/** So far off one sees that the arrow is not where it was meant to be. */
const SEEN_DEG = 2, SEEN_POWER = 1.5;
/** Even the smallest correction is off by this share of the error of a big swing. */
const LEAST_ERROR = 0.25;

const turn = (from, to) => ((((to - from + 180) % 360) + 360) % 360) - 180;

export function makeHands(S, pilot, skill, rng, now, note) {
  const random = () => S.rngFloat(rng);
  const gauss = () => { let n = 0; for (let i = 0; i < 12; i++) n += random(); return Math.max(-2.5, Math.min(2.5, n - 6)); };
  /** What is still to be done, in order: { key, on } or { act }, meant at `said`, and not before `at`. */
  const todo = [];
  const down = new Set(), asked = new Map(), last = new Map();
  let done = [], told = 0;
  /** When the key that burns or hops went down and up lately: one knows what one has just done. */
  const ups = [];

  function queue(entry) { todo.push({ ...entry, said: now(), at: now() + random() * skill.jitter }); }

  function key(name, on) {
    if (!(name in KEYS)) throw new Error(`There is no key "${name}". Keys: ${Object.keys(KEYS).join(', ')}.`);
    if ((asked.get(name) ?? false) === on) return;
    asked.set(name, on);
    // Changed the mind before the finger got to it, because there was too much to do, or within the same moment: then it never happens.
    const i = todo.findLastIndex((e) => e.key === name);
    if (i >= 0 && todo[i].on !== on && (todo[i].at < now() - 34 || todo[i].said === now())) { todo.splice(i, 1); return; }
    queue({ key: name, on });
  }

  /** What the fingers get done in this moment. */
  function fingers() {
    const t = now(), waits = new Set();
    for (let i = 0; i < todo.length; i++) {
      const e = todo[i], id = e.key ?? 'button';
      if (e.at > t || waits.has(id) || t - (last.get(id) ?? -1e9) < LEAST) { waits.add(id); continue; }
      done = done.filter((q) => q > t - 1000);
      if (done.length >= skill.rate) { if (t - e.at > 400 && t - told > 5000) { told = t; note('your fingers cannot keep up: too many key changes at once'); } break; }
      if (e.on && STEERS.has(e.key)) {
        const held = [...down].filter((k) => STEERS.has(k));
        if (held.length >= FINGERS) {
          if (held.some((k) => todo.some((q) => q.key === k && !q.on)) || t - e.at < WAITS) { waits.add(id); continue; }
          todo.splice(i--, 1);
          asked.set(e.key, false);
          note(`no finger free for ${e.key}: ${held.join(' and ')} are down`);
          continue;
        }
      }
      todo.splice(i--, 1);
      done.push(t);
      last.set(id, t);
      if (e.act) { e.act(); continue; }
      if (e.on) down.add(e.key); else down.delete(e.key);
      if (e.key === 'up') { ups.push([t, e.on]); if (ups.length > 40) ups.shift(); }
      pilot.hold(KEYS[e.key], e.on, 'hand');
    }
  }

  // --- the aim ---
  let move = null, next = null, wanted = null;
  function aim(angle, power) {
    if (!Number.isFinite(angle) || !Number.isFinite(power)) throw new Error(`aim(${angle}, ${power}): an angle in degrees and a power from 10 to 100 are needed.`);
    const to = { angle: ((angle % 360) + 360) % 360, power: Math.max(10, Math.min(100, power)) };
    // (Told the same again it stays where it is, unless one sees that it is off; and a hand on its way first gets there.)
    const same = wanted && Math.abs(turn(wanted.angle, to.angle)) < SAME_DEG && Math.abs(wanted.power - to.power) < SAME_POWER;
    if (same && (move || next || (Math.abs(turn(pilot.aim.angle, to.angle)) < SEEN_DEG && Math.abs(pilot.aim.power - to.power) < SEEN_POWER))) return;
    wanted = to;
    next = to;
  }
  function begin(to) {
    const from = { ...pilot.aim }, da = turn(from.angle, to.angle), dp = to.power - from.power;
    const far = Math.max(Math.abs(da) / 45, Math.abs(dp) / 30), off = Math.max(LEAST_ERROR, Math.min(1, far));
    const span = (0.1 + (skill.swing - 0.1) * Math.sqrt(Math.max(Math.abs(da) / 90, Math.abs(dp) / 60))) * 1000;
    move = { from, da: da + gauss() * skill.deg * off, dp: dp + gauss() * skill.power * off, t0: now() + random() * skill.jitter, span, shake: gauss() * 0.06 };
  }
  function arm() {
    const t = now();
    if (next && (!move || t >= move.t0 + move.span)) { begin(next); next = null; }
    if (!move || t < move.t0) return;
    const u = Math.min(1, (t - move.t0) / move.span), s = u * u * (3 - 2 * u), rest = Math.max(0, 1 - Math.max(0, t - move.t0 - move.span) / SETTLES);
    const f = s + (u >= 1 ? move.shake * rest : 0);
    pilot.aim = { angle: (((move.from.angle + move.da * f) % 360) + 360) % 360, power: Math.max(10, Math.min(100, move.from.power + move.dp * f)) };
    if (u >= 1 && rest === 0) move = null;
  }

  return {
    key, aim, gauss, random,
    /** Presses a button once. */
    button: (act) => queue({ act }),
    isDown: (name) => down.has(name),
    /** When it last went down or up, ms. */
    movedAt: (name) => last.get(name) ?? -1e9,
    /** For how many of the last `secs` seconds the key "up" was down. */
    upFor(secs) {
      const t = now(), from = t - secs * 1000;
      let sum = 0, on = false, since = from;
      for (const [at, is] of ups) { if (at <= from) { on = is; continue; } if (on) sum += at - since; on = is; since = at; }
      return (sum + (on ? t - since : 0)) / 1000;
    },
    asked: (name) => asked.get(name) === true,
    /** The arrow at the gun: its number for the power is there to be read, the angle is seen. */
    get arrow() { return { angle: (Math.round(pilot.aim.angle / 2) * 2) % 360, power: Math.round(pilot.aim.power), steady: move === null && next === null }; },
    letGo() { for (const k of Object.keys(KEYS)) key(k, false); },
    tick() { arm(); fingers(); },
  };
}
