// Building as the build screen does it, and what that screen says about the rig before the battle.

/** What a try calls to build: `b`. Every step is one of the rules' own, so it is refused with the reasons of the game. */
export function makeBuilder(S, state) {
  const { sim } = S, draft = new sim.Draft(state.rigs[0], sim.buildRules(state)), ops = [], refused = [];
  const start = state.rigs[0].credits;
  const near = state.rigs.slice(1).filter((_, i) => !sim.missionById(state.mission).foes[i].friend).map((r) => r.x).sort((p, q) => Math.abs(p - state.rigs[0].x) - Math.abs(q - state.rigs[0].x))[0];
  const right = near === undefined ? state.rigs[0].x < sim.mapById(state.map).w / 2 : near >= state.rigs[0].x;

  const point = (x, y) => {
    if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) > 60 || Math.abs(y) > 60) throw new Error(`(${x}, ${y}) is no point of the grid: whole numbers are needed, x to the right and y down from the Core.`);
    return sim.jointKey(x, y);
  };
  const known = (what, id, list) => { if (!list.some((q) => q.id === id)) throw new Error(`There is no ${what} called "${id}". There are: ${list.filter((q) => q.id !== 'cradle').map((q) => q.id).join(', ')}.`); };
  /** Does all the steps, or none of them. */
  function make(text, list) {
    const trial = new sim.Draft(state.rigs[0], sim.buildRules(state));
    for (const op of ops) trial.try(op);
    for (const op of list) { const no = trial.try(op); if (no) { refused.push(`${text}: ${no.message}`); return false; } }
    for (const op of list) { draft.try(op); ops.push(op); }
    return true;
  }
  /** As an open hand points a new part: guns up and toward the nearest foe. */
  const facingFor = (kind) => { const up = kind === 'railgun' ? 10 : ['thruster', 'flak', 'repair'].includes(kind) ? 90 : ['mortar', 'howitzer'].includes(kind) ? 58 : sim.isWheel(kind) ? 0 : 40; return right ? up : 180 - up; };

  const b = {
    beam(x1, y1, x2, y2, mat = 'timber') { known('material', mat, sim.MATERIALS); const p = point(x1, y1), q = point(x2, y2); return make(`beam(${x1},${y1}, ${x2},${y2}, ${mat})`, S.beamOps(draft.rig, Math.min(p, q), Math.max(p, q), mat)); },
    part(x, y, kind, facing) { known('part', kind, sim.PARTS); return make(`part(${x},${y}, ${kind})`, S.partOps(draft.rig, point(x, y), kind, facing === undefined ? facingFor(kind) : Math.round(facing))); },
    cut(x1, y1, x2, y2) { return make(`cut(${x1},${y1}, ${x2},${y2})`, [{ t: 'cut', a: Math.min(point(x1, y1), point(x2, y2)), b: Math.max(point(x1, y1), point(x2, y2)) }]); },
    unpart(x, y) { return make(`unpart(${x},${y})`, [{ t: 'unpart', at: point(x, y) }]); },
    split(x1, y1, x2, y2, x, y) { return make(`split(${x1},${y1}, ${x2},${y2}, ${x},${y})`, [{ t: 'split', a: Math.min(point(x1, y1), point(x2, y2)), b: Math.max(point(x1, y1), point(x2, y2)), at: point(x, y) }]); },
    tune(what) { return make(`tune(${what})`, [{ t: 'tune', what }]); },
    gear(kind) { return make(`gear(${kind})`, [{ t: 'gear', to: kind }]); },
    /** Everything in `fn` on both sides. What lies on the middle line is made once. */
    mirror(fn) {
      const twice = (name, xs, args) => {
        b[name](...args);
        const other = args.map((v, i) => (xs.includes(i) ? -v + 0 : v));
        if (name === 'part') other[3] = 180 - (args[3] ?? facingFor(args[2]));
        const same = name === 'part' || name === 'unpart' ? args[0] === 0 : (other[0] === args[0] && other[2] === args[2]) || (other[0] === args[2] && args[1] === args[3]);
        if (!same) b[name](...other);
      };
      fn(Object.freeze({
        beam: (...a) => twice('beam', [0, 2], a), part: (...a) => twice('part', [0], a), cut: (...a) => twice('cut', [0, 2], a), unpart: (...a) => twice('unpart', [0], a), split: (...a) => twice('split', [0, 2, 4], a),
      }));
    },
    get money() { return draft.rig.credits; },
    get spent() { return start - draft.rig.credits; },
  };
  return { b: Object.freeze(b), result: () => ({ ops, refused, rig: draft.rig, spent: Math.max(0, start - draft.rig.credits), money: start }) };
}

const at = (sim, k) => `(${sim.jointX(k)},${sim.jointY(k)})`;

/** What the build screen says: whether it stands, which beams carry too much, whether it flies. */
export function weigh(S, state, ops, rig) {
  const { sim, phys } = S, out = [], rest = sim.restLoads(rig);
  const heavy = rig.beams.map((b, i) => ({ b, load: Math.abs(rest.load[i]) })).filter((q) => q.load >= 0.7).sort((p, q) => q.load - p.load);
  const count = {};
  for (const p of rig.parts) count[p.kind] = (count[p.kind] ?? 0) + 1;
  out.push(`${rig.beams.length} beams; ${Object.entries(count).map(([k, n]) => `${n} ${k}`).join(', ') || 'no parts'}; mass ${Math.round(sim.flightOf(rig).mass)}`);

  // A moment alone on the ground where it begins, as the screen tries it.
  const c = sim.startCombat(state, state.rigs.map((_, i) => (i === 0 ? { build: ops, orders: [] } : null)), { only: 0 }), w = c.world, r = c.rigOf[0], core = w.rigCore[r];
  const x0 = w.jx[core], y0 = w.jy[core], low = Math.max(...Array.from({ length: w.rigJ1[r] - w.rigJ0[r] }, (_, i) => w.jy[w.rigJ0[r] + i])) - y0;
  const places = () => { const now = new Map([...w.rigKeys[r]].map(([k, j]) => [k, { x: w.jx[j], y: w.jy[j] }])); return (k) => now.get(k); }, before = places();
  const named = new Map([...w.rigKeys[r]].map(([k, j]) => [j, at(sim, k)])), ends0 = Array.from({ length: w.rigB1[r] - w.rigB0[r] }, (_, i) => `${sim.MATERIALS[w.bMat[w.rigB0[r] + i]].id} beam ${named.get(w.bA[w.rigB0[r] + i])}-${named.get(w.bB[w.rigB0[r] + i])}`);
  let broken = -1;
  while (c.tick < 150 && !c.done) { sim.stepCombat(c); if (broken < 0) broken = ends0.findIndex((_, i) => w.bBroken[w.rigB0[r] + i] !== 0); }
  const lean = Math.abs(phys.rigTilt(w, r)), sinks = w.jy[core] - y0 > low / 3;
  const { feet, cables } = S.sits((x, y) => S.terrain.solidAt(w.terrain, x, y), x0, y0) ? { feet: [], cables: false } : S.legsOf(rig), legs = !cables && !S.braced(rig, feet);
  // (A rig that sits down or leans over as one piece comes down, too, but nothing folds.)
  const gone = broken >= 0 || S.bentBy(feet, before, places()) > S.FOLDED;
  // (The end of a beam that nothing else holds: it swings down. A cable hangs anyway.)
  const ends = new Map(), ring = new Set(phys.cradleKeys());
  for (const b of rig.beams) for (const k of [b.a, b.b]) ends.set(k, (ends.get(k) ?? 0) + (b.mat === 'cable' ? 0 : 1));
  const loose = [...ends].filter(([k, n]) => n === 1 && !ring.has(k)).map(([k]) => k);
  if (legs) out.push('stands: NO. The legs will fold: brace them crosswise');
  else if (lean >= 60) out.push('stands: NO. Falls over as soon as the battle starts. Give it a wider stand');
  else if (lean > 20) out.push(`stands: badly. Will lean ${lean} degrees at the start: give it a wider stand, or build it level`);
  else if (cables && (gone || sinks)) out.push('stands: NO. Cables cannot carry it: stand it on timber or steel');
  else if (gone || (sinks && lean <= 6)) out.push(`stands: NO. ${!gone ? 'Will sink down at the start: give it more to stand on' : 'Will fold up at the start: brace it crosswise'}${broken >= 0 ? ` (first breaks the ${ends0[broken]})` : ''}`);
  else out.push(`stands: yes${Math.abs(w.jx[core] - x0) > 70 ? `, but slides ${Math.round(Math.abs(w.jx[core] - x0))} to the ${w.jx[core] > x0 ? 'right' : 'left'} at the start` : lean > 6 ? `, leaning ${lean} degrees` : ''}`);
  if (!rest.stable && rest.bent > 8) out.push(loose.length ? `the end at ${at(sim, loose[0])} will swing: hold it with a second beam` : 'something on it will fold: brace it crosswise');
  for (const { b, load } of heavy.slice(0, 5)) out.push(`${load >= 1 ? 'OVERLOADED' : 'strained'}: ${b.mat} beam ${at(sim, b.a)}-${at(sim, b.b)} carries ${Math.round(load * 100)}% of what it can`);
  const words = S.flightWords(rig);
  if (words) out.push(words.text + (words.side ? `. ${words.side}` : ''));
  return { lines: out, load: rest.load };
}
