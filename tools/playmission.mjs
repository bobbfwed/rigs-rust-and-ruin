// Plays the missions of the campaign without the page, with the hands of a person: late, a little off, and no faster than fingers are.
// How to play and how to write a try: docs/playtesting.md.
//   node tools/playmission.mjs look <mission> [--hint --player=name]      what a player sees before building, and pictures
//   node tools/playmission.mjs check-build <mission> <file.mjs>           only builds: free, does not count
//   node tools/playmission.mjs try <mission> <file.mjs> --player=name     one try: builds, plays, tells what happened, counts it
//   node tools/playmission.mjs try <mission> --player=name --again=N      shows try N once more, exactly as it was
//   node tools/playmission.mjs solve <mission> [--n=20] [--jobs=N] [--only=name] [--list]   all stored solutions, many times each, and what must not win
//   node tools/playmission.mjs skill [mission or s1, s2 ...] [--n=20]       every stored solution with casual, average and good hands: how much skill a mission asks for
//   node tools/playmission.mjs table                                      one line for each mission
//   node tools/playmission.mjs hands [--skill=average]                    measures whether the limits of the hands hold, and how well they fly
// All: [--skill=casual|average|good] [--touch] (fingers on a phone: what they do counts later than keys and mouse) [--root=folder] (the game's sources from somewhere else) [--trace] (where an error came from)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { ROOT, bundle } from './playmission/load.mjs';
import { cogSign, goalSigns } from './playmission/look.mjs';
import { TRIVIAL } from './playmission/trivial.mjs';

const args = process.argv.slice(2), [command, id, file] = args.filter((a) => !a.startsWith('--'));
const flag = (name, or = null) => { const a = args.find((s) => s === `--${name}` || s.startsWith(`--${name}=`)); return a === undefined ? or : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true; };
const skill = String(flag('skill', 'average')), by = flag('touch') ? 'touch' : 'mouse';
const TESTS = join(ROOT, '.claude', 'playtests'), SOLUTIONS = join(ROOT, 'tools', 'missions');
/** What `solve` found: it names the solutions, so it lies where no player looks. */
const solvedOf = (mission) => join(TESTS, '_solve', `${mission}.json`);
/** Work that takes longer than this, in ms, never ends: one try, and what else there is. */
const ENDLESS = { play: 40000, build: 40000, other: 120000 };

class Stop extends Error {}
const stop = (text) => { throw new Stop(text); };
const print = (...lines) => { for (const l of lines) console.log(l); };
const save = (path, data) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, data); return path; };

/** Some workers, and a queue. */
function crew(source, size) {
  const free = [], all = [], waiting = [];
  let n = 0;
  const start = () => { const w = new Worker(new URL('./playmission/worker.mjs', import.meta.url), { workerData: { file: source } }); all.push(w); return w; };
  const next = () => {
    while (waiting.length && (free.length || all.length < size)) {
      const w = free.pop() ?? start(), { job, args: a, done, fail } = waiting.shift(), number = ++n;
      const off = () => { clearTimeout(late); w.off('message', on); w.off('error', broke); };
      const on = (m) => { if (m.n !== number) return; off(); free.push(w); if (m.error === undefined) done(m.value); else fail(Object.assign(new Stop(m.error), { inner: m.stack })); next(); };
      const gone = () => { off(); all.splice(all.indexOf(w), 1); void w.terminate(); next(); };
      const broke = (e) => { gone(); fail(e); };
      const late = setTimeout(() => { gone(); fail(new Stop('It never ends: there is a loop without a yield in it. Put  yield* me.wait(0.1)  into every loop.')); }, ENDLESS[job] ?? ENDLESS.other);
      w.on('message', on); w.on('error', broke);
      w.postMessage({ n: number, job, args: a });
    }
  };
  return { ask: (job, a = {}) => new Promise((done, fail) => { waiting.push({ job, args: a, done, fail }); next(); }), close: () => Promise.all(all.map((w) => w.terminate())) };
}

// --- playing --------------------------------------------------------------------------------------------

const need = (what, value) => value ?? stop(`${what} is missing. The first lines of tools/playmission.mjs show how it is called.`);
const readFile = (path) => { const p = resolve(need('The file of the try', path)); return existsSync(p) ? readFileSync(p, 'utf8') : stop(`There is no file ${p}.`); };
function playerOf() {
  const name = String(flag('player') ?? stop('Say who plays: --player=name'));
  if (!/^[\w-]{1,40}$/.test(name)) stop('The name of a player: letters, digits, - and _.');
  const log = join(TESTS, id, `${name}.jsonl`);
  const tries = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { name, log, tries, folder: join(TESTS, id, name) };
}
const numberOf = (text) => parseInt(createHash('sha256').update(text).digest('hex').slice(0, 7), 16);
const failsOf = (tries) => tries.filter((t) => !t.won).length;
const two = (n) => String(n).padStart(2, '0');

async function look(team) {
  need('The mission', id);
  if (flag('hint')) {
    const fails = failsOf(playerOf().tries);
    if (fails < 3) stop(`The hint comes after three tries that failed. So far: ${fails}.`);
    print(`Hint: ${(await team.ask('look', { id, hint: true })).hint}`);
    return;
  }
  const r = await team.ask('look', { id });
  print(...r.lines, '', 'Pictures:');
  for (const [name, png] of Object.entries(r.pictures)) print(`  ${save(join(TESTS, id, `look-${name}.png`), png)}`);
}

const buildLines = (r) => [`Build: ${r.spent} of ${r.money} spent, ${r.money - r.spent} left`, ...(r.lines && !r.weighed ? r.lines : r.weighed).map((l) => `  ${l}`)];
const refusedLines = (r) => ['REFUSED. This does not count as a try.', ...r.refused.slice(0, 8).map((l) => `  ${l}`), ...(r.refused.length > 8 ? [`  and ${r.refused.length - 8} more`] : [])];

async function checkBuild(team) {
  need('The mission', id);
  const r = await team.ask('build', { id, text: readFile(file) });
  if (r.refused.length) print(...refusedLines(r), 'Without what was refused:');
  print(...buildLines(r), `Picture: ${save(join(TESTS, id, flag('player') ? playerOf().name : 'builds', 'build.png'), r.picture)}`);
  if (r.refused.length) process.exitCode = 1;
}

/** The card after a try. */
function card(def, o) {
  const { result: r } = o, secs = Math.ceil(r.ticks / 6 - 1e-6) / 10, why = { core: 'the Core is lost', time: 'the time is up', ward: 'the one to protect is lost', cargo: 'what had to be brought is lost' }[r.why] ?? 'given up';
  const got = (k) => k.ids.filter((q) => r.got.includes(q)).length;
  const more = (k) => (k.t === 'time' ? `   (${secs.toFixed(1)} s)` : k.t === 'money' ? `   (${r.spent} spent)` : '');
  return [
    r.won ? `RESULT: WON in ${secs.toFixed(1)} s` : `RESULT: LOST after ${secs.toFixed(1)} s: ${why}`,
    `  [${r.cogs[0] ? 'x' : ' '}] ${goalSigns(def, r.got)}`, ...def.cogs.map((k, i) => `  [${r.cogs[i + 1] ? 'x' : ' '}] ${cogSign(k, k.ids ? got(k) : 0, def)}${more(k)}`),
    ...(r.won ? [] : ['  (Challenges only count in a try that wins.)']),
  ];
}

async function tryIt(team) {
  need('The mission', id);
  const p = playerOf(), again = flag('again') === null ? null : Number(flag('again'));
  const old = again === null ? null : p.tries.find((t) => t.n === again) ?? stop(`${p.name} has no try ${again} at ${id}.`);
  if (old && file) stop('--again shows a try as it was: without a file. To try something else, leave --again out.');
  const n = old ? old.n : p.tries.length + 1, base = join(p.folder, `try-${two(n)}`), text = old ? readFileSync(`${base}.mjs`, 'utf8') : readFile(file), hands = old ? old.skill : skill;
  const r = await team.ask('play', { id, text, seed: (numberOf(p.name) + n * 7919) % 2147483647, skill: hands, by: old ? old.by ?? by : by, title: `${id} try ${n} of ${p.name}` });
  if (r.refused.length) { print(...refusedLines(r)); process.exitCode = 1; return; }
  print(`${r.def.title} (${id}), try ${n} of ${p.name}${old ? ', once more' : ''}; hands: ${hands}`, ...buildLines(r), 'What happened:');
  // A program that breaks off is a slip of the pen, and no try. What was to be seen until then is told, and no more.
  if (r.error) r.lines = r.lines.filter((l) => l.t <= r.errorAt / 60);
  for (const l of r.lines) print(`${l.t.toFixed(1).padStart(7)}  ${l.text}`);
  for (const l of r.said.slice(0, 40)) print(`         printed: ${l.slice(0, 200)}`);
  if (r.error) { print('Your program has an error: this does not count as a try.'); process.exitCode = 1; return; }
  print(...card(r.def, r));
  if (!old) {
    save(`${base}.mjs`, text);
    const line = { n, at: new Date().toISOString(), skill: hands, by, spent: r.spent, won: r.result.won, why: r.result.why ?? (r.result.won ? null : 'given up'), secs: Math.round(r.result.ticks / 6) / 10, cogs: r.result.cogs, file: `${p.name}/try-${two(n)}.mjs` };
    p.tries.push(line);
    save(p.log, `${p.tries.map((t) => JSON.stringify(t)).join('\n')}\n`);
  }
  // (The film of the try itself stays as it was: the mission, or this tool, may have changed since.)
  if (old && (old.won !== r.result.won || Math.abs(old.secs - r.result.ticks / 60) > 0.1)) print(`Not as it went then (${old.won ? 'won' : 'lost'} after ${old.secs} s): the mission or the hands have changed since.`);
  print(`Film: ${save(`${base}${old ? '-again' : ''}.png`, r.picture)}`);
  const cogs = [0, 1, 2, 3].filter((i) => p.tries.some((t) => t.cogs[i])), first = p.tries.find((t) => t.won);
  print(`So far: ${p.tries.length} ${p.tries.length === 1 ? 'try' : 'tries'}, ${first ? `first won with try ${first.n}` : 'not won yet'}; cogs ${cogs.length} of 4`);
  if (!first && failsOf(p.tries) >= 3) print(`There is a hint now: node tools/playmission.mjs look ${id} --hint --player=${p.name}`);
}

// --- for the authors ------------------------------------------------------------------------------------

/** The rules of quality: so many solutions, one that wins so often, every challenge earned so often by one, and what wins without thinking only this rarely. */
const TWO = 2, WINS = 0.6, BY_LUCK = 0.1;
/** So often at least a cog has to be had with the best solution for it: the hard ones are harder in the later sections. */
const EARNED = { s1: 0.2, s2: 0.2, s3: 0.15, s4: 0.1 }[String(id).slice(0, 2)] ?? 0.2;
/** ... unless the mission says otherwise in `rules.json` beside its solutions: { "wins": [0.4, 0.6] } is the least and the most that its best solution is to win. */
const winsOf = (rules) => (Array.isArray(rules.wins) ? rules.wins : [WINS, 1]);
const solutionsOf = (mission) => { const dir = join(SOLUTIONS, mission); return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort().map((f) => ({ name: f.slice(0, -4), text: readFileSync(join(dir, f), 'utf8') })) : []; };
const rulesOf = (mission) => { const f = join(SOLUTIONS, mission, 'rules.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}; };
/** Changes when the mission or one of its solutions does. */
const stampOf = (m) => createHash('sha256').update(m.def + JSON.stringify(solutionsOf(m.id)) + JSON.stringify(rulesOf(m.id))).digest('hex').slice(0, 12);

const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const share = (n, of) => `${Math.round((n / Math.max(1, of)) * 100)}%`;
const lostBy = (r) => (r.refused ? `refused: ${r.refused}` : r.error ? `the program stopped: ${r.error}` : r.given ? 'given up' : r.result.why === 'core' ? 'Core lost' : r.result.why === 'ward' ? 'ward lost' : r.result.why === 'cargo' ? 'cargo lost' : r.lying ? 'time up, tipped over' : r.stuck ? 'time up, stuck' : 'time up');

async function solve(team) {
  need('The mission', id);
  const m = (await team.ask('missions')).find((q) => q.id === id) ?? stop(`There is no mission ${id}.`), def = JSON.parse(m.def), n = Number(flag('n', 20)), only = flag('only');
  const all = [...solutionsOf(id), ...Object.keys(TRIVIAL).map((name) => ({ name, trivial: name }))].filter((s) => !only || s.name === only);
  const rows = await Promise.all(all.map(async (s) => {
    const parts = [];
    for (let k = 0; k < n; k += 4) parts.push(team.ask('many', { id, text: s.text, trivial: s.trivial, skill, by, seeds: Array.from({ length: Math.min(4, n - k) }, (_, i) => k + i + 1) }));
    const list = (await Promise.all(parts)).flat(), won = list.filter((r) => r.result?.won), whys = {};
    for (const r of list) if (!r.result?.won) { const w = lostBy(r); whys[w] = (whys[w] ?? 0) + 1; }
    return { name: s.name, trivial: s.trivial !== undefined, n: list.length, won: won.length, cogs: [1, 2, 3].map((i) => won.filter((r) => r.result.cogs[i]).length), secs: middle(won.map((r) => r.result.ticks / 60)), spent: list.find((r) => r.result)?.result.spent ?? null, whys: Object.entries(whys).sort((a, b) => b[1] - a[1]), list };
  }));
  print(`${def.title} (${id}): ${goalSigns(def)}; hands: ${skill}, with ${by}, ${n} times each`);
  const wide = Math.max(18, ...rows.map((r) => r.name.length + 2));
  const line = (r) => `  ${r.name.padEnd(wide)}${share(r.won, r.n).padStart(5)}${r.cogs.map((c) => share(c, r.n).padStart(16)).join('')}${(r.secs === null ? '-' : `${r.secs.toFixed(1)} s`).padStart(10)}${String(r.spent ?? '-').padStart(7)}  ${r.whys.slice(0, 2).map(([w, k]) => `${w} (${k})`).join(', ')}`;
  print(`  ${'solution'.padEnd(wide)}  won${def.cogs.map((k) => cogSign(k, 0, def).padStart(16)).join('')}    median  spent  lost because`);
  for (const r of rows.filter((q) => !q.trivial)) print(line(r));
  print('  -- without thinking (first rig, nothing spent):');
  for (const r of rows.filter((q) => q.trivial)) print(line(r));
  if (flag('list')) for (const r of rows) for (const q of r.list) print(`  ${r.name}, hands ${q.seed}: ${q.result?.won ? `won ${(q.result.ticks / 60).toFixed(1)} s ${q.result.cogs.map((c) => (c ? 'x' : '.')).join('')}` : lostBy(q)}`);
  if (only) return;

  const good = rows.filter((r) => !r.trivial), faults = [], rules = rulesOf(id), ok = rules['trivial-ok'], [least, most] = winsOf(rules), best = Math.max(0, ...good.map((r) => r.won / r.n));
  if (good.length < TWO) faults.push(`${good.length} solutions in tools/missions/${id}: at least ${TWO} are needed`);
  if (best < least) faults.push(`no solution wins ${share(least, 1)} of the time`);
  if (best > most) faults.push(`the best solution wins ${share(best, 1)} of the time: at most ${share(most, 1)} is wanted here`);
  for (const r of good) if (r.won === 0) faults.push(`the solution ${r.name} never wins`);
  def.cogs.forEach((k, i) => { if (!good.some((r) => r.cogs[i] / r.n >= EARNED)) faults.push(`no solution earns "${cogSign(k, 0, def)}" ${EARNED * 100}% of the time`); });
  for (const r of rows) if (r.trivial && r.won / r.n >= BY_LUCK && !(ok === true || (Array.isArray(ok) && ok.includes(r.name)))) faults.push(`"${r.name}" wins without thinking (${share(r.won, r.n)})`);
  if (rules.wins) print(`(Wanted here: the best solution wins ${share(least, 1)} to ${share(most, 1)}.)`);
  print(...(faults.length ? ['NOT GOOD:', ...faults.map((f) => `  ${f}`)] : ['ALL GOOD']));
  // (The table shows average hands with all solutions; other runs are only looked at.)
  if (skill === 'average' && by === 'mouse') save(solvedOf(id), JSON.stringify({ stamp: stampOf(m), n, faults, rows: rows.map((r) => ({ ...r, list: undefined })) }));
  if (faults.length) process.exitCode = 1;
}

/** The mission can be won with such hands if its best solution wins so often; and with luck and patience from here on. */
const SURE = 0.5, LUCKY = 0.2;
const LEVELS = ['casual', 'average', 'good'];
/** Every stored solution many times with three kinds of hands: what a mission asks of its player, apart from finding out how. */
async function skillNeeded(team) {
  const n = Number(flag('n', 20)), missions = (await team.ask('missions')).filter((m) => (!id || m.id.startsWith(id)) && solutionsOf(m.id).length);
  if (!missions.length) stop('No mission of that name has solutions.');
  const rows = [['mission', 'title', ...LEVELS.map((l) => `${l}: best (cogs)`), 'needs', 'solutions: casual / average / good']];
  await Promise.all(missions.map(async (m) => {
    const best = {}, cogs = {}, each = {};
    await Promise.all(LEVELS.flatMap((level) => solutionsOf(m.id).map(async (s) => {
      const parts = [];
      for (let k = 0; k < n; k += 4) parts.push(team.ask('many', { id: m.id, text: s.text, skill: level, by, seeds: Array.from({ length: Math.min(4, n - k) }, (_, i) => k + i + 1) }));
      const won = (await Promise.all(parts)).flat().filter((r) => r.result?.won);
      (each[s.name] ??= {})[level] = won.length / n;
      best[level] = Math.max(best[level] ?? 0, won.length / n);
      // (How many of the four are within reach: of each the solution that earns it most often.)
      for (let i = 0; i < 4; i++) { const c = (cogs[level] ??= [0, 0, 0, 0]); c[i] = Math.max(c[i], won.filter((r) => r.result.cogs[i]).length / n); }
    })));
    const enough = LEVELS.find((l) => best[l] >= SURE), lucky = LEVELS.find((l) => best[l] >= LUCKY);
    rows.push([m.id, m.title, ...LEVELS.map((l) => `${share(best[l], 1)} (${cogs[l].filter((c) => c >= LUCKY).length})`), enough ?? (lucky ? `luck, with ${lucky} hands` : 'more than good hands'),
      Object.entries(each).map(([name, r]) => `${name} ${LEVELS.map((l) => Math.round(r[l] * 100)).join('/')}`).join(', ')]);
  }));
  const [head, ...list] = rows;
  list.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const wide = head.map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  for (const r of [head, ...list]) print(r.map((q, i) => q.padEnd(wide[i])).join('  ').trimEnd());
  print(`(${n} pairs of hands for each. In brackets: cogs that some solution earns in ${LUCKY * 100}% of its tries. This says how skilled the hands have to be once one knows how; finding out how is what the players' tries show.)`);
}

async function table(team) {
  const rows = [['mission', 'title', 'solutions, won with average hands', 'cogs at best', 'rules', 'players: tries to the first win, cogs']];
  for (const m of await team.ask('missions')) {
    const def = JSON.parse(m.def), dir = join(TESTS, m.id), f = solvedOf(m.id), last = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
    const good = last?.rows.filter((r) => !r.trivial) ?? [], names = solutionsOf(m.id);
    const players = !existsSync(dir) ? [] : readdirSync(dir).filter((q) => q.endsWith('.jsonl')).map((q) => {
      const tries = readFileSync(join(dir, q), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), first = tries.find((t) => t.won);
      return `${q.slice(0, -6)} ${first ? first.n : `not in ${tries.length}`}, ${[0, 1, 2, 3].filter((i) => tries.some((t) => t.cogs[i])).length} of 4`;
    });
    rows.push([m.id, m.title, last ? good.map((r) => `${r.name} ${share(r.won, r.n)}`).join(', ') || 'none' : names.length ? `${names.length}, never run` : 'none', last ? def.cogs.map((k, i) => `${k.t} ${share(Math.max(0, ...good.map((r) => r.cogs[i] / r.n)), 1)}`).join(', ') : '-', !last ? '-' : last.stamp !== stampOf(m) ? 'changed' : last.faults.length ? 'NOT GOOD' : 'good', players.join('; ') || '-']);
  }
  const wide = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  for (const r of rows) print(r.map((q, i) => q.padEnd(wide[i])).join('  ').trimEnd());
  print('(From the last "solve" of each mission. "changed": the mission or a solution is not the same any more, so run it again.)');
}

async function hands(team) {
  const { report } = await import('./playmission/check.mjs'), { lines, faults } = await report(team, skill);
  print(...lines, faults ? `${faults} LIMITS DO NOT HOLD` : 'All limits hold.');
  if (faults) process.exitCode = 1;
}

const COMMANDS = { look, 'check-build': checkBuild, try: tryIt, solve, skill: skillNeeded, table, hands };
const run = COMMANDS[command];
if (!run) { print(...readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3))); process.exit(command ? 1 : 0); }
let source = null, team = null;
try {
  source = await bundle(flag('root') ? resolve(String(flag('root'))) : ROOT);
  team = crew(source.file, ['solve', 'skill', 'hands'].includes(command) ? Number(flag('jobs', Math.max(1, Math.floor(cpus().length / 2)))) : 1);
  await run(team);
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  print(e.message);
  if (flag('trace')) print(e.inner ?? e.stack);
  process.exitCode = 1;
} finally { await team?.close(); source?.drop(); }
