// What was to be seen and heard in a try, as a short list with times, and the moments that are worth a picture.

const pos = (x, y) => `${Math.round(x / 10) * 10}, ${Math.round(y / 10) * 10}`;
/** What closes in, by the name that the screen gives it. */
const ruinName = (kind) => (kind === 'flood' ? 'the water' : 'the storm');
const many = (n, word) => `${n} ${word}${n === 1 ? '' : word.endsWith('s') ? '' : 's'}`;
const listed = (count) => Object.entries(count).map(([k, n]) => (n > 1 ? `${n} ${k}s` : `a ${k}`)).join(', ');

import { coloursOf } from './eyes.mjs';

/** `shots`: filled here with every shell of the player that came down, for the eyes. */
export function makeStory(S, c, pilot, names, shots) {
  const { sim, phys } = S, { EV, EV_STRIDE } = phys, w = c.world, def = c.mission.def, me = c.rigOf[0];
  const lines = [], moments = [], colours = coloursOf(def);
  const seatOf = (r) => w.rigSeat[r], shown = (seat) => seat === 0 || !def.dark || sim.seesNow(c, 0, seat);
  const name = (r) => (r < 0 ? 'nobody' : seatOf(r) === 0 ? 'you' : shown(seatOf(r)) ? names.rigs[seatOf(r)] : 'somebody unseen');
  const say = (text, tick = c.tick) => { lines.push({ tick, text }); };
  /** `worth`: 0 to 100. `at`: another place that should be in the picture. */
  const moment = (worth, text, at = null) => { moments.push({ tick: c.tick, worth, text, at }); };
  /** By rig: what it has lost lately, told together once nothing more comes for a moment. */
  const losses = new Map();
  const loss = (r) => { let q = losses.get(r); if (!q) losses.set(r, q = { from: c.tick, last: c.tick, beams: {}, parts: {}, core: 0, left: 0, why: new Set(), which: [] }); q.last = c.tick; return q; };
  /** Every beam of the player by the points of the grid where it was built, as the colours of the page point at it. */
  const where = new Map(), keys = new Map([...w.rigKeys[me]].map(([k, j]) => [j, `(${sim.jointX(k)},${sim.jointY(k)})`]));
  for (let b = w.rigB0[me]; b < w.rigB1[me]; b++) where.set(b, `${sim.MATERIALS[w.bMat[b]].id} ${keys.get(w.bA[b])}-${keys.get(w.bB[b])}`);
  /** What those beams carried one tick ago: a broken one carries nothing. */
  const strain = new Float32Array(w.rigB1[me] - w.rigB0[me]);
  const WHY = ['too much load', 'a shell', 'a blast', 'a collision', ruinName(c.ruin.kind)];

  /** Shells in the air: by their number. */
  const flying = new Map();
  let fired = 0, sent = 0;
  const was = { mode: '', stuck: false, lying: false, air: false, dry: false, airFrom: 0, hot: false };
  let quiet = 0, stood = '';

  function target(x, y) {
    let best = null, least = Infinity;
    const look = (label, tx, ty) => { const d = Math.hypot(tx - x, ty - y); if (d < least) { least = d; best = { label, dx: x - tx, dy: y - ty, x: tx, y: ty, d }; } };
    def.foes.forEach((f, i) => { const r = c.rigOf[i + 1]; if (!f.friend && w.rigAlive[r] !== 0 && shown(i + 1)) look(names.rigs[i + 1], w.jx[w.rigCore[r]], w.jy[w.rigCore[r]]); });
    c.mission.things.forEach((t, i) => { if (t.def.t === 'lamp' && t.goneAt < 0) look(names.things[i], t.x, t.y); });
    return best;
  }

  /** What the shots are meant for now, as the hands say it: a name, a place, or null when it is not known. */
  let meant = null;
  /** Where that is by now (or was last), seen from a point. */
  function from(what, x, y) {
    if (what === null) return null;
    const at = (label, tx, ty) => ({ label, dx: x - tx, dy: y - ty, x: tx, y: ty, d: Math.hypot(tx - x, ty - y), meant: true });
    if (typeof what === 'object') return at(`your mark at ${Math.round(what.x)}, ${Math.round(what.y)}`, what.x, what.y);
    const i = names.things.indexOf(what), seat = names.rigs.indexOf(what);
    if (i >= 0) return at(what, c.mission.things[i].x, c.mission.things[i].y);
    return seat > 0 && shown(seat) ? at(what, w.jx[w.rigCore[c.rigOf[seat]]], w.jy[w.rigCore[c.rigOf[seat]]]) : null;
  }

  /** Ground close by, also right after a shell has made its hole there. */
  const touches = (x, y) => [0, 45, 90, 135, 180, 225, 270, 315].some((a) => S.terrain.solidAt(w.terrain, x + Math.cos((a * Math.PI) / 180) * 28, y + Math.sin((a * Math.PI) / 180) * 28));

  function shells(events) {
    const now = new Set();
    for (let i = 0; i < w.ns; i++) {
      if (w.shLive[i] === 0) continue;
      const id = w.shId[i];
      now.add(id);
      let s = flying.get(id);
      if (!s) {
        const kind = sim.SHELLS[w.shKind[i]].id, own = w.shOwner[i] === me;
        flying.set(id, s = { own, by: w.shOwner[i], kind, from: c.tick, path: [], n: 0, x0: w.shX[i] });
        if (kind === 'bomblet') continue;
        const volley = kind === 'pellet' && [...flying.values()].find((q) => q !== s && q.kind === 'pellet' && q.by === s.by && q.from >= c.tick - 1);
        if (volley) { s.n = volley.n; s.extra = true; continue; }
        if (own) { s.n = ++fired; s.meant = meant; s.aim = hits(); say(`you fire shot ${s.n} (${kind}, at ${s.aim})`); moment(30, `shot ${s.n}`); }
        else if (s.by >= 0) { say(`${name(s.by)} fires`); moment(12, `${name(s.by)} fires`); }
      }
      s.x = w.shX[i]; s.y = w.shY[i];
      if (c.tick % 2 === 0) s.path.push(s.x, s.y);
    }
    for (const [id, s] of flying) {
      if (now.has(id)) continue;
      flying.delete(id);
      tracks.push({ own: s.own, from: s.from, to: c.tick, path: s.path });
      if (s.extra || s.kind === 'bomblet') continue;
      const boom = events.find((e) => (e[0] === EV.EXPLOSION || e[0] === EV.EMP) && Math.hypot(e[1] - s.x, e[2] - s.y) < 60);
      const x = boom ? boom[1] : s.x, y = boom ? boom[2] : s.y, near = (s.own ? from(s.meant, x, y) : null) ?? target(x, y);
      const struck = events.find((e) => (e[0] === EV.HIT || e[0] === EV.CORE_HIT) && e[6] === s.by && e[3] !== s.by), lamp = events.find((e) => e[0] === EV.LAMP_OUT || e[0] === EV.LAMP_HIT);
      const flak = events.find((e) => e[0] === EV.FLAK && Math.hypot(e[1] - s.x, e[2] - s.y) < 60), shield = events.find((e) => e[0] === EV.SHIELD && Math.hypot(e[1] - s.x, e[2] - s.y) < 60);
      if ((flak || shield) && !struck && !lamp) {
        const by = flak ? flak[3] : w.dRig[shield[3]], own = by === me, what = s.own ? `shot ${s.n}` : 'a shell';
        if (s.own) shots.push({ n: s.n, x, y, hit: flak ? 'flak' : 'shield', tick: c.tick, path: s.path });
        if (flak) say(`${own ? 'your flak' : `the flak of ${name(by)}`} shoots down ${s.own ? `your ${what}` : `a shell of ${name(s.by)}`} at ${pos(x, y)}`);
        else say(`${own ? 'your dome' : `the dome of ${name(by)}`} stops ${s.own ? `your ${what}` : `a shell of ${name(s.by)}`}${shield[5] <= 0 ? ', and goes out' : ''}`);
        moment(50, `${flak ? 'flak' : 'dome'} stops ${s.own ? what : 'a shell'}`, { x, y });
        continue;
      }
      const out = x < -20 || y > def.map.h || x > def.map.w + 20;
      if (s.own) {
        const hit = lamp ? names.things[lamp[3]] : struck ? name(struck[3]) : out || !touches(x, y) ? 'nothing' : 'ground';
        shots.push({ n: s.n, x, y, hit, tick: c.tick, path: s.path });
        if (hit === 'ground' || hit === 'nothing') {
          const short = near && (near.dx * Math.sign(near.x - s.x0) < 0 ? 'short of' : 'beyond');
          say(`shot ${s.n} ${out ? 'leaves the map' : hit === 'nothing' ? `is spent in the air at ${pos(x, y)}` : `comes down at ${pos(x, y)}`}${near && (near.meant || near.d < 900) && !out ? `: ${Math.abs(near.dx) < 5 ? 'right at' : `${Math.round(Math.abs(near.dx) / 10) * 10} ${short}`} ${near.label}${Math.abs(near.dy) > 60 ? ` and ${Math.round(Math.abs(near.dy) / 10) * 10} ${near.dy > 0 ? 'lower' : 'higher'}` : ''}` : ''}`);
          moment(near ? 40 + Math.max(0, 20 - near.d / 10) : 25, `shot ${s.n} lands`, { x, y });
        } else { say(`shot ${s.n} hits ${hit} at ${pos(x, y)}`); moment(65, `shot ${s.n} hits ${hit}`, { x, y }); }
      } else {
        const j = w.rigCore[me], d = Math.hypot(w.jx[j] - x, w.jy[j] - y);
        if (struck && struck[3] === me) { say(`a shell of ${name(s.by)} hits you`); moment(55, 'hit'); } else if (d < 250) { say(`a shell of ${name(s.by)} lands ${Math.round(d / 10) * 10} from you, on the ${x < w.jx[j] ? 'left' : 'right'}`); moment(28, 'near miss'); }
      }
    }
  }
  const hits = () => { const q = S.gunNow(c, 0, pilot.lead, pilot.aim.angle); return `${Math.round(q ? q.angle : pilot.aim.angle)} degrees, power ${Math.round(pilot.aim.power)}`; };
  const tracks = [];

  function tell(r, q) {
    const own = r === me, bits = [], beams = Object.values(q.beams).reduce((a, b) => a + b, 0);
    if (beams) bits.push(`${many(beams, 'beam')} (${Object.entries(q.beams).map(([k, n]) => `${n} ${k}`).join(', ')}; ${[...q.why].join(', ')}${q.which.length ? `; first ${q.which.slice(0, 3).join(', ')}` : ''})`);
    if (Object.keys(q.parts).length) bits.push(listed(q.parts));
    const core = q.core > 0.004 && w.rigAlive[r] !== 0 ? `${own ? 'your' : 'its'} Core is hit: ${Math.max(0, Math.round(q.left * 100))}% left when it ends` : '';
    const who = name(r);
    if (bits.length) say(`${own ? 'you lose' : `${who} loses`} ${bits.join(' and ')}${core ? `; ${core}` : ''}`, q.from);
    else if (core) say(own ? core : `the Core of ${who} is hit: ${Math.max(0, Math.round(q.left * 100))}% left when it ends`, q.from);
  }

  /** Where a beam of its own lies on the ground, away from the wheels: that takes the weight off them, and they turn for nothing. Null if none does. */
  function rests(root) {
    const wheels = [];
    for (let j = w.rigJ0[me]; j < w.rigJ1[me]; j++) if (w.jBody[j] === root && (w.jFlags[j] & phys.F_WHEEL) !== 0 && (w.jFlags[j] & phys.F_DEAD) === 0) wheels.push(j);
    for (let b = w.rigB0[me]; b < w.rigB1[me]; b++) {
      const p = w.bA[b], q = w.bB[b];
      if (w.bBroken[b] !== 0 || w.jBody[p] !== root || (w.jFlags[p] & w.jFlags[q] & phys.F_TRACK) !== 0) continue;
      for (let i = 0; i <= 8; i++) {
        const x = w.jx[p] + ((w.jx[q] - w.jx[p]) * i) / 8, y = w.jy[p] + ((w.jy[q] - w.jy[p]) * i) / 8;
        if (S.terrain.solidAt(w.terrain, x, y + 4) && wheels.every((j) => Math.hypot(w.jx[j] - x, w.jy[j] - y) > w.jr[j] + 4)) return { x, y };
      }
    }
    return null;
  }

  /** What is right in front of the rig: ground that is higher than its wheels roll over, another rig, or something loose. */
  function inFront() {
    const root = w.jBody[w.rigCore[me]], dir = pilot.side || 1, edge = dir > 0 ? w.bodyX1[root] : w.bodyX0[root], y0 = w.bodyY0[root], y1 = w.bodyY1[root], ys = [], out = new Set();
    const below = rests(root);
    // (Ahead of every joint, not only of the foremost: what stands out higher up, a gun say, is caught as well.)
    for (let j = w.rigJ0[me]; j < w.rigJ1[me]; j++) {
      if (w.jBody[j] !== root || (w.jFlags[j] & phys.F_DEAD) !== 0 || w.jy[j] > y1 - 16) continue;
      for (let d = 0; d <= 16; d += 4) if (S.terrain.solidAt(w.terrain, w.jx[j] + dir * (w.jr[j] + d), w.jy[j])) { ys.push(w.jy[j]); break; }
    }
    ys.sort((a, b) => a - b);
    if (!ys.length) for (let y = y0; y < y1 - 16; y += 5) for (let d = -5; d <= 30; d += 5) if (S.terrain.solidAt(w.terrain, edge + dir * d, y)) { ys.push(y); break; }
    if (ys.length) out.add(`ground from y ${Math.round(ys[0] / 10) * 10} to ${Math.round(ys.at(-1) / 10) * 10}`);
    for (let j = 0; j < w.nj; j++) {
      const d = (w.jx[j] - edge) * dir;
      if ((w.jFlags[j] & phys.F_DEAD) !== 0 || w.jBody[j] === root || d > 35 || d < (w.jRig[j] >= 0 && w.jRig[j] !== me && (w.jFlags[j] & phys.F_DEBRIS) === 0 ? -90 : -40) || w.jy[j] < y0 - 5 || w.jy[j] > y1 + 8) continue;
      const loose = (w.jFlags[j] & (phys.F_DEBRIS | phys.F_RUBBLE)) !== 0 || w.jRig[j] < 0;
      out.add((w.jFlags[j] & phys.F_RUBBLE) !== 0 ? 'loose stones' : loose ? 'loose wreckage' : name(w.jRig[j]));
    }
    // Its belly on a hump: the ground between the wheels is higher than under both of them.
    const x0 = w.bodyX0[root] + 8, x1 = w.bodyX1[root] - 8, top = (x) => S.terrain.surfaceBelow(w.terrain, x, y0), ends = [top(x0), top(x1)], mid = Array.from({ length: 15 }, (_, i) => 0.15 + i * 0.05).map((f) => top(x0 + (x1 - x0) * f)).filter((y) => y >= 0);
    if (ends.every((y) => y >= 0) && mid.length && Math.min(...mid) < (ends[0] + ends[1]) / 2 - 10 && Math.min(...mid) < y1 - 14) return `It sits with its belly on a hump of ground at y ${Math.round(Math.min(...mid) / 10) * 10}${out.size ? `; in the way: ${[...out].join(', ')}` : ''}`;
    if (!out.size && Math.abs(phys.rigTilt(w, me)) < 20) {
      let high = 0;
      for (let d = 2; d <= 24; d += 2) { const y = S.terrain.surfaceBelow(w.terrain, edge + dir * d, y1 - 30); if (y >= 0) high = Math.max(high, y1 - y); }
      if (high > 6) out.add(`a ledge of ground, ${Math.round(high)} high, right at the wheels`);
    }
    const ahead = out.size ? `in the way: ${[...out].join(', ')}` : '';
    if (below) return `One of its own beams rests on the ground at ${pos(below.x, below.y)} and holds it${ahead && `; ${ahead}`}`;
    return ahead ? `I${ahead.slice(1)}` : 'Nothing stands in front of it: it hangs in a hole, or it is too steep';
  }

  /** After every tick. */
  function tick() {
    const events = [];
    for (let e = 0; e < w.nev; e++) events.push(w.events.slice(e * EV_STRIDE, e * EV_STRIDE + EV_STRIDE));
    shells(events);
    for (const e of events) {
      const [kind, x, y, a, b, d] = e;
      switch (kind) {
        case EV.SNAP: { const q = loss(a); const mat = sim.MATERIALS[e[6]]?.id ?? 'beam'; q.beams[mat] = (q.beams[mat] ?? 0) + 1; q.why.add(WHY[e[5]] ?? 'something'); if (a === me && where.has(b) && !where.get(b).startsWith('cradle')) q.which.push(where.get(b) + (e[5] === 0 ? (strain[b - w.rigB0[me]] < 0 ? ' squeezed' : ' pulled') : '')); if (a === me) moment(50, 'beams break'); break; }
        case EV.PART_LOST: { const q = loss(a), k = sim.PARTS[e[5]]?.id ?? 'part'; q.parts[k] = (q.parts[k] ?? 0) + 1; moment(a === me ? 70 : 45, `${name(a)}: ${k} lost`, { x, y }); break; }
        case EV.CORE_HIT: { const q = loss(a); q.core += b; q.left = d; if (a !== me) moment(68, `Core of ${name(a)} hit`, { x, y }); else moment(60, 'your Core is hit'); break; }
        case EV.CORE_OUT: say(`the Core of ${name(a) === 'you' ? 'your rig' : name(a)} is out of its cradle`); moment(80, 'Core out'); break;
        case EV.CORE_LOST: say(a === me ? `YOUR CORE IS LOST (${['destroyed', 'fell out of the world', ruinName(c.ruin.kind)][b] ?? 'destroyed'})` : `${name(a)} is destroyed`); moment(90, `${name(a)}: Core lost`, { x, y }); break;
        case EV.TANK: say(`a fuel tank of ${name(a)} blows up`); moment(75, 'a tank blows up', { x, y }); break;
        case EV.GROUND_FALL: if (a > 100) { say(`ground breaks off and falls near ${pos(x, y)}`); moment(45, 'ground falls', { x, y }); } break;
        case EV.COG: say(`you pick up ${names.things[b]}${colours[b] ? ` (${colours[b]})` : ''}`); moment(82, `${names.things[b]} taken`, { x, y }); break;
        case EV.LAMP_HIT: say(`${names.things[a]} is hit and still burns`); moment(60, `${names.things[a]} hit`, { x, y }); break;
        case EV.LAMP_OUT: say(`${names.things[a]} is shot`); moment(82, `${names.things[a]} shot`, { x, y }); break;
        case EV.MINE: say(`${names.things[a]} goes off at ${pos(x, y)}`); moment(85, `${names.things[a]} goes off`, { x, y }); break;
        case EV.CAN: say(`you pick up ${names.things[b]}: fuel +${Math.round(d)}`); moment(70, `${names.things[b]} taken`, { x, y }); break;
        case EV.WON: say('WON'); moment(99, 'won'); break;
        case EV.FAILED: say(`LOST: ${{ core: w.rigAlive[me] !== 0 ? 'your Core has been out of its cradle for too long' : 'your Core is gone', time: 'the time is up', ward: 'the one you had to protect is gone', cargo: 'what you had to bring is lost' }[c.mission.why]}`); moment(99, 'lost'); break;
        default:
      }
    }
    for (const [r, q] of losses) if (c.tick - q.last > 18 || c.done) { losses.delete(r); tell(r, q); }

    strain.set(w.bLoad.subarray(w.rigB0[me], w.rigB1[me]));

    // How the own rig gets on.
    const j = w.rigCore[me], x = w.jx[j], y = w.jy[j];
    if (w.rigAlive[me] !== 0 && pilot.mode === 'rig' && c.mission.endAt < 0) {
      if (pilot.stuck && !was.stuck) { say(`you are stuck at ${pos(x, y)}: the wheels turn, and nothing moves. ${inFront()}`); moment(65, 'stuck'); }
      if (pilot.lying && !was.lying) { say(`the rig has tipped over at ${pos(x, y)}`); moment(75, 'tipped over'); }
      if (!pilot.lying && was.lying) say('it stands again');
      if (pilot.air && !was.air) { was.airFrom = c.tick; }
      if (!pilot.air && was.air && c.tick - was.airFrom > 45) { say(`you come down at ${pos(x, y)} after ${((c.tick - was.airFrom) / 60).toFixed(1)} s in the air`); moment(35, 'comes down'); }
      const dry = w.rigDry[me] !== 0;
      if (dry && !was.dry && pilot.flies) { say('the fuel is used up'); moment(60, 'no fuel'); }
      Object.assign(was, { stuck: pilot.stuck, lying: pilot.lying, air: pilot.air, dry });
      const edge = c.ruin, hot = edge.kind !== 'none' && (x < edge.left || x > edge.right || y > edge.floor);
      if (hot && !was.hot) { say(`you are in ${ruinName(edge.kind)}`); moment(60, `in ${ruinName(edge.kind)}`); }
      was.hot = hot;
    }
    if (lines.length !== sent) { sent = lines.length; quiet = c.tick; }
    if (c.tick - quiet >= 240 && w.rigAlive[me] !== 0 && !c.done) {
      const root = w.jBody[j], still = Math.hypot(w.bodyVx[root], w.bodyVy[root]) < 12, vx = Math.round(w.bodyVx[root] / 10) * 10, here = pos(x, y);
      // (Where it stands is said once.)
      if (!still || stood !== here) say(still ? `you stand still at ${here}` : `you are at ${here}, moving ${Math.abs(vx)} to the ${vx < 0 ? 'left' : 'right'}`); else quiet = c.tick;
      stood = still ? here : '';
    }
  }
  const act = (a) => {
    if (a.t === 'hop') {
      const fuel = Math.floor(sim.fuelNow(c, 0));
      // (The jets take at least 20, and a hop is never stronger than the fuel that is left.)
      if (fuel < Math.max(20, a.power)) say(`you press hop, and nothing happens: fuel ${fuel} is not enough`);
      else { say(`you hop (power ${a.power}${a.power < 100 && a.power >= fuel ? ', there is no more fuel' : ''})`); moment(20, 'hop'); }
    }
    if (a.t === 'eject') { say('you eject the Core'); moment(80, 'eject'); }
    if (a.t === 'surge') {
      const beam = S.surgeOf(c, 0);
      if (beam === 'ready') { say('you overcharge the Core'); moment(60, 'overcharge'); }
      else say(`you press Overcharge, and nothing happens: ${beam === 'weak' ? 'the Core is too weak for it' : 'it is used up'}`);
    }
    if (a.t === 'level' && a.on) say('you press Level');
  };
  return { tick, act, say, aimAt: (what) => { meant = what; }, lines: () => lines.sort((a, b) => a.tick - b.tick), moments, tracks, flying };
}
