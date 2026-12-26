// What hits take of a bare Core, live and planned. First: one cannon shell that strikes the Core itself, with nothing of the rig left around it,
// after it has lost so much in the battle; and how many of them it takes to get there. Then a Core in its cradle under constant fire:
// seconds until 25, 50, 75 and 100% are lost, and the least that a shell took in each quarter (that is one which the cradle has stopped: only
// its blast gets through). The guns fire as fast as they load and never miss, which nobody manages in play.
// Usage: node tools/sim-core.mjs [CORE_HARDENS=0.3 CORE_SHELLS_LIVE=0.06 ...] (other numbers of src/sim/constants.ts, to try them out)
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sets = process.argv.slice(2).map((s) => s.split('='));

const entry = `
import { addRig, createWorld, launch, pinJoint, step } from './src/sim/physics';
import { COMBAT_TICKS, CORE_SHELLS_LIVE, LIVE_HARM, LIVE_TICKS, PARTS, SHELLS, partIndex, shellIndex } from './src/sim/constants';
import { RigDraft } from './src/sim/presets';
const GUNS = {
  '1 cannon': ['cannon'], '3 cannons': Array(3).fill('cannon'), '6 cannons': Array(6).fill('cannon'), '1 scattergun': ['scatter'], '3 mortars': Array(3).fill('mortar'),
  '4 mixed': ['cannon', 'scatter', 'mortar', 'drill'], '6 mixed, late': ['cannon', 'cannon', 'mortar', 'drill', 'railgun', 'howitzer'],
};
/** What single cannon shells take of a Core out of its cradle: with so much lost already, and one after the other until it is gone. */
export function single(live) {
  const w = createWorld({ floorY: 0 });
  const r = addRig(w, new RigDraft(0, 0, -21).rig), core = w.rigCore[r], kind = shellIndex('cannon'), v = SHELLS[kind].speed * 0.8;
  if (live) { w.harm = LIVE_HARM; w.coreHarm = CORE_SHELLS_LIVE; }
  for (let b = w.rigB0[r] + 8; b < w.rigB0[r] + 16; b++) w.bBroken[b] = 1;
  w.topoDirty = true;
  for (let j = 0; j < w.nj; j++) pinJoint(w, j);
  const hit = () => { const hp = w.rigHp[r]; launch(w, kind, w.jx[core] - 120, w.jy[core], v, 0, -1, 0); for (let i = 0; i < 30; i++) step(w); return hp - w.rigHp[r]; };
  const takes = [0, 0.25, 0.5, 0.75].map((lost) => { w.rigHp[r] = 1 - lost; return hit(); });
  w.rigHp[r] = 1;
  const after = [];
  for (let n = 1; n < 1000 && w.rigAlive[r]; n++) { hit(); while (after.length < 4 && 1 - w.rigHp[r] >= (after.length + 1) / 4 - 1e-9) after.push(n); }
  return { takes, after };
}
export function run() {
  const out = [];
  for (const live of [true, false]) for (const [name, guns] of Object.entries(GUNS)) {
    const w = createWorld({ floorY: 0 });
    const r = addRig(w, new RigDraft(0, 0, -21).rig), core = w.rigCore[r];
    if (live) { w.harm = LIVE_HARM; w.coreHarm = CORE_SHELLS_LIVE; }
    // Held in place: a blast would throw it about, and the next shell would go past it.
    for (let j = 0; j < w.nj; j++) pinJoint(w, j);
    const marks = [], least = [1, 1, 1, 1];
    for (let i = 0; i < 12000 && w.rigAlive[r]; i++) {
      guns.forEach((g, k) => {
        const row = PARTS[partIndex(g)], kind = shellIndex(row.shell), v = SHELLS[kind].speed * 0.8;
        const first = 20 + Math.floor((k * row.reload) / guns.length);
        if (i < first || (i - first) % row.reload !== 0) return;
        // From one side and the other, a little from above.
        const dx = k % 2 ? 0.94 : -0.94, dy = -0.34;
        for (let p = 0; p < (row.shell === 'pellet' ? 7 : 1); p++) launch(w, kind, w.jx[core] + dx * (120 + p * 4), w.jy[core] + dy * (120 + p * 4), -dx * v, -dy * v, -1, 0);
      });
      const hp = w.rigHp[r];
      step(w);
      // One shell takes something with its hit and something with its blast, in the same tick.
      const d = hp - w.rigHp[r];
      if (d > 0 && w.rigAlive[r]) { const q = Math.min(3, Math.floor((1 - hp) * 4)); least[q] = Math.min(least[q], d); }
      while (marks.length < 4 && 1 - w.rigHp[r] >= (marks.length + 1) / 4 - 1e-9) marks.push(i / 60);
    }
    out.push({ live, name, marks, least, time: (live ? LIVE_TICKS : COMBAT_TICKS) / 60 });
  }
  return out;
}
`;
const dir = mkdtempSync(join(tmpdir(), 'rrr-core-'));
try {
  const file = join(dir, 'core.mjs');
  const change = { name: 'numbers', setup(b) { b.onLoad({ filter: /sim[\\/]constants\.ts$/ }, (a) => { let t = readFileSync(a.path, 'utf8'); for (const [k, v] of sets) t = t.replace(new RegExp(`(const ${k} = )[^;]+;`), `$1${Number(v)};`); return { contents: t, loader: 'ts' }; }); } };
  await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'warning', plugins: [change] });
  const { run, single } = await import(pathToFileURL(file).href);
  for (const live of [true, false]) {
    const { takes, after } = single(live);
    console.log(`${live ? 'live   ' : 'planned'}  a cannon shell on the Core itself takes ${takes.map((d) => `${(d * 100).toFixed(1)}%`).join(' / ')} with 0 / 25 / 50 / 75% lost; hits until 25 / 50 / 75 / 100%: ${after.join(' / ')}`);
  }
  console.log('\nbattle   guns             seconds until 25 / 50 / 75 / 100% are lost      least that a shell took, by quarter');
  for (const o of run()) {
    const at = [0, 1, 2, 3].map((k) => (o.marks[k] === undefined ? '-' : o.marks[k].toFixed(0)).padStart(4)).join(' ');
    console.log(`${(o.live ? 'live' : 'planned').padEnd(8)} ${o.name.padEnd(15)} ${at}  ${(o.marks[3] <= o.time ? 'lost within the battle' : '').padEnd(24)} ${o.least.map((d) => (d === 1 ? '-' : `${(d * 100).toFixed(1)}%`).padStart(6)).join(' ')}`);
  }
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* harmless */ }
}
