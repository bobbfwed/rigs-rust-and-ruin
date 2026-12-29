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
  const hold = (...keys) => { for (const k of keys.flat()) hands.key(k, true); };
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
  function* driveTo(x, { secs = 20, near = 25, hops = true } = {}) {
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
  /** Whatever the key does next, the jets answer so many seconds later. */
  const ANSWERS = 0.06;
  /** Where the hand thinks the rig is by now: what it saw a moment ago, and what it has done itself since. */
  function guess() {
    const { me } = see(), late = delay * feels.late, burnt = Math.min(late, hands.upFor(late)), push = lifts();
    const vy = me.onGround ? Math.min(0, -burnt * push) : me.vy + (late - burnt) * G - burnt * push;
    // (To the side the thrust goes on for as long as the rig still leans: it comes upright slowly.)
    const vx = me.vx + Math.sin(me.lean * RAD) * (push + G) * (burnt + (hands.isDown('up') ? 0.12 : 0));
    const soon = me.onGround ? vy : vy + (hands.isDown('up') ? -push : G) * ANSWERS;
    return { me, x: me.x + ((me.vx + vx) / 2) * late, y: me.y + ((me.vy + vy) / 2) * late, vx, vy: soon };
  }
  let burns = false, leans = 0;
  /** One look and one move of the hand toward a speed: up or down, and to the side. */
  function steer(at, vx, vy, slack) {
    if (at.vy > vy + (burns ? -slack : slack)) burns = true; else burns = false;
    const off = vx - at.vx, most = leans === 0 ? 45 : 18;
    // (With thrust alone the rig takes out its own drift: nothing to do for a stop but to let go of the lean.)
    leans = Math.abs(off) < most || (leans === 0 && Math.abs(vx) < 15 && Math.abs(at.vx) < 60) ? 0 : Math.sign(off);
    hands.key('up', burns);
    lever('leanl', 'leanr', leans);
  }
  /** Between two decisions a person lets a moment pass, and now and then a longer one. */
  const THINKS = 0.1;
  const moment = () => (hands.random() < skill.lapse ? 0.25 + hands.random() * 0.4 : THINKS);

  /** So high it lifts off before it leans. */
  const LIFT = 70;
  function* flyTo(x, y, { secs = 20, near = 40, through = false } = {}) {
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
      const dx = x - at.x, far = Math.abs(dx);
      if (over !== null) { if (at.y < over + 20) off = true; else if (me.onGround && far > near) off = false; }
      const dy = (over !== null && (far > 80 || !off) ? over : y) - at.y;
      if (far < near && Math.abs(dy) < near && (through || (Math.abs(at.vx) < 50 && Math.abs(at.vy) < 70))) { release('leanl', 'leanr'); return true; }
      const most = through ? 230 : Math.min(260, Math.sqrt(120 * Math.max(0, far - 10)), far * 1.3);
      let vx = Math.sign(dx) * most;
      // Off the ground first, and not into the side of what it is to land on.
      if (me.onGround || !off) vx = 0;
      else if (dy < -30) vx = clamp(vx, -Math.max(35, (far / -dy) * 130), Math.max(35, (far / -dy) * 130));
      const vy = dy < 0 ? -Math.min(190, Math.sqrt(300 * -dy), -dy * 1.5) : Math.min(150, Math.sqrt(0.9 * lifts() * dy), dy * 1.3);
      steer(at, vx, vy, 22);
      yield* pass(beat = sleep(moment()));
    }
    release('leanl', 'leanr');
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
      yield* pass(beat = sleep(moment()));
    }
    release('leanl', 'leanr');
  }
  /** Down onto the ground below, or onto the ground at x. */
  function* land({ x = null, secs = 15 } = {}) {
    burns = hands.isDown('up'); leans = 0;
    let to = x ?? see().me.x + see().me.vx * 0.5;
    for (let n = sleep(secs), rests = 0, beat = 0; n > 0; n -= beat) {
      const at = guess(), { me } = at, floor = see().ground(at.x, me.bottom - 25);
      if (me.onGround) { release('up', 'leanl', 'leanr'); if (++rests > 4) return !me.lying; yield* pass(beat = sleep(moment())); continue; }
      rests = 0;
      if (x === null && Math.abs(to - at.x) > 80) to = at.x;
      const high = floor === null ? 400 : Math.max(0, floor - me.bottom - (at.y - me.y)), dx = to - at.x, wide = Math.abs(dx) > 35 && high > 40;
      // Over the place first, if it is not there yet; then down, the slower the nearer.
      const vy = wide ? Math.min(20, Math.max(-60, 90 - high)) : Math.min(150, Math.sqrt(0.7 * lifts() * high), high * 1.3) + 22;
      steer(at, clamp(dx * 0.9, -90, 90), vy, 16);
      if (high < 30) { leans = 0; lever('leanl', 'leanr', 0); }
      // (The last bit it drops: whoever goes on burning bounces along above the ground.)
      if (high < 16 && at.vy > -40 && at.vy < 140) { burns = false; release('up'); }
      yield* pass(beat = sleep(moment()));
    }
    release('up', 'leanl', 'leanr');
    return false;
  }

  // --- shooting -------------------------------------------------------------------------------------

  const aim = (angle, power) => hands.aim(angle, power);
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
   * the side: a shell has to come down on that. (With foes and lamps the hand is used to a bow.)
   */
  function flat(gun, spot) {
    const dx = spot.x - gun.x, dy = spot.y - gun.y, far = Math.hypot(dx, dy), short = Math.max(0, far - 45) / Math.max(1, far);
    if (S.terrain.rayGround(c.world.terrain, gun.x, gun.y, gun.x + dx * short, gun.y + dy * short) >= 0) return [];
    if (![-10, 0, 10, 20, 30].some((d) => S.terrain.solidAt(c.world.terrain, spot.x + d * Math.sign(dx), spot.y - 20))) return [];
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

  /** Works out the aim at something and swings there. `lob`: high over what is in between. `angle`: the player's own choice above the horizon, degrees. */
  function* aimAt(target, { lob = false, angle = null } = {}) {
    const v = see(), spot = spotOf(v, target), gun = muzzle();
    if (!gun) { why('there is no gun to aim'); return false; }
    if (!spot) { if (!v.gone(target)) why(`there is no "${target}" to be seen`); return false; }
    const key = keyOf(target);
    let b = beliefs.get(key);
    if (!b) beliefs.set(key, b = { far: 1 + hands.gauss() * skill.guess, leads: clamp(1 + hands.gauss() * skill.guess * 3, 0.4, 1.6), from: v.shots.length, sent: null });
    learn(v, b, spot);
    const dir = spot.x >= gun.x ? 1 : -1, shape = angle !== null ? [angle] : lob ? [66, 70, 62, 74, 58, 78] : [...(typeof target === 'object' ? flat(gun, spot) : []), 42, 36, 48, 30, 54, 24, 60, 18, 66, 12, 72, 6, 77, 0, -8, -18, -30, -45, -60];
    let best = null, least = null;
    for (const up of shape) {
      const a = dir > 0 ? up : 180 - up;
      if (!turns(gun, a)) continue;
      let tx = spot.x, ty = spot.y, s = null;
      for (let i = 0; i < 2; i++) { s = bow(gun, a, gun.x + (tx - gun.x) * b.far, ty); if (!s) break; tx = spot.x + spot.vx * (s.secs + delay) * b.leads; ty = spot.y + spot.vy * (s.secs + delay) * b.leads; }
      if (!s) continue;
      const it = { a, ...s, tx };
      if (s.free) { best = it; break; }
      least ??= it;
    }
    if (!best && gun.shell.drop < 0.1) { const a = Math.atan2(gun.y - spot.y, spot.x - gun.x) / RAD; if (turns(gun, a)) best = { a, power: 100, secs: 0.3, free: true, tx: spot.x }; }
    let it = best ?? least;
    // (At a place, or at an angle of one's own, one fires in any case.)
    if (!it && (angle !== null || typeof target === 'object')) it = anyway(gun, target, spot, b.far, angle);
    if (!it) { why(`${nameOf(target)} is out of reach from here: you do not fire`); return false; }
    mark(target);
    // What has just hit is left as it is, and a hand's breadth is not worth a move.
    if (!(b.good && b.sent && Math.abs(gun.x - b.sent.x) < 15 && Math.abs(gun.y - b.sent.y) < 15 && Math.abs(spot.x - b.sent.sx) < 15 && Math.abs(spot.y - b.sent.sy) < 15)) {
      aim(it.a, it.power);
      yield* until(() => hands.arrow.steady, 1.5);
      // (The number at the arrow says when the power is off.)
      if (Math.abs(hands.arrow.power - it.power) > 1.5) { aim(it.a, it.power); yield* until(() => hands.arrow.steady, 1); }
    }
    b.sent = { x: gun.x, y: gun.y, sx: spot.x, sy: spot.y, tx: it.tx };
    return true;
  }
  /** What the last shots at it have shown. (All guns fire together: of a volley, its middle counts, once.) */
  function learn(v, b, spot) {
    const last = v.shots.slice(b.from), miss = [];
    b.from = v.shots.length;
    if (last.length === 0) return;
    b.good = last.some((s) => s.hit === spot.name);
    if (b.good || !b.sent) return;
    for (const s of last) {
      // (What counts is where it came down past the height of the target, not where it then met the ground.)
      const line = [...s.path, { x: s.x, y: s.y }], i = line.findIndex((p, k) => k > 0 && p.y > line[k - 1].y && p.y >= spot.y && line[k - 1].y < spot.y);
      const past = i > 0 ? line[i - 1].x + ((line[i].x - line[i - 1].x) * (spot.y - line[i - 1].y)) / (line[i].y - line[i - 1].y) : s.x;
      const want = b.sent.tx - b.sent.x, got = past - b.sent.x;
      // (Something in the way close to the gun says nothing about the distance.)
      if (Math.abs(want) >= 60 && got / want > 0.5 && got / want < 1.8) miss.push((want - got) / want);
    }
    if (miss.length === 0) return;
    b.far = clamp(b.far * (1 + (0.85 + hands.gauss() * 0.1) * (miss.reduce((n, m) => n + m, 0) / miss.length)), 0.6, 1.6);
    b.leads = clamp(b.leads + hands.gauss() * 0.05, 0.4, 1.6);
  }

  /** Aims, waits until a gun is loaded, fires, watches where it comes down, and corrects: so many times, or until the target is gone. True: it is gone. */
  function* shootAt(target, { shots = 1, secs = 30, ...how } = {}) {
    const stop = c.tick + sleep(secs), over = () => c.tick >= stop, gone = () => typeof target === 'string' && see().gone(target);
    for (let n = 0; n < shots && !over(); n++) {
      if (gone()) return true;
      if (see().me.guns === 0) { note('no gun left'); return false; }
      // (While it loads there is time to aim, and once more just before the shot: things move.)
      if (!(yield* aimAt(target, how))) { if (gone()) return true; yield* wait(0.4); continue; }
      if (see().me.ready < 1) { yield* until((v) => v.me.ready >= 1 || over() || gone(), secs); if (gone()) return true; yield* aimAt(target, how); }
      if (see().me.ready < 1) note('the time for this shot is over before the gun is loaded');
      const seen = see().shots.length;
      yield* tap('fire', 0.12);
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
  const waiting = new Set();
  const inTime = (all) => Object.fromEntries(Object.entries(all).map(([name, fn]) => [name, (...args) => {
    const task = fn(...args), next = task.next.bind(task), entry = { name, at: c.tick };
    waiting.add(entry);
    task.next = (x) => { waiting.delete(entry); return next(x); };
    return task;
  }]));
  const check = () => { for (const q of waiting) if (c.tick > q.at) { waiting.delete(q); why(`me.${q.name}(...) does nothing: it takes time, so write  yield* me.${q.name}(...)`); } };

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
    gun: (n) => button(() => { const guns = c.rigs[seat].parts.filter((p) => S.isWeapon(p.kind)), g = guns[n - 1]; if (!n) pilot.pick(c, seat, null); else if (g) pilot.pick(c, seat, g.at); }),
    /** Out of the cradle, as the key X does it: two presses. */
    eject: () => { for (let i = 0; i < 2; i++) button(() => { const n = c.ruin.next, x = c.world.jx[c.world.rigCore[c.rigOf[seat]]]; pilot.twice('eject', Math.round(90 - clamp(((n.left + n.right) / 2 - x) / 30, -22, 22))); }); },
    overcharge: () => { for (let i = 0; i < 2; i++) button(() => pilot.twice('surge', Math.round(pilot.aim.angle))); },
    giveUp: end,
    }),
  });
  return { me, check };
}
