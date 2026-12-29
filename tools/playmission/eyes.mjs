// What the player sees: the picture of the game as numbers, as it was a moment ago (reaction), rounded as one estimates by eye.
// Nothing in here that the screen of the game does not show: no state of the goal, no thoughts of the foes, no exact places.

/** Places are read to so many units near the rig, and to so many further away than FAR. */
const FINE = 10, COARSE = 20, FAR = 900;
const to = (n, step) => Math.round(n / step) * step + 0;

/**
 * With two challenges of the kind "fetch" their cogs have two colours: brass for the first, copper for the second. By thing; undefined: there is only one kind,
 * or it belongs to none of them.
 */
export function coloursOf(def) {
  const kinds = def.cogs.filter((k) => k.t === 'fetch');
  return def.things.map((t) => (kinds.length < 2 ? undefined : COLOURS[kinds.findIndex((k) => k.ids.includes(t.id))]));
}
export const COLOURS = ['brass', 'copper'];
/** What each thing and each foe is called, for the hands, the pictures and the story: the same names everywhere. */
export function namesOf(def) {
  const count = {}, used = {};
  const things = def.things.map((t) => `${t.t}${(count[t.t] = (count[t.t] ?? 0) + 1)}`);
  const rigs = ['you', ...def.foes.map((f) => { const n = (used[f.name] = (used[f.name] ?? 0) + 1); return n > 1 ? `${f.name} ${n}` : f.name; })];
  return { things, rigs };
}

const hurtWord = (hp) => (hp > 0.97 ? 'whole' : hp > 0.7 ? 'scratched' : hp > 0.35 ? 'hurt' : 'nearly gone');

/** `delay`: milliseconds. `shots`: the landed shots of the player, as the story notes them: { n, x, y, hit, tick }. */
export function makeEyes(S, c, pilot, delay, shots) {
  const { sim, phys, terrain } = S;
  const w = c.world, def = c.mission.def, names = namesOf(def), colours = coloursOf(def), t0 = w.terrain;
  const back = Math.round((delay * 60) / 1000), film = [];
  const parts0 = c.rigs[0].parts.length;
  const alive = (j) => w.jPart[j] >= 0 && (w.jFlags[j] & (phys.F_DEAD | phys.F_DEBRIS)) === 0;

  function rigNow(seat) {
    const r = c.rigOf[seat], j = w.rigCore[r], root = w.jBody[j], fresh = w.tick > 0 && w.bodyX1[root] > w.bodyX0[root];
    const parts = {};
    for (let i = w.rigJ0[r]; i < w.rigJ1[r]; i++) if (alive(i)) { const k = sim.PARTS[w.jPart[i]].id; parts[k] = (parts[k] ?? 0) + 1; }
    return {
      seat, r, alive: w.rigAlive[r] !== 0, seen: seat === 0 || !def.dark || sim.seesNow(c, 0, seat), hp: w.rigHp[r], parts,
      x: w.jx[j], y: w.jy[j], vx: w.bodyVx[root], vy: w.bodyVy[root], tilt: -phys.rigTilt(w, r), out: w.rigOut[r] !== 0,
      x0: fresh ? w.bodyX0[root] : w.rigX0[r], x1: fresh ? w.bodyX1[root] : w.rigX1[r], y0: fresh ? w.bodyY0[root] : w.rigY0[r], y1: fresh ? w.bodyY1[root] : w.rigY1[r],
    };
  }

  function look() {
    const g = S.gauges(c, 0), me = rigNow(0), r = me.r;
    let beams = 0;
    for (let b = w.rigB0[r] + phys.CRADLE_BEAMS; b < w.rigB1[r]; b++) if (w.bBroken[b] === 0 && (w.jFlags[w.bA[b]] & (phys.F_DEAD | phys.F_DEBRIS)) === 0) beams++;
    const guns = c.rigs[0].parts.filter((p) => S.isWeapon(p.kind) && alive(phys.jointOf(w, r, p.at)));
    let hop = null, down = null;
    const h = pilot.charge;
    // (The dots that the game draws while a hop is being charged, up to where they end.)
    if (h && w.terrain) {
      const path = [me.x, me.y];
      S.fly(w.terrain, S.bodyOf(c.rigs[0], phys.rigMass(w, r)), { x: me.x, y: me.y, vx: w.jvx[w.rigCore[r]], vy: 0, tilt: phys.rigTilt(w, r) }, h.angle, h.power, path);
      hop = { power: h.power, x: path[path.length - 2], y: path[path.length - 1] };
    }
    // (And its mark on the ground below a rig that flies.)
    if (pilot.flies && pilot.air) down = S.comesDown(c, 0);
    const shells = [];
    for (let i = 0; i < w.ns; i++) if (w.shLive[i] !== 0) shells.push([w.shX[i], w.shY[i], w.shVX[i], w.shVY[i], w.shOwner[i] === r]);
    return {
      tick: c.tick, me, beams, g, hop, down, shells, guns: guns.length, ready: guns.map((p) => [p.at, sim.loaded(c, 0, p.at)]),
      mode: pilot.mode, flies: pilot.flies, air: pilot.air, stuck: pilot.stuck, lying: pilot.lying, falls: pilot.flies && S.fallsHard(c, 0),
      rigs: def.foes.map((_, i) => rigNow(i + 1)), things: c.mission.things.map((t) => ({ x: t.x, y: t.y, vx: (t.x - t.px) * 60, vy: (t.y - t.py) * 60, gone: t.goneAt >= 0 })),
      guards: c.guards.filter((q) => q.seat === 0).map((q) => [q.kind, sim.guardLeft(c, 0, q.key) / 60]),
      ruin: c.ruin.kind === 'none' ? null : { kind: c.ruin.kind, left: c.ruin.left, right: c.ruin.right, floor: c.ruin.floor }, shots: shots.length,
    };
  }
  const beams0 = look().beams;

  /** The height of the ground at x: the first at or below y; from inside the ground, the surface above it. Null: none. */
  function ground(x, y) {
    if (!(x >= 0 && x <= t0.w * sim.CELL)) return null;
    let at = Math.max(1, y);
    while (at > 1 && terrain.solidAt(w.terrain, x, at)) at -= 4;
    const g = terrain.surfaceBelow(w.terrain, x, at);
    return g < 0 ? null : to(g, FINE);
  }

  /** The bow of a shell of one's own, as it was seen: a point about every tenth of a second. Made once for each. */
  const bows = new Map();
  function seenPath(q) {
    let out = bows.get(q);
    if (!out) { out = []; for (let i = 0; i < q.path.length; i += 6) out.push({ x: to(q.path[i], FINE), y: to(q.path[i + 1], FINE) }); bows.set(q, out); }
    return out;
  }

  /** How far the guns have loaded that the player has chosen: the first of them that will fire. */
  const readiest = (s) => s.ready.reduce((n, [at, ready]) => (pilot.guns.includes(at) ? Math.max(n, ready) : n), 0);

  let cached = null, cachedAt = -1, cachedGuns = null;
  function see() {
    const s = film[Math.max(0, film.length - 1 - back)];
    if (cached && cachedAt === s.tick && cachedGuns === pilot.guns) return cached;
    const { me } = s;
    const at = (x, y) => { const step = Math.abs(x - me.x) > FAR || Math.abs(y - me.y) > FAR ? COARSE : FINE; return { x: to(x, step), y: to(y, step) }; };
    const speed = (vx, vy) => ({ vx: to(vx, FINE), vy: to(vy, FINE) });
    const things = def.things.flatMap((t, i) => (s.things[i].gone ? [] : [{ name: names.things[i], t: t.t, ...(colours[i] ? { colour: colours[i] } : {}), ...at(s.things[i].x, s.things[i].y), ...speed(s.things[i].vx, s.things[i].vy) }]));
    const rigs = s.rigs.flatMap((q, i) => (!q.alive || !q.seen ? [] : [{
      name: names.rigs[i + 1], friend: def.foes[i].friend === true, ...at(q.x, q.y), ...speed(q.vx, q.vy), lean: to(q.tilt, 5), hurt: hurtWord(q.hp), parts: q.parts, loose: q.out,
    }]));
    const gone = new Set([...def.things.flatMap((_, i) => (s.things[i].gone ? [names.things[i]] : [])), ...s.rigs.flatMap((q, i) => (q.alive ? [] : [names.rigs[i + 1]]))]);
    const z = def.goal.zone ?? null;
    cached = {
      t: s.tick / 60, left: Math.max(0, def.secs - s.tick / 60), wind: w.wind,
      me: {
        x: to(me.x, FINE), y: to(me.y, FINE), ...speed(me.vx, me.vy), lean: to(me.tilt, 5), onGround: !s.air, lying: s.lying, stuck: s.stuck, loose: s.mode === 'core', core: Math.round(me.hp * 100),
        left: to(me.x0, FINE), right: to(me.x1, FINE), top: to(me.y0, FINE), bottom: to(me.y1, FINE),
        fuel: s.g.fuel, fuelMost: s.g.most, flies: s.flies, airSeconds: s.g.seconds === null ? null : Math.round(s.g.seconds * 10) / 10, dry: s.g.dry, falling: s.falls,
        hop: s.hop && { power: s.hop.power, ...at(s.hop.x, s.hop.y) }, landing: s.down && at(s.down.x, s.down.y),
        ...(s.guards.length ? { guardLeft: Object.fromEntries(['dome', 'flak'].flatMap((k) => { const l = s.guards.filter((q) => q[0] === k); return l.length ? [[k, Math.round(Math.max(...l.map((q) => q[1])) * 10) / 10]] : []; })) } : {}),
        parts: me.parts, lostParts: parts0 - Object.values(me.parts).reduce((a, b) => a + b, 0), lostBeams: beams0 - s.beams, guns: s.guns, ready: Math.round(readiest(s) * 100) / 100,
      },
      rigs, things, shells: s.shells.map(([x, y, vx, vy, mine]) => ({ ...at(x, y), ...speed(vx, vy), mine })),
      shots: shots.slice(0, s.shots).map((q) => ({ n: q.n, ...at(q.x, q.y), hit: q.hit, t: Math.round(q.tick / 6) / 10, path: seenPath(q) })),
      zone: z && { ...at(z.x, z.y), w: to(z.w, FINE), h: to(z.h, FINE) },
      edge: s.ruin && { kind: s.ruin.kind, left: to(s.ruin.left, FINE), right: to(s.ruin.right, FINE), floor: to(s.ruin.floor, FINE) },
      ground: (x, y = me.y - 40) => ground(x, y),
      clear: (x0, y0, x1, y1) => { if (![x0, y0, x1, y1].every(Number.isFinite)) throw new Error('clear(x0, y0, x1, y1): four numbers are needed.'); return terrain.rayGround(w.terrain, x0, y0, x1, y1) < 0; },
      rig: (name) => rigs.find((q) => q.name === name) ?? null, thing: (name) => things.find((q) => q.name === name) ?? null, gone: (name) => gone.has(name),
      hurt: (name) => (gone.has(name) ? 'destroyed' : rigs.find((q) => q.name === name)?.hurt ?? (names.things.includes(name) ? 'whole' : 'not to be seen')),
    };
    cachedAt = s.tick; cachedGuns = pilot.guns;
    return cached;
  }

  return { push: () => { film.push(look()); if (film.length > back + 2) film.shift(); }, see, names };
}
