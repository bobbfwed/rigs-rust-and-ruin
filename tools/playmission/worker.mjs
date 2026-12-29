// Does the work of the mission player beside the main program, so that a try that never ends can be stopped, and many run at once.

import { parentPort, workerData } from 'node:worker_threads';
import { checkHands } from './check.mjs';
import { filmPicture, rigPicture, worldPicture } from './draw.mjs';
import { load } from './load.mjs';
import { lookText } from './look.mjs';
import { TRIVIAL } from './trivial.mjs';
import { LAG, buildTry, playTry, readTry, snapshot, weigh } from './try.mjs';

const S = await load(workerData.file);

const at = (id) => { const def = S.sim.missionById(id); if (!def) throw new Error(`There is no mission ${id}. There are: ${S.sim.MISSIONS.map((m) => m.id).join(', ')}.`); return { def, state: S.sim.createMission(id) }; };
const still = (state, ops) => snapshot(S, S.sim.startCombat(state, state.rigs.map((_, i) => (i === 0 ? { build: ops, orders: [] } : null))), null);
/** Numbers for Math.random in a try: not those of the hands. */
const dice = (seed) => { const r = S.makeRng(S.hash3(seed, 13, 99)); return () => S.rngFloat(r); };

const jobs = {
  missions: () => S.sim.MISSIONS.map((m) => ({ id: m.id, title: m.title, def: JSON.stringify(m) })),
  look({ id, hint }) {
    const { def, state } = at(id);
    if (hint) return { hint: def.hint };
    const snap = still(state, []), rig = state.rigs[0], pictures = { world: worldPicture(S, snap, def) };
    // (A wide world in parts as well: in one picture nothing could be made out.)
    const parts = def.map.w > 3200 ? Math.ceil(def.map.w / 2400) : 0, wide = def.map.w / parts;
    for (let i = 0; i < parts; i++) pictures[`part-${i + 1}`] = worldPicture(S, snap, def, { x0: Math.max(0, wide * i - 60), x1: Math.min(def.map.w, wide * (i + 1) + 60) });
    pictures.rig = rigPicture(S, snap, rig, def, S.sim.restLoads(rig).load, 'your first rig');
    return { lines: lookText(S, state, def), pictures };
  },
  async build({ id, text }) {
    const { def, state } = at(id), t = await readTry(text, dice(1)), r = buildTry(S, state, t.build), w = weigh(S, state, r.ops, r.rig);
    return { refused: r.refused, spent: r.spent, money: r.money, lines: w.lines, picture: rigPicture(S, still(state, r.ops), r.rig, def, w.load, `${def.title}: ${r.spent} of ${r.money} spent`) };
  },
  async play({ id, text, seed, skill, by, title }) {
    const { def, state } = at(id), t = await readTry(text, dice(seed)), r = buildTry(S, state, t.build);
    const out = { refused: r.refused, spent: r.spent, money: r.money, weighed: weigh(S, state, r.ops, r.rig).lines, def };
    if (r.refused.length) return out;
    const o = playTry(S, state, r.ops, t.play, { seed, skill, lag: LAG[by], film: true });
    return { ...out, ...o, film: null, said: t.said, picture: filmPicture(S, o.film, def, title) };
  },
  /** The same try with many hands, without pictures. */
  async many({ id, text, trivial, seeds, skill, by }) {
    const out = [];
    for (const seed of seeds) {
      const { state } = at(id), t = trivial ? { build: () => {}, play: TRIVIAL[trivial] } : await readTry(text, dice(seed)), r = buildTry(S, state, t.build);
      if (r.refused.length) { out.push({ seed, refused: r.refused[0] }); continue; }
      const o = playTry(S, state, r.ops, t.play, { seed, skill, lag: LAG[by] });
      out.push({ seed, result: o.result, error: o.error, given: o.given, stuck: o.stuck, lying: o.lying });
    }
    return out;
  },
  hands: (args) => checkHands(S, args),
};

parentPort.on('message', async ({ n, job, args }) => {
  try { parentPort.postMessage({ n, value: await jobs[job](args) }); } catch (e) { parentPort.postMessage({ n, error: e?.message ?? String(e), stack: e?.stack }); }
});
