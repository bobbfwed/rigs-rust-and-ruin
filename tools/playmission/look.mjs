// What a player gets to see of a mission before building, in words: the pictograms of the game, the shop, the first rig, the world.

import { COLOURS, coloursOf, namesOf } from './eyes.mjs';

export const clock = (secs) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
const round = (n) => Math.round(n / 10) * 10 + 0;

/** The goal, only as its pictures say it. `got`: the ids of what a try has shot or fetched. */
export function goalSigns(def, got = []) {
  const { goal } = def, wards = def.foes.filter((f) => f.ward), out = [];
  if (goal.t === 'reach') out.push('flag');
  if (goal.t === 'escort') out.push('flag with the sign of a friend');
  if (goal.t === 'reach' && goal.bring) out.push(`carry ${goal.bring.part} ${goal.bring.n}`);
  if (goal.t === 'destroy') { const n = def.foes.filter((f) => !f.friend && !f.extra).length; if (n) out.push(`crosshair ${n}`); if (goal.lamps?.length) out.push(`lamp ${goal.lamps.filter((q) => got.includes(q)).length}/${goal.lamps.length}`); }
  if (goal.t === 'survive') out.push(`shield ${clock(goal.secs)}`);
  if (wards.length) out.push(`heart ${wards.map((f) => f.name).join(', ')}`);
  return out.join(' + ');
}
/** A challenge. `got`: how many of its things a try has got. `def`: of the mission, which says whether there are cogs of two colours. */
export function cogSign(k, got, def) {
  const kinds = def.cogs.filter((q) => q.t === 'fetch'), colour = k.t === 'fetch' && kinds.length > 1 ? `${COLOURS[kinds.indexOf(k)]} ` : '';
  switch (k.t) {
    case 'time': return `clock ${clock(k.secs)}`;
    case 'money': return `coin ${k.most}`;
    case 'fetch': return `${colour}cog ${got}/${k.ids.length}`;
    case 'whole': return 'rig whole';
    case 'spare': return `glass whole ${k.ids.length - got}/${k.ids.length}`;
    default: return `lamp ${got}/${k.ids.length}`;
  }
}

export function lookText(S, state, def) {
  const { sim, terrain } = S, out = [], names = namesOf(def), colours = coloursOf(def), t = sim.groundOf(state), me = state.rigs[0];
  out.push(`${def.title}   (${def.id})`, ...(def.brief ? [def.brief] : []), '', `Goal:         ${goalSigns(def)}`, `Challenges:   ${def.cogs.map((k) => cogSign(k, 0, def)).join('   |   ')}`, `Battle clock: ${clock(def.secs)}`, '', `Money: ${def.money}`);
  out.push('Shop, materials (price of each step of the grid; full strength up to a length; longest):');
  for (const id of def.mats) { const m = sim.MATERIALS[sim.materialIndex(id)]; out.push(`  ${id.padEnd(9)} ${(m.price * 10).toFixed(0).padStart(3)} a step, full strength to ${m.sound / 10} steps, longest ${m.reach / 10}; carries ${m.pull} pulled, ${m.squeeze} squeezed; weighs ${(m.mass * 10).toFixed(1)} a step`); }
  out.push('Shop, parts:');
  for (const id of def.parts) { const q = sim.PARTS[sim.partIndex(id)]; out.push(`  ${id.padEnd(10)} ${String(q.price).padStart(4)}   weighs ${q.mass}${q.rolls ? `, drives ${q.rolls.speed} units a second` : ''}${q.shell ? `, reloads in ${q.reload / 60} s, turns ${q.arc} degrees to each side` : ''}`); }
  if (def.parts.length === 0) out.push('  none');
  if (def.gears) out.push(`Shop, Level:  ${def.gears.map((g) => `${g} ${sim.GEARS.find((q) => q.id === g).price}`).join(', ')}`);
  if (def.tunes) out.push(`Shop, Drive:  engine, tread: ${sim.TUNE_PRICES.join(', ')} for the first, second, third step of each`);
  const at = (k) => `${sim.jointX(k)},${sim.jointY(k)}`;
  out.push('', `Your first rig${def.keep ? ' (its parts have to stay on)' : ''}: mass ${Math.round(sim.flightOf(me).mass)}${me.ballast ? `, of that ballast ${me.ballast}` : ''}`);
  if (me.beams.length === 0 && me.parts.length === 0) out.push('  only the Core in its cradle');
  if (me.beams.length) { const by = {}; for (const b of me.beams) (by[b.mat] ??= []).push(`${at(b.a)} to ${at(b.b)}`); for (const [m, l] of Object.entries(by)) out.push(`  ${m}: ${l.join(' | ')}`); }
  if (me.parts.length) out.push(`  parts: ${me.parts.map((p) => `${p.kind} at ${at(p.at)}`).join(' | ')}`);
  if (me.engine || me.tread) out.push(`  engine ${me.engine ?? 0}, tread ${me.tread ?? 0}`);
  if (me.gear) out.push(`  level: ${me.gear}`);

  out.push('', `The world is ${def.map.w} wide and ${def.map.h} high. About, as one sees it:`, `  you            ${round(me.x)}, ${round(me.y)}`);
  if (def.goal.zone) { const z = def.goal.zone; out.push(`  flag           x ${round(z.x)} to ${round(z.x + z.w)}, y ${round(z.y)} to ${round(z.y + z.h)}`); }
  def.foes.forEach((f, i) => {
    if (def.dark && !sim.seesNow(state, 0, i + 1)) return;
    const r = state.rigs[i + 1], count = {};
    for (const p of r.parts) count[p.kind] = (count[p.kind] ?? 0) + 1;
    out.push(`  ${names.rigs[i + 1].padEnd(14)} ${round(r.x)}, ${round(r.y)}   (${f.friend ? 'friend' : 'foe'}; ${Object.entries(count).map(([k, n]) => `${n} ${k}`).join(', ') || 'no parts'})`);
  });
  if (def.dark) out.push('  It is dark: other rigs are only seen from near.');
  def.things.forEach((q, i) => out.push(`  ${names.things[i].padEnd(14)} ${round(q.x)}, ${round(q.y)}${colours[i] ? `   (${colours[i]})` : ''}${q.path ? `   (moves to and fro to ${round(q.path.x)}, ${round(q.path.y)})` : ''}`));
  const { ruin } = def.map;
  if (ruin) { const area = (q) => `x ${Math.max(0, round(q.left))} to ${Math.min(def.map.w, round(q.right))}, above y ${Math.min(def.map.h, round(q.floor))}`; out.push(`  A ${ruin.kind} closes in. Safe at first: ${area(ruin.from)}; at the end: ${area(ruin.to)}`); }
  if (def.wind) out.push(`  Wind ${Math.abs(def.wind)} to the ${def.wind > 0 ? 'right' : 'left'}`);
  // Every height on which something could stand, column by column.
  const step = [50, 100, 200, 250, 500].find((n) => def.map.w / n <= 40) ?? 500, cells = [];
  for (let x = step / 2; x < def.map.w; x += step) {
    const tops = [];
    for (let y = 2, air = 60; y < def.map.h - 2; y += 4) { if (terrain.solidAt(t, x, y)) { if (air >= 40) tops.push(round(y)); air = 0; } else air += 4; }
    cells.push(`${x}: ${tops.join(' and ') || 'none'}`);
  }
  out.push('', 'Height of the ground, x: y (where there are several floors, all of them):');
  for (let i = 0; i < cells.length; i += 8) out.push(`  ${cells.slice(i, i + 8).join('   ')}`);
  return out;
}
