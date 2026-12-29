// What a try calls: `me`. The keys and the aim go through the hands (hands.mjs), what it knows comes from the eyes (eyes.mjs). The helpers below
// (driving to a place, flying, aiming at something) are written with nothing but those two, and are about as good as somebody with some practice.

const sleep = (secs) => Math.max(0, Math.round(secs * 60));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const RAD = Math.PI / 180;

/** `mark`: is told what the next shots are meant for: a name, a place, or null. */
export function makeMe(S, c, pilot, eyes, hands, skill, note, end, mark = () => {}) {
  const { sim } = S;
  const G = sim.GRAVITY, delay = skill.delay / 1000;
  const see = eyes.see, seat = 0;
  /** How this hand takes its own rig to be today: a little stronger or weaker, sooner or later than it is. */
  const feel = () => 1 + hands.gauss() * skill.feel;
  const feels = { push: feel(), stop: feel(), late: clamp(0.85 * feel(), 0.4, 1.1) };

  function* wait(secs) { for (let n = sleep(secs); n > 0; n--) yield; }
  function* pass(ticks) { for (let n = ticks; n > 0; n--) yield; }
  function* until(cond, secs = 30) {
    for (let n = sleep(secs); ; n--) { if (cond(see())) return true; if (n <= 0) return false; yield; }
  }
  const hold = (...keys) => { if (keys.flat().includes('up')) landed = false; for (const k of keys.flat()) hands.key(k, true); };
  const release = (...keys) => { if (keys.length === 0) hands.letGo(); else for (const k of keys.flat()) hands.key(k, false); };
  function* tap(key, secs = 0.1) { hold(key); yield* wait(Math.max(0.05, secs)); release(key); yield* wait(0.05); }
  /** One of two opposite keys, or neither. */
  const lever = (minus, plus, dir) => { hands.key(minus, dir < 0); hands.key(plus, dir > 0); };

  // --- on the ground ---------------------------------------------------------------------------------

  /** Charges a hop and lets go: 45 at a touch, 100 after 0.9 seconds. With left or right held it goes that way. */
  function* hop(power = 100) {
    hold('up');
    yield* wait(clamp((power - 45) / 55, 0.06, 1) * 0.9 + (power >= 100 ? 0.05 : 0));
    release('up');
    yield* wait(0.1);
  }
  /** A place in every form: (x, y, { ... }), ({ x, y }, { ... }), ({ x, y, ... }). With `count` 1 only x is needed. */
  function placeOf(args, count) {
    const [first] = args, plain = typeof first === 'number', all = { ...(plain ? { x: first, ...(count > 1 ? { y: args[1] } : {}) } : first), ...args[plain ? count : 1] };
    for (const k of count > 1 ? ['x', 'y'] : ['x']) if (!Number.isFinite(all[k]) && !(count === 0 && (all.x === undefined || all.x === null))) throw new Error(`a place needs numbers, and ${k} is ${all[k]}`);
    return all;
  }
  function* driveTo(...where) {
    const { x, secs = 20, near = 25, hops = true } = placeOf(where, 1);
    let tries = 0;
    for (let n = sleep(secs); n > 0; n--) {
      const { me } = see(), dx = x - me.x, dir = Math.sign(dx);
      // (It rolls on for a moment after the key is let go, and one sees it late.)
      const rolls = Math.max(0, me.vx * dir) * (delay + 0.2) * feels.stop;
      const go = Math.abs(dx) > near && Math.abs(dx) - rolls > near * 0.4 ? dir : 0;
      lever('left', 'right', go);
      if (Math.abs(dx) <= near && Math.abs(me.vx) <= 20) { lever('left', 'right', 0); return true; }
      if (me.stuck && go !== 0) {
        if (!hops || me.flies || tries++ >= 3) { release('left', 'right'); return false; }
        yield* hop(100);
        yield* wait(1.2);
        n -= 130;
      }
      yield;
    }
    release('left', 'right');
    return false;
  }

  // --- in the air -----------------------------------------------------------------------------------

  /** How strongly its thrusters push, as somebody knows who has flown it: the speed they add in a second beyond what gravity takes. */
  const lifts = () => { const f = sim.flightOf(c.rigs[seat]); return Math.max(40, (f.lift / f.mass - 1) * G) * feels.push; };
  const strong = () => lifts() > STRONG;
  /** Whatever the key does next, the jets answer so many seconds later. */
  const ANSWERS = 0.06;
  /** Where the hand thinks the rig is by now: what it saw a moment ago, and what it has done itself since. */
  function guess() {
    const { me } = see(), late = delay * feels.late, burnt = Math.min(late, hands.upFor(late)), push = lifts();
    const vy = me.onGround ? Math.min(0, -burnt * push) : me.vy + (late - burnt) * G - burnt * push;
    // (To the side the thrust goes on for as long as the rig still leans: it comes upright slowly.)
    const vx = me.vx + Math.sin(me.lean * RAD) * (push + G) * (burnt + (hands.isDown('up') ? 0.12 : 0));
    const soon = me.onGround ? vy : vy + (hands.isDown('up') ? -push : G) * (strong() ? 0.09 : ANSWERS), ahead = strong() ? vy * 0.06 : 0;
    return { me, x: me.x + ((me.vx + vx) / 2) * late, y: me.y + ((me.vy + vy) / 2) * late + ahead, vx, vy: soon };
  }
  /** A flight is over: unless something else takes over in the same moment, the thrusters are let go. (`check` does it.) */
  let landed = false;
  let burns = false, leans = 0;
  /**
   * From so much push on (what it adds in a second beyond gravity) a rig is flown another way, or it shoots past everything: the thrusters are only
   * tapped, once in so many seconds, it leans no more than so many degrees, goes slower, and may rise so fast while it brakes.
   */
  const STRONG = 420, PERIOD = 0.45, GENTLE = 12, RISES = 50;
  let pushes = null;
  /** Until the next look. */
  function* ride(ticks) {
    const push = pushes === null ? ticks : Math.min(ticks, sleep(pushes));
    yield* pass(push);
    if (push < ticks && !landed) { hands.key('up', false); burns = false; yield* pass(ticks - push); }
  }
  /** One look and one move of the hand toward a speed: up or down, and to the side. */
  function steer(at, vx, vy, slack) {
    if (at.vy > vy + (burns ? -slack : slack)) burns = true; else burns = false;
    // A strong rig is tapped: so long a push that it has the speed it is to have at the next look.
    pushes = null;
    if (strong()) {
      // (It only slows down while it burns: for that it may rise a little.)
      if (Math.abs(at.vx) > Math.abs(vx) + 35 && at.vx * (vx - at.vx) < 0) vy = Math.min(vy, -RISES);
      const long = (at.vy + G * PERIOD - vy) / (lifts() + G);
      burns = long > 0.03;
      if (burns && long < PERIOD * 0.85) pushes = Math.max(0.05, long);
    }
    const off = vx - at.vx, most = leans === 0 ? 45 : 18;
    // (With thrust alone the rig takes out its own drift: nothing to do for a stop but to let go of the lean.)
    leans = Math.abs(off) < most || (leans === 0 && Math.abs(vx) < 15 && Math.abs(at.vx) < 60) ? 0 : Math.sign(off);
    landed = false;
    // (And a little lean goes a long way with it.)
    if (strong() && at.me.lean * leans > GENTLE) leans = 0;
    hands.key('up', burns);
    lever('leanl', 'leanr', leans);
  }
  /** Between two decisions a person lets a moment pass, and now and then a longer one. */
  const THINKS = 0.1;
  const moment = () => (hands.random() < skill.lapse ? 0.25 + hands.random() * 0.4 : THINKS);

  /** So high it lifts off before it leans. */
  const LIFT = 70;
  function* flyTo(...where) {
    const { x, y, secs = 20, near = 40, through = false } = placeOf(where, 2);
    release('left', 'right', 'brace');
    burns = hands.isDown('up'); leans = 0;
    // From the ground to a place no higher: off the ground first, over there above it, and down only near the place.
    const from = see().me, floor = see().ground(from.x, from.bottom - 25), low = from.onGround || (floor !== null && floor - from.bottom < 40);
    const over = low && y > from.y - 25 ? from.y - LIFT : null;
    let off = over === null;
    for (let n = sleep(secs), beat = 0; n > 0; n -= beat) {
      const at = guess(), { me } = at;
      if (!me.flies) { note('it does not fly'); release('up', 'leanl', 'leanr'); return false; }
      if (me.onGround && me.lying) { release('up', 'leanl', 'leanr'); return false; }
      const dx = x - at.x, far = Math.abs(dx), need = 1.5 + far / 150 + Math.max(0, at.y - y) / 110;
      // An empty tank: it stays on the ground until there is enough for the way, or it is full.
      if (me.onGround && (me.dry || me.airSeconds < Math.min(2, need))) {
        const since = c.tick;
        release('up', 'leanl', 'leanr');
        burns = false; leans = 0;
        why('the tank is empty: you rest on the ground until there is enough for the way');
        yield* until(({ me: q }) => !q.flies || q.fuel >= q.fuelMost * 0.97 || (!q.dry && q.airSeconds >= need * 1.5), n / 60);
        beat = Math.max(1, c.tick - since);
        off = over === null;
        continue;
      }
      if (over !== null) { if (at.y < over + 20) off = true; else if (me.onGround && far > near) off = false; }
      const dy = (over !== null && (far > 80 || !off) ? over : y) - at.y;
      if (far < near && Math.abs(dy) < near && (through || (Math.abs(at.vx) < 50 && Math.abs(at.vy) < 70))) { release('leanl', 'leanr'); landed = true; return true; }
      const most = through ? Math.min(230, Math.sqrt(130 * 130 + 150 * far)) : Math.min(260, Math.sqrt(120 * Math.max(0, far - 10)), far * 1.3);
      let vx = Math.sign(dx) * (strong() ? Math.min(most, 150, Math.sqrt(65 * far), far * 0.9) : most);
      // Off the ground first, and not into the side of what it is to land on.
      if (me.onGround || !off) vx = 0;
      else if (dy < -30) vx = clamp(vx, -Math.max(35, (far / -dy) * 130), Math.max(35, (far / -dy) * 130));
      const vy = dy < 0 ? -Math.min(strong() ? 165 : 190, Math.sqrt(300 * -dy), -dy * 1.5) : Math.min(strong() ? 90 : 150, Math.sqrt(0.9 * lifts() * dy), dy * 1.3);
      steer(at, vx, vy, 22);
      yield* ride(beat = sleep(Math.max(moment(), strong() ? PERIOD : 0)));
    }
    release('leanl', 'leanr');
    landed = true;
    return false;
  }
  function* hover(secs = 1) {
    // (Where it comes to a stop from here, and never right above the ground.)
    const from = guess(), x = from.x + from.vx * 0.3, floor = see().ground(from.x, from.me.bottom - 25);
    const y = Math.min(from.y + Math.sign(from.vy) * Math.min(60, (from.vy * from.vy) / 800), floor === null ? Infinity : floor - (from.me.bottom - from.me.y) - 40);
    burns = hands.isDown('up'); leans = 0;
    for (let n = sleep(secs), beat = 0; n > 0; n -= beat) {
      const at = guess();
      steer(at, clamp((x - at.x) * 0.7, -60, 60), clamp((y - at.y) * 1.2, -70, 60), 20);
      yield* ride(beat = sleep(Math.max(moment(), strong() ? PERIOD : 0)));
    }
    release('leanl', 'leanr');
    landed = true;
  }
  /** Down onto the ground below, or onto the ground at x. */
  function* land(...where) {
    const { x = null, secs = 15 } = placeOf(typeof where[0] === 'number' ? [{ x: where[0] }, where[1]] : where, 0);
    burns = hands.isDown('up'); leans = 0;
    let to = x ?? see().me.x + see().me.vx * 0.5;
    for (let n = sleep(secs), rests = 0, beat = 0; n > 0; n -= beat) {
      const at = guess(), { me } = at, floor = see().ground(at.x, me.bottom - 25);
      if (me.onGround) { release('up', 'leanl', 'leanr'); if (++rests > 4) return !me.lying; yield* ride(beat = sleep(Math.max(moment(), strong() ? PERIOD : 0))); continue; }
      rests = 0;
      if (x === null && Math.abs(to - at.x) > 80) to = at.x;
      const high = floor === null ? 400 : Math.max(0, floor - me.bottom - (at.y - me.y)), dx = to - at.x, wide = Math.abs(dx) > 35 && high > 40;
      // Over the place first, if it is not there yet; then down, the slower the nearer.
      const vy = wide ? Math.min(20, Math.max(-60, 90 - high)) : Math.min(150, Math.sqrt(0.7 * lifts() * high), high * 1.3) + 22;
      steer(at, clamp(dx * 0.9, -90, 90), vy, 16);
      if (high < 30) { leans = 0; lever('leanl', 'leanr', 0); }
      // (The last bit it drops: whoever goes on burning bounces along above the ground.)
      if (high < 16 && at.vy > -40 && at.vy < 140) { burns = false; pushes = null; release('up'); }
      yield* ride(beat = sleep(Math.max(moment(), strong() ? PERIOD : 0)));
    }
    release('up', 'leanl', 'leanr');
    return false;
  }

  // --- shooting -------------------------------------------------------------------------------------

  const aim = (angle, power) => hands.aim(angle, power);
  /** Presses of a button that chooses a gun, still on their way. */
  let choosing = 0;
  /** What this hand believes of each target: so many times as far as it looks. Better with every shot that was seen to come down. */
  const beliefs = new Map();
  const spotOf = (v, target) => {
    if (typeof target === 'object' && target !== null) return { x: target.x, y: target.y, vx: target.vx ?? 0, vy: target.vy ?? 0 };
    return v.rig(target) ?? v.thing(target);
  };
  const nameOf = (target) => (typeof target === 'string' ? target : `the place ${Math.round(target.x)}, ${Math.round(target.y)}`);
  /** Why something does not go as it was meant to, each reason once. */
  const told = new Set();
  const why = (text, key = text) => { if (!told.has(key)) { told.add(key); note(text); } };
  /**
   * No bow carries to it at the angle that was asked for, or at any: then the nearest angle at which one does, or else full power, as somebody
   * would who pulls the trigger all the same.
   */
  function anyway(gun, target, spot, far, angle) {
    const right = spot.x >= gun.x, tx = gun.x + (spot.x - gun.x) * far, from = angle ?? 45, asked = right ? from : 180 - from;
    for (let off = 0; off <= 85; off++) for (const up of off ? [from + off, from - off] : [from]) {
      const a = right ? up : 180 - up;
      if (up < -85 || up > 85 || !turns(gun, a)) continue;
      const s = bow(gun, a, tx, spot.y);
      if (!s) continue;
      if (off > 0 && angle !== null) why(`at ${angle} degrees no shell gets to ${nameOf(target)}: you aim at ${up}`, `${angle} ${nameOf(target)}`);
      return { a, ...s, tx: spot.x };
    }
    why(`${nameOf(target)} is out of reach from here: you fire at full power`);
    const straight = Math.atan2(gun.y - spot.y, spot.x - gun.x) / RAD, want = angle !== null || Math.abs(spot.x - gun.x) > 600 ? asked : straight;
    return { a: sim.inArc(Math.round(want), sim.swungOver(gun.part.facing, gun.tilt, Math.round(want)), gun.row.arc), power: 100, secs: 1, free: true, tx: spot.x };
  }
  /**
   * A wall or a block in plain view: the flattest angles above the straight line to it. Not for a floor or a bridge, which is only a thin line from
   * the side: a shell has to come down on that. (With foes and lamps the hand is used to a bow.) A place that is near is shot at hard and flat, whatever it is.
   */
  const NEAR = 350;
  function flat(gun, spot) {
    const dx = spot.x - gun.x, dy = spot.y - gun.y, far = Math.hypot(dx, dy), short = Math.max(0, far - 45) / Math.max(1, far);
    if (S.terrain.rayGround(c.world.terrain, gun.x, gun.y, gun.x + dx * short, gun.y + dy * short) >= 0) return [];
    if (far > NEAR && ![-10, 0, 10, 20, 30].some((d) => S.terrain.solidAt(c.world.terrain, spot.x + d * Math.sign(dx), spot.y - 20))) return [];
    const line = Math.ceil(Math.atan2(-dy, Math.abs(dx)) / RAD);
    return Array.from({ length: 15 }, (_, i) => line + 1 + i).filter((up) => up <= 85);
  }
  const keyOf = (target) => (typeof target === 'string' ? target : `${target.x},${target.y}`);
  const muzzle = () => {
    // (The gun at which the arrow stands; the others are close to it.)
    const { me } = see(), part = c.rigs[seat].parts.find((p) => p.at === pilot.lead) ?? null;
    if (!part) return null;
    const row = sim.PARTS[sim.partIndex(part.kind)], shell = sim.SHELLS[sim.shellIndex(row.shell)], t = me.lean * RAD, gx = sim.jointX(part.at) * sim.GRID, gy = sim.jointY(part.at) * sim.GRID;
    return { x: me.x + gx * Math.cos(t) - gy * Math.sin(t), y: me.y + gx * Math.sin(t) + gy * Math.cos(t), part, row, shell, tilt: -me.lean, vx: me.vx, vy: me.vy };
  };
  /** Whether that gun turns so far. */
  const turns = (gun, angle) => Math.abs(sim.turnBetween(sim.swungOver(gun.part.facing, gun.tilt, Math.round(angle)), Math.round(angle))) <= gun.row.arc;

  /** The bow that a person has in mind: the power for an angle, and whether the ground is in its way. */
  function bow(gun, angle, tx, ty) {
    const { shell } = gun, g = G * shell.drop, d = tx - gun.x, h = gun.y - ty, cos = Math.cos(angle * RAD), sin = Math.sin(angle * RAD);
    if (g < 20) return Math.abs(sim.turnBetween(Math.round(angle), Math.round(Math.atan2(h, d) / RAD))) < 2 ? { power: 100, secs: Math.hypot(d, h) / shell.speed, free: true } : null;
    if (d * cos <= 0) return null;
    // (Wind: once from the flight without it.)
    let reach = d, secs = 0, v = 0;
    for (let i = 0; i < 2; i++) {
      const under = 2 * cos * cos * (reach * (sin / cos) - h);
      if (under <= 0 || reach * cos <= 0) return null;
      v = Math.sqrt((g * reach * reach) / under);
      secs = reach / (v * cos);
      reach = d - (c.world.wind * shell.drift * secs * secs) / 2;
    }
    const power = (v / shell.speed) * 100;
    if (power > 100 || power < 10 || secs * 60 > shell.life) return null;
    let free = true;
    for (let i = 1; i < 24 && free; i++) {
      const t = (secs * i) / 24, x = gun.x + v * cos * t, y = gun.y - v * sin * t + (g * t * t) / 2;
      if (Math.hypot(x - tx, y - ty) > 45 && Math.hypot(x - gun.x, y - gun.y) > 30 && S.terrain.solidAt(c.world.terrain, x, y + 8)) free = false;
    }
    return { power, secs, free };
  }

  /** Something far down under the gun, in plain view: straight at it, if the gun turns that far. */
  function below(gun, spot) {
    const dx = spot.x - gun.x, dy = spot.y - gun.y, far = Math.hypot(dx, dy), a = Math.atan2(-dy, dx) / RAD;
    if (dy < Math.abs(dx) * 1.75 || far < 20 || !turns(gun, a)) return null;
    const short = Math.max(0, far - 45) / far;
    if (S.terrain.rayGround(c.world.terrain, gun.x, gun.y, gun.x + dx * short, gun.y + dy * short) >= 0) return null;
    const secs = far / gun.shell.speed, x = spot.x + spot.vx * (secs + delay);
    return { a: Math.atan2(-dy, x - gun.x) / RAD, power: 100, secs, free: true, tx: x };
  }

  /** Works out the aim at something and swings there. `beam`: with the beam of the Core. `lob`: high over what is in between. `angle`: the player's own choice above the horizon, degrees. */
  /** A target in every form: a name, { x, y }, or x and y. */
  const targetOf = (args) => {
    if (typeof args[0] === 'number') return [{ x: args[0], y: args[1] }, args[2]];
    if (typeof args[0] !== 'string' && !(args[0] && Number.isFinite(args[0].x) && Number.isFinite(args[0].y))) throw new Error("a target is a name like 'lamp1', or a place { x, y }");
    return args;
  };
  function* aimAt(...what) { const [target, how] = targetOf(what); return yield* aimTo(target, how); }
  function* aimTo(target, { lob = false, angle = null, beam = false } = {}) {
    if (choosing > 0) { yield* until(() => choosing === 0, 1); yield; }
    const v = see(), spot = spotOf(v, target), gun = muzzle();
    if (!spot) { if (!v.gone(target)) why(`there is no "${target}" to be seen`); return false; }
    // The beam of the Core flies straight, from its middle. Without a gun there is nothing else to aim.
    if (beam || !gun) {
      const straight = Math.atan2(v.me.y - spot.y, spot.x - v.me.x) / RAD;
      mark(target);
      aim(straight, 100);
      yield* until(() => hands.arrow.steady, 1.5);
      aim(straight, 100);
      yield* until(() => hands.arrow.steady, 1);
      return true;
    }
    const key = keyOf(target);
    let b = beliefs.get(key);
    if (!b) beliefs.set(key, b = { far: 1 + hands.gauss() * skill.guess, leads: clamp(1 + hands.gauss() * skill.guess * 3, 0.4, 1.6), from: v.shots.length, sent: null });
    learn(v, b, spot, gun.shell.blastR === 0);
    const dir = spot.x >= gun.x ? 1 : -1;
    let shape = angle !== null ? [angle] : lob ? [66, 70, 62, 74, 58, 78] : [...(typeof target === 'object' ? flat(gun, spot) : []), 42, 36, 48, 30, 54, 24, 60, 18, 66, 12, 72, 6, 77, 0, -8, -18, -30, -45, -60];
    // (Something in between has caught the last shells: over it, then.)
    if (angle === null && b.over && Math.abs(gun.x - b.over.x) < 60) { const higher = shape.filter((up) => up > b.over.up + 4).sort((p, q) => p - q); if (higher.length) shape = higher; }
    let best = angle === null && !lob ? below(gun, spot) : null, least = null;
    // What seems just too far after a shell that fell short is tried at full power, before one calls it out of reach.
    for (const far of best ? [] : [b.far, (1 + b.far) / 2, 1]) {
    if (best || least || (far !== b.far && b.far <= 1)) break;
    for (const up of shape) {
      const a = dir > 0 ? up : 180 - up;
      if (!turns(gun, a)) continue;
      let tx = spot.x, ty = spot.y, s = null;
      for (let i = 0; i < 2; i++) { s = bow(gun, a, gun.x + (tx - gun.x) * far, ty); if (!s) break; tx = spot.x + spot.vx * (s.secs + delay) * b.leads; ty = spot.y + spot.vy * (s.secs + delay) * b.leads; }
      if (!s) continue;
      const it = { a, ...s, tx };
      if (s.free) { best = it; break; }
      least ??= it;
    }
    }
    if (!best && gun.shell.drop < 0.1) { const a = Math.atan2(gun.y - spot.y, spot.x - gun.x) / RAD; if (turns(gun, a)) best = { a, power: 100, secs: 0.3, free: true, tx: spot.x }; }
    let it = best ?? least;
    // (At a place, or at an angle of one's own, one fires in any case.)
    if (!it && (angle !== null || typeof target === 'object')) it = anyway(gun, target, spot, b.far, angle);
    if (!it) { why(`${nameOf(target)} is out of reach from here now: you do not fire`); return false; }
    mark(target);
    // What has just hit is left as it is, and a hand's breadth is not worth a move.
    if (!(b.good && b.sent && Math.abs(gun.x - b.sent.x) < 15 && Math.abs(gun.y - b.sent.y) < 15 && Math.abs(spot.x - b.sent.sx) < 15 && Math.abs(spot.y - b.sent.sy) < 15)) {
      aim(it.a, it.power);
      yield* until(() => hands.arrow.steady, 1.5);
      // (The number at the arrow says when the power is off.)
      if (Math.abs(hands.arrow.power - it.power) > 1.5) { aim(it.a, it.power); yield* until(() => hands.arrow.steady, 1); }
    }
    b.sent = { x: gun.x, y: gun.y, sx: spot.x, sy: spot.y, tx: it.tx, up: dir > 0 ? it.a : 180 - it.a, chosen: angle !== null };
    return true;
  }
  /** What the last shots at it have shown. (All guns fire together: of a volley, its middle counts, once.) */
  function learn(v, b, spot, wide) {
    // (What was shot down on its way says nothing about the aim.)
    const last = v.shots.slice(b.from).filter((q) => q.hit !== 'flak' && q.hit !== 'shield'), miss = [];
    let caught = 0;
    b.from = v.shots.length;
    if (last.length === 0) return;
    // (One lucky shell of four does not make it a good aim. Of a scattergun only one of its many pellets is watched: there it does.)
    const struck = last.filter((s) => s.hit === spot.name).length;
    b.good = struck * 2 >= last.length || (struck > 0 && wide);
    if (b.good || !b.sent) return;
    for (const s of last) {
      if (s.hit === spot.name) { miss.push(0); continue; }
      // (What counts is where it came down past the height of the target, not where it then met the ground.)
      const line = [...s.path, { x: s.x, y: s.y }], i = line.findIndex((p, k) => k > 0 && p.y > line[k - 1].y && p.y >= spot.y && line[k - 1].y < spot.y);
      const past = i > 0 ? line[i - 1].x + ((line[i].x - line[i - 1].x) * (spot.y - line[i - 1].y)) / (line[i].y - line[i - 1].y) : s.x;
      const want = b.sent.tx - b.sent.x, got = past - b.sent.x;
      // Something in the way says nothing about the distance: it never got to come down there.
      if (!b.sent.chosen && i <= 0 && s.hit === 'ground' && Math.abs(want) >= 60 && Math.abs(want) - Math.abs(got) > Math.max(60, Math.abs(want) * 0.1)) { caught++; continue; }
      if (Math.abs(want) >= 60 && got / want > 0.5 && got / want < 1.8) miss.push((want - got) / want);
    }
    if (caught * 2 > last.length) { b.over = { x: b.sent.x, up: Math.max(b.sent.up, b.over && Math.abs(b.over.x - b.sent.x) < 60 ? b.over.up : -90) }; return; }
    if (miss.length === 0) return;
    const off = miss.reduce((n, m) => n + m, 0) / miss.length, clear = Math.abs(off) > 0.06 && Math.abs(spot.vx) < 15;
    b.far = clamp(b.far * (1 + ((clear ? 1 : 0.85) + hands.gauss() * (clear ? 0.05 : 0.1)) * off), 0.6, 1.6);
    b.leads = clamp(b.leads + hands.gauss() * 0.05, 0.4, 1.6);
  }

  /** Aims, waits until a gun is loaded, fires, watches where it comes down, and corrects: so many times, or until the target is gone. True: it is gone. */
  function* shootAt(...what) {
    const [target, { shots = 1, secs = 30, ...how } = {}] = targetOf(what);
    const stop = c.tick + sleep(secs), over = () => c.tick >= stop, gone = () => typeof target === 'string' && see().gone(target);
    let still = null;
    for (let n = 0; n < shots && !over(); n++) {
      if (gone()) return true;
      if (see().me.guns === 0) { note('no gun left'); return false; }
      // (While it loads there is time to aim, and once more just before the shot: things move.)
      if (!(yield* aimTo(target, how))) {
        if (gone()) return true;
        if (typeof target === 'string' && !eyes.names.rigs.includes(target) && !eyes.names.things.includes(target)) return false;
        // It is out of reach, or not to be seen, now: one waits for a better moment, as long as anything moves.
        const spot = spotOf(see(), target), here = { x: see().me.x, y: see().me.y };
        if (!still || !spot || Math.hypot(spot.x - still.spot.x, spot.y - still.spot.y) > 20 || Math.hypot(here.x - still.here.x, here.y - still.here.y) > 20) still = { spot: spot ?? { x: 0, y: 0 }, here, at: c.tick };
        if (spot && c.tick - still.at > 240) return false;
        n--;
        yield* wait(0.4);
        continue;
      }
      if (see().me.ready < 1) { yield* until((v) => v.me.ready >= 1 || over() || gone(), secs); if (gone()) return true; yield* aimTo(target, how); }
      if (see().me.ready < 1) note('the time for this shot is over before the gun is loaded');
      const seen = see().shots.length, from = c.tick;
      yield* tap('fire', 0.12);
      // (While they fly, the fingers may be too busy for a short press: then it is held until it has gone down.)
      if (hands.movedAt('fire') < (from * 1000) / 60 && !hands.asked('fire')) { hold('fire'); yield* until(() => hands.isDown('fire'), 1.5); yield* wait(0.1); release('fire'); }
      yield* until((v) => v.shots.length > seen || over() || gone(), 6);
      // (The rest of the volley.)
      if (see().me.guns > 1) yield* wait(0.25);
    }
    release('fire');
    return gone();
  }

  /** Does several things at once with the same two hands: each a generator. Goes on until all of them are done. */
  function* together(...tasks) {
    const out = tasks.map(() => undefined), open = new Set(tasks.map((_, i) => i));
    while (open.size > 0) {
      for (const i of [...open]) { const r = tasks[i].next(); if (r.done) { out[i] = r.value; open.delete(i); } }
      if (open.size > 0) yield;
    }
    return out;
  }

  const button = (act) => hands.button(act);
  /** What takes no time gives back nothing to wait for: so a `yield*` before it does no harm. */
  const NOTHING = Object.freeze([]);
  const atOnce = (all) => Object.fromEntries(Object.entries(all).map(([name, fn]) => [name, (...args) => { fn(...args); return NOTHING; }]));
  /** What takes time only begins with `yield*`. Whoever forgets that is told (`check`, after every step of the try). */
  const waiting = new Set(), idle = { at: -1, n: 0 };
  const inTime = (all) => Object.fromEntries(Object.entries(all).map(([name, fn]) => [name, (...args) => {
    const task = fn(...args), next = task.next.bind(task), entry = { name, at: c.tick };
    waiting.add(entry);
    let rest = 0, last = null;
    task.next = (x) => {
      waiting.delete(entry);
      if (rest > 0) return --rest > 0 ? { done: false, value: undefined } : last;
      const r = next(x);
      // (A loop around something that has nothing to do would never end: after some rounds in the same moment it waits a tenth of a second.)
      if (r.done && entry.at === c.tick && (idle.at === c.tick ? ++idle.n : (idle.at = c.tick, idle.n = 1)) > 20) { rest = 6; last = r; idle.n = 0; return { done: false, value: undefined }; }
      return r;
    };
    return task;
  }]));
  const check = () => { if (landed) { landed = false; hands.key('up', false); } for (const q of waiting) if (c.tick > q.at) { waiting.delete(q); why(`me.${q.name}(...) does nothing: it takes time, so write  yield* me.${q.name}(...)`); } };

  const me = Object.freeze({
    see, arrow: () => hands.arrow,
    ...inTime({ wait, until, tap, together, hop, driveTo, flyTo, hover, land, aimAt, shootAt }),
    /** The dots that the game shows from the muzzle on: the first 0.6 seconds of the flight, fading. */
    dots: () => {
      const gun = muzzle();
      if (!gun) return [];
      const q = S.gunNow(c, seat, pilot.lead, pilot.aim.angle), v = (gun.shell.speed * pilot.aim.power) / 100, a = q.angle * RAD, out = [];
      for (let t = 0.1; t < S.AIM_SECONDS - 0.05 && v * t < 500; t += 0.1) out.push({ x: Math.round((q.x + Math.cos(a) * v * t) / 10) * 10, y: Math.round((q.y - Math.sin(a) * v * t + (G * gun.shell.drop * t * t) / 2) / 10) * 10 });
      return out;
    },
    ...atOnce({
    hold, release, note: (text) => note(`(${String(text).slice(0, 160)})`), aim: (angle, power) => { mark(null); aim(angle, power); },
    /** The buttons. */
    level: () => button(() => pilot.level()),
    auto: (on) => button(() => pilot.setAuto(on !== false)),
    guard: (on) => button(() => pilot.setGuards(c, seat, on !== false)),
    gun: (n) => { choosing++; button(() => { choosing--; const guns = c.rigs[seat].parts.filter((p) => S.isWeapon(p.kind)), g = guns[n - 1]; if (!n) pilot.pick(c, seat, null); else if (g) pilot.pick(c, seat, g.at); }); },
    /** Out of the cradle, as the key X does it: two presses. */
    eject: () => { for (let i = 0; i < 2; i++) button(() => { const n = c.ruin.next, x = c.world.jx[c.world.rigCore[c.rigOf[seat]]]; pilot.twice('eject', Math.round(90 - clamp(((n.left + n.right) / 2 - x) / 30, -22, 22))); }); },
    overcharge: () => { for (let i = 0; i < 2; i++) button(() => pilot.twice('surge', Math.round(pilot.aim.angle))); },
    giveUp: end,
    }),
  });
  return { me, check };
}
