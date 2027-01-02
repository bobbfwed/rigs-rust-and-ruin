// Plays the missions of the campaign on the running page, as a player would: opens the tile, builds a stored solution (tools/missions) with the
// tiles of the shop, and plays it with the simulated human hands of tools/playmission, which here press real keys, move the real mouse, or put
// down real fingers. tools/playmission.mjs says whether a mission can be won; this says whether the page lets one do it.
//   npx vite --port 5192 --strictPort        (in another window)
//   node tools/playpage.mjs <mission | s1 | s2 | s3 | all> [more of them] [mouse|touch] [http://localhost:5173/]
//     [--cogs]              goes for all three challenges of each mission, with as few solutions as it takes, one after the other in the same browser,
//                           until all four cogs are there; then the tile has to show them, also after a reload
//     [--tries=5]           tries for each mission, each with other hands: they are never twice the same, so nothing wins always. With --cogs: for each
//                           cog and solution (12, and more for a cog that is rare in the tool too)
//     [--rate]              plays all the tries, also after a win, and counts: to compare with how often the same solution wins in the tool
//     [--less=0]            ms taken off the time from seeing to acting. In playmission.mjs an act counts at the very next tick; on the page the browser and
//                           the way through the session take some 35 ms more with a mouse and 70 with touch. 50 makes up for that
//     [--solution=name]     not the most reliable one of the last `playmission.mjs solve`, but this one
//     [--pages=3]           so many browsers at once. A battle runs in real time: on a busy computer the inputs come late, and tries are lost by that
//     [--seed=0]            begins with other hands
//     [--out=folder]        a picture from the middle of every battle, one of the card, and what happened in each try, in words
//                           (Taking a picture stops the browser for a moment. With touch a press at that very moment may be lost, so leave it out where only the result counts.)
//     [--shots=20,30.5]     more pictures into that folder, at these seconds of the battle
//     [--look=4940,700,0.8] ... of this place in the world, and how large, instead of the own rig: the picture goes there for a moment
//     [--size=844x390]
// For each mission it is also checked: the tile opens it; title, goal and challenges are to be seen; the first rig stands as the tool says; what is
// built is what the solution builds; the clock on the page is that of the battle; the card gives the cogs and the time of the result; "Next mission"
// leads on; and all of it is still there after a reload. Ends with an error if a mission is not won or one of these is wrong.
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openHere, sleep } from './page.mjs';
import { makeBuilding, rest } from './playpage/build.mjs';
import { makeFingers } from './playpage/fingers.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), SOLUTIONS = join(ROOT, 'tools', 'missions');
const args = process.argv.slice(2), opt = (n, or = null) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? or;
const touch = args.includes('touch'), who = touch ? 'touch' : 'mouse', base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const wanted = args.filter((a) => /^(all|s\d(m\d\d)?)$/.test(a)), out = opt('out') && resolve(opt('out')), forCogs = args.includes('--cogs'), tries = Number(opt('tries', forCogs ? 12 : 5)), seed0 = Number(opt('seed', 0)), rate = args.includes('--rate'), less = Number(opt('less', 0));
const [width, height] = opt('size', touch ? '844x390' : '1440x900').split('x').map(Number);
const moments = (opt('shots') ?? '').split(',').filter(Boolean).map(Number);
if (!wanted.length) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport')[0]); process.exit(2); }

/** The solutions of a mission and how often they won in the tool; the best first. Of equals the one that builds more: it needs more of the page. */
function solutionsOf(id) {
  const file = join(ROOT, '.claude', 'playtests', '_solve', `${id}.json`), names = readdirSync(join(SOLUTIONS, id)).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4));
  const rows = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).rows.filter((r) => !r.trivial) : [];
  return names.map((name) => { const r = rows.find((q) => q.name === name); return { name, rate: r ? r.won / r.n : 0, cogs: r ? r.cogs.map((q) => q / r.n) : [0, 0, 0], spent: r?.spent ?? 0, secs: r?.secs ?? 30 }; }).sort((a, b) => b.rate - a.rate || b.spent - a.spent || (a.name < b.name ? -1 : 1));
}
/** What runs in the page: the hands, the eyes and the solution. */
async function insideOf(id, name) {
  const contents = `import * as inside from './tools/playpage/inside.mjs'; import * as solution from './tools/missions/${id}/${name}.mjs'; import { missionById } from './src/sim/index';
    window.__inside = { ...inside, steps: inside.stepsOf('${id}', solution), first: inside.firstRig('${id}'), def: missionById('${id}'), play: o => inside.playNext('${id}', solution, o) };`;
  return (await build({ stdin: { contents, resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'iife', write: false, logLevel: 'error' })).outputFiles[0].text;
}

const screen = (t, s) => t.until(`window.__app?.screen==="${s}"&&document.body.dataset.screen==="${s}"`, 20000);
const planning = (t, id) => t.until(`__app.mission==="${id}"&&__app.room?.phase==="planning"&&!!window.__game?.ed&&!__game.summary`, 20000);
async function load(t) { await t.send('Page.reload'); await sleep(700); if (!await t.until('document.readyState==="complete"&&!!window.__app&&!!document.body.dataset.screen', 30000)) throw new Error('the page did not come'); await sleep(300); }
/** What can be seen of these elements: their words, or null for one that is outside the window or lies under something. */
const seen = (t, selector) => t.ev(`[...document.querySelectorAll('${selector}')].map(e=>{const r=e.getBoundingClientRect(),was=e.style.pointerEvents;
  // (The title lets the mouse through, and would not be found at its own place.)
  e.style.pointerEvents='auto';const o=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);e.style.pointerEvents=was;
  return r.width>0&&r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&e.contains(o)?e.textContent||e.dataset.goal:null})`);
const inList = async (t, id) => { if (await t.ev('__app.screen') === 'campaign') await toSection(t, id); return t.ev(`(()=>{const e=document.querySelector('[data-mission="${id}"]'),m=__app.campaign.mission('${id}');return {open:e?.dataset.open,cogs:e?.querySelectorAll('.cog.on').length,bits:m.cogs,best:m.best,least:m.least,tries:m.tries,fails:m.fails,build:m.build?.length??0}})()`); };

/** Opens the missions of its section, as a player does. */
async function toSection(t, id) {
  const n = Number(id[1]) - 1;
  if (await t.ev('__app.state.section') === n) return;
  if (await t.ev('__app.state.section') !== null) { await t.press('[data-do="to-sections"]'); await sleep(200); }
  await t.press(`[data-section="${n}"]`); await t.until(`!!document.querySelector('[data-mission="${id}"]')`, 4000); await sleep(250);
}

/** Says what is wrong, and keeps it for the table. */
const judge = (row, say) => (text) => { row.wrong.push(text); say(`  WRONG: ${text}`); };

/** Opens the mission by its tile, and looks at what is to be seen before anything is done. Gives its definition. */
async function open(t, row, wrong) {
  const { id } = row;
  // --- as somebody who got this far: everything before it is won with all cogs. (The very first mission begins with nothing, hints and all.)
  await t.ev('localStorage.clear()'); await load(t);
  const ids = await t.ev('__app.campaign.ids'), missions = Object.fromEntries(ids.slice(0, ids.indexOf(id)).map((m) => [m, { cogs: 15, cogs2: 15, tries: 1, fails: 0 }]));
  if (ids.indexOf(id) > 0) { await t.ev(`localStorage.setItem('rrr.campaign',${JSON.stringify(JSON.stringify({ v: 1, missions }))});localStorage.setItem('rrr.hint-part','1');localStorage.setItem('rrr.hands','2:fly,drive,fire,hop')`); await load(t); }
  await t.menu('campaign'); if (!await screen(t, 'campaign')) throw new Error('the list did not open');
  await sleep(300);
  if ((await inList(t, id)).open !== 'true') wrong('its tile is closed, although everything before it is won');
  await t.press(`[data-mission="${id}"]`); if (!await planning(t, id)) throw new Error('the tile does not open the mission');
  await t.ev(`${await insideOf(id, solutionsOf(id)[0].name)};1`);
  const def = await t.ev('__inside.def');

  // --- what is to be seen before anything is done
  await sleep(500);
  const title = await seen(t, '[data-title]'), goals = await seen(t, '[data-goal]');
  if (!title[0]?.includes(def.title)) wrong(`the title is not to be seen: ${JSON.stringify(title)}`);
  if (goals.length !== 4 || goals.includes(null)) wrong(`of the goal and its three challenges are to be seen: ${JSON.stringify(goals)}`);
  await t.ev('__game.side.endLook(__game.ed)'); await rest(t); await sleep(300);
  const first = await t.ev('__inside.first'), stands = first.find((l) => l.startsWith('stands')), folds = await t.ev('!__game.ed.stable&&__game.ed.moved>8');
  // (Some first rigs are meant to be bad: then both have to say so.)
  if (/^stands: yes/.test(stands) && folds) wrong(`the page says that the first rig folds, the tool: ${stands}`);
  row.first = stands;
  return def;
}

/** Builds a solution on the rig as it stands there now, the first one. False if that does not go. */
async function construct(t, row, name, wrong) {
  const { id } = row;
  await t.ev(`${await insideOf(id, name)};1`);
  const steps = await t.ev('__inside.steps');
  if (steps.refused.length) throw new Error(`the solution itself is refused: ${steps.refused[0]}`);
  const bad = await makeBuilding(t).build(steps.steps);
  if (bad) { wrong(`cannot be built: ${bad}`); if (out) await t.picture(join(out, `${id}-${who}-build.png`)); return null; }
  // Which way a gun is bolted on cannot be chosen on the page: it points as the page points it. That narrows where it can aim.
  const mine = new Map(await t.ev('__inside.facingsNow()'));
  row.turned = steps.facings.filter(([at, f]) => mine.get(at) !== f).map(([at, f]) => `${f} -> ${mine.get(at)}`);
  return steps;
}

/** One battle with the rig that stands there, from "Go" to the card. `n`: which try it is; the hands are others each time. */
async function battle(t, fingers, row, { n, pick, def }, say, wrong) {
  const { id } = row;
  const ended = fingers.begin();
  await t.ev(`__inside.play(${JSON.stringify({ seed: seed0 + n, touch, less })})`);
  await t.press('[data-do="ready"]');
  if (!await t.until('__told.begun', 15000)) throw new Error('no battle');
  const pictures = [...(out && !(forCogs && touch) ? [{ at: Math.max(2, pick.secs / 2), name: `${id}-${who}` }] : []), ...moments.map((at) => ({ at, name: `${id}-${who}-try${n}-${at}s`, look: opt('look') }))].sort((a, b) => a.at - b.at);
  for (const p of out ? pictures : []) { await t.until(`__game.battle?.tick>=${p.at * 60}||__told.over`, 200000); if (!await t.ev('__told.over')) await pictureOf(t, join(out, `${p.name}.png`), p.look); }
  if (await Promise.race([ended.then(() => true), sleep((def.secs + 60) * 1000).then(() => false)]) === false) throw new Error('the battle does not end');
  await fingers.rest();
  if (!await t.until('!!document.querySelector("[data-sheet=try]")', 20000)) throw new Error(`no card after try ${n}: ${await t.ev('JSON.stringify({result:__told.result,phase:__app.room?.phase,round:__app.room?.match?.round,tried:__app.tried&&[__app.tried.round,__app.tried.result],kept:{...__app.campaign.mission(__app.mission),build:0},last:__told.lines().slice(-4)})')}`);
  await sleep(1500);
  const told = await t.ev('({...__told,lines:__told.lines(),late:__told.late.map(Math.round).sort((a,b)=>a-b)})'), r = told.result;
  const card = await t.ev(`(()=>{const c=document.querySelector("[data-sheet=try]");return {won:c.dataset.won==='true',head:c.querySelector("h2").textContent,cogs:[...c.querySelectorAll("[data-cog]")].map(e=>e.dataset.has==='true'),time:c.querySelector("[data-time]")?.textContent??null,numbers:c.querySelector(".numbers")?.textContent??'',next:c.querySelector("[data-do=next]")!==null,fits:(b=>b.x>=0&&b.y>=0&&b.right<=innerWidth&&b.bottom<=innerHeight)(c.getBoundingClientRect())}})()`);
  const late = told.late, at = (q) => late[Math.min(late.length - 1, Math.floor(late.length * q))] ?? 0;
  const lags = [...told.lag].sort((a, b) => a - b), ticks = (q) => lags[Math.min(lags.length - 1, Math.floor(lags.length * q))] ?? 0;
  row.wins = (row.wins ?? 0) + Number(r.won);
  Object.assign(row, { won: row.wins > 0, why: r.why, secs: r.ticks / 60, cogs: card.cogs, fps: Math.round((told.frames * 1000) / told.ms), pace: told.ticks / 60 / (told.ms / 1000), late: at(0.5), lateMost: at(1), inputs: fingers.count });
  say(`  try ${n}: ${r.won ? `won after ${r.time}` : `lost (${r.why}) after ${r.time}`}, "${card.head}", cogs ${card.cogs.map(Number).join('')}, ${row.fps} fps, ${fingers.count} inputs ${at(0.5)} ms late (at most ${at(1)}: ${told.latest}) and ${ticks(0.5)} ticks (at most ${ticks(1)}) until they count, clock ${told.clocks ? `off by ${told.clock} s` : 'not shown'}${told.covered ? `, ${told.covered} shots with Space` : ''}`);
  if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, `${id}-${who}-try${n}.txt`), `${pick.name}, hands ${seed0 + n}: ${r.won ? 'won' : `lost (${r.why})`}\n${told.lines.join('\n')}\n`); if (r.won) await t.picture(join(out, `${id}-${who}-card.png`)); }

  if (told.error) wrong(`the solution stopped: ${told.error.slice(0, 300)}`);
  for (const f of new Set(fingers.faults)) wrong(`an input could not be done: ${f}`);
  if (told.never.length) wrong(`never arrived at the page: ${told.never.join(', ')}`);
  if (told.clock > 1) wrong(`the clock on the page is off by ${told.clock} s`);
  if (row.pace < 0.97) say(`  (the battle ran at ${Math.round(row.pace * 100)}% of its speed: this computer is busy)`);
  if (card.won !== r.won) wrong(`the card gives ${JSON.stringify(card)}, the result is ${JSON.stringify(r)}`);
  if (r.won && (card.time !== r.time || !card.numbers.includes(String(r.spent)))) wrong(`the card says ${card.numbers}, the result is ${r.time} and ${r.spent}`);
  if (!card.fits) wrong('the card does not fit on the screen');
  return { r, card };
}

/** From the card back to building, with the same rig. (The page may have two buttons for it, one of which goes straight into the next battle.) */
async function toBuilding(t, id) {
  await t.press(await t.at('[data-sheet="try"] [data-do="build"]') ? '[data-sheet="try"] [data-do="build"]' : '[data-sheet="try"] [data-do="again"]');
  if (!await planning(t, id)) throw new Error('the card does not lead back to building');
  await rest(t);
}
/** Whether the rig is still what was built. */
async function sameRig(t, steps, wrong) { const { want } = steps.steps.at(-1) ?? {}; if (want && await t.ev('JSON.stringify(__inside.rigNow())') !== JSON.stringify(want)) wrong('after the card the rig is not the same any more'); }

async function playMission(t, fingers, row, say) {
  const { id } = row, all = solutionsOf(id), pick = opt('solution') ? all.find((q) => q.name === opt('solution')) : all[0], wrong = judge(row, say), errors = t.errors.length;
  if (!pick) throw new Error(`there is no solution ${opt('solution')}`);
  Object.assign(row, { solution: pick.name, rate: pick.rate });
  const def = await open(t, row, wrong), steps = await construct(t, row, pick.name, wrong);
  for (let n = 1; steps && n <= tries; n++) {
    row.n = n;
    const { r, card } = await battle(t, fingers, row, { n, pick, def }, say, wrong);
    if (!rate && card.cogs.join() !== r.cogs.join()) wrong(`the card gives ${JSON.stringify(card)}, the result is ${JSON.stringify(r)}`);
    if (r.won && !rate) { await afterwards(t, id, { r, card, steps: steps.steps.length, n }, wrong); break; }
    await toBuilding(t, id);
    await sameRig(t, steps, wrong);
  }
  consoleOf(t, errors, row, wrong);
}
function consoleOf(t, errors, row, wrong) { for (const e of row.errors = t.errors.slice(errors)) wrong(`error in the console: ${e.slice(0, 300)}`); }

// --- all cogs of a mission -----------------------------------------------------------------------------------------------------

/** A solution that earns a cog less often than this in the tool is not tried for it. */
const HARDLY = 0.04;
/** So many tries for a cog of this rate: enough that bad luck alone fails once in a hundred times, but never less than `--tries`. */
const patience = (p) => Math.max(tries, Math.ceil(Math.log(0.01) / Math.log(1 - Math.min(0.99, p))));
const bitsOf = (cogs) => cogs.reduce((m, on, i) => m | (on ? 1 << i : 0), 0);

/**
 * Goes for all three challenges. It takes the solution that promises most of what is still missing, plays it until it has brought the cogs it was
 * taken for, takes everything off again and goes on with the next. A cog counts only when the card and the saved progress both have it.
 */
async function playCogs(t, fingers, row, say) {
  const { id } = row, all = solutionsOf(id), wrong = judge(row, say), errors = t.errors.length, def = await open(t, row, wrong);
  /** By challenge: how it was earned, and what was tried for it: solution and tries. */
  Object.assign(row, { got: [null, null, null], spentOn: [[], [], []], n: 0 });
  const missing = () => [0, 1, 2].filter((i) => !row.got[i]), used = new Set();
  let had = 0, last = null;
  while (missing().length) {
    // What each solution is still worth, and what it would be taken for: cogs that no other earns twice as often, and for which it has not been played in vain.
    const free = all.map((q) => ({ ...q, cogs: q.cogs.map((p, i) => (used.has(`${q.name} ${i}`) ? 0 : p)) })), best = (i) => Math.max(0, ...free.map((q) => q.cogs[i]));
    const open0 = missing().filter((i) => best(i) >= HARDLY);
    if (!open0.length) break;
    const worth = (q) => open0.reduce((sum, i) => sum + q.cogs[i], 0), pick = free.reduce((a, b) => (worth(b) > worth(a) ? b : a)), goals = open0.filter((i) => pick.cogs[i] >= Math.max(HARDLY, best(i) / 2));
    for (const i of goals) used.add(`${pick.name} ${i}`);
    if (last) {
      await toBuilding(t, id);
      if (await t.ev('__game.ed.model.build.length') > 0) {
        if (!await t.at('[data-do="start-over"]')) { await t.press('[data-do="menu"]'); await sleep(250); }
        await t.press('[data-do="start-over"]'); await sleep(300); await rest(t);
      }
    }
    say(` ${pick.name}, for ${goals.map((i) => `challenge ${i + 1} (${Math.round(pick.cogs[i] * 100)}%)`).join(' and ')}`);
    const steps = await construct(t, row, pick.name, wrong);
    if (!steps) { last = null; await t.ev("(()=>{const m=__game.ed.model;while(m.canUndo)__game.ed.undo()})()"); continue; }
    for (let k = 1; goals.some((i) => !row.got[i] && k <= patience(pick.cogs[i])); k++) {
      if (k > 1) { await toBuilding(t, id); await sameRig(t, steps, wrong); }
      row.n++;
      last = await battle(t, fingers, row, { n: row.n, pick, def }, say, wrong);
      const { r, card } = last, now = had | bitsOf(r.cogs), kept = (await inList(t, id)).bits;
      for (const i of goals) row.spentOn[i] = [...row.spentOn[i].filter(([name]) => name !== pick.name), ...(row.got[i] ? [] : [[pick.name, k]])];
      if (bitsOf(card.cogs) !== now || kept !== now) wrong(`cogs so far ${had}, this try ${bitsOf(r.cogs)}, but the card has ${bitsOf(card.cogs)} and the progress ${kept}`);
      for (let i = 0; i < 3; i++) if (!row.got[i] && r.cogs[i + 1] && card.cogs[i + 1] && kept & (2 << i)) row.got[i] = { name: pick.name, k, rate: pick.cogs[i] };
      had = now;
    }
  }
  // All of it on the tile, now and after a reload.
  row.won = missing().length === 0;
  if (await t.at('[data-sheet="try"] [data-do="missions"]')) await t.press('[data-sheet="try"] [data-do="missions"]'); else { await t.press('[data-do="menu"]'); await sleep(200); await t.press('[data-do="leave"]'); }
  if (!await screen(t, 'campaign')) wrong('the way back to the list does not work');
  const count = [0, 1, 2, 3].filter((i) => had & (1 << i)).length;
  for (const when of ['', 'after a reload ']) {
    if (when) { await load(t); if (await t.ev('__app.screen') !== 'campaign') { await t.menu('campaign'); await screen(t, 'campaign'); } }
    await sleep(300);
    const q = await inList(t, id);
    row.tile = q.cogs;
    if (q.cogs !== count || q.bits !== had || q.tries !== row.n) wrong(`${when}the tile shows ${q.cogs} cogs, saved are ${q.bits} and ${q.tries} tries; earned were ${had} in ${row.n} tries`);
  }
  if (out) await t.picture(join(out, `${id}-${who}-tile.png`));
  consoleOf(t, errors, row, wrong);
}

/** A picture of the battle; `look`: of another place than where the player is. */
async function pictureOf(t, file, look) {
  if (look) { await t.ev(`__game.cam.follow='free';__game.pic.r.camera.lookAt(${look});__game.pic.r.camera.snap()`); await sleep(50); }
  await t.picture(file);
  if (look) await t.ev("__game.cam.follow='me'");
}

/** After a win: on to the next mission, back to the list, and all of it again after a reload. */
async function afterwards(t, id, { r, card, steps, n }, wrong) {
  if (card.next) {
    const next = await t.ev(`__app.campaign.next('${id}')`);
    await t.press('[data-do="next"]');
    if (!await planning(t, next)) wrong(`"Next mission" does not open ${next}`);
    await sleep(300); await t.press('[data-do="menu"]'); await sleep(200); await t.press('[data-do="leave"]');
  } else await t.press('[data-do="missions"]');
  if (!await screen(t, 'campaign')) { wrong('the way back to the list does not work'); return; }
  const bits = r.cogs.reduce((m, on, i) => m | (on ? 1 << i : 0), 0), good = (q) => q.open === 'true' && q.bits === bits && q.cogs === r.cogs.filter(Boolean).length && q.best === r.ticks && q.least === r.spent && q.tries === n && q.fails === n - 1 && (q.build > 0) === (steps > 0);
  await sleep(200);
  const a = await inList(t, id); if (!good(a)) wrong(`the list has ${JSON.stringify(a)}, the result was ${JSON.stringify(r)}`);
  await load(t);
  if (await t.ev('__app.screen') !== 'campaign') { await t.menu('campaign'); await screen(t, 'campaign'); }
  await sleep(200);
  const b = await inList(t, id); if (!good(b)) wrong(`after a reload the list has ${JSON.stringify(b)}, the result was ${JSON.stringify(r)}`);
}

/** One browser, which plays one mission after the other until none is left. */
async function lane(todo, rows) {
  const { pages: [t], close } = await openHere({ urls: [`${base}?debug`], touch, width, height, gpu: true });
  try {
    if (!await t.until('!!window.__app&&!!document.body.dataset.screen', 60000)) throw new Error(`there is no game at ${base}`);
    const fingers = await makeFingers(t, touch);
    while (todo.length) {
      const id = todo.shift(), lines = [], row = { id, who, won: false, n: 0, wrong: [] };
      try { await (forCogs ? playCogs : playMission)(t, fingers, row, (l) => lines.push(l)); } catch (e) {
        row.won = false; row.wrong.push(e.message); lines.push(`  STOPPED: ${e.message}`);
        if (out) await t.picture(join(out, `${id}-${who}-stopped.png`)).catch(() => 0);
        await fingers.rest();
      }
      rows.push(row);
      // (All lines of a mission together: others are played at the same time.)
      if (forCogs) { console.log([`${id} ${who}: ${row.won ? 'ALL COGS' : 'NOT ALL COGS'} after ${row.n} tries; the tile shows ${row.tile ?? '?'} of 4`, ...lines].join('\n')); continue; }
      console.log([`${id} ${who} ${row.solution ?? ''} (${Math.round((row.rate ?? 0) * 100)}% in the tool): ${rate ? `won ${row.wins ?? 0} of ${row.n}` : row.won ? `WON at try ${row.n}` : 'NOT WON'}${row.turned?.length ? `; guns that cannot be bolted on as the solution has them: ${row.turned.join(', ')}` : ''}`, ...lines].join('\n'));
    }
  } finally { await close(); }
}

const src = readFileSync(join(ROOT, 'src', 'sim', 'missions', 'index.ts'), 'utf8'), LIST = src.slice(src.indexOf('MISSIONS: readonly')).split('];')[0].match(/s\dm\d\d/g);
const todo = LIST.filter((id) => wanted.some((w) => w === 'all' || id.startsWith(w))), rows = [], many = Math.min(todo.length, Number(opt('pages', 1)));
if (!todo.length) { console.log(`There is no mission ${wanted.join(' ')}.`); process.exit(2); }
await Promise.all(Array.from({ length: many }, () => lane(todo, rows)));
rows.sort((a, b) => LIST.indexOf(a.id) - LIST.indexOf(b.id));
if (forCogs) {
  const cell = (r, i) => { const g = r.got?.[i], tried = r.spentOn?.[i]?.map(([name, k]) => `${name} ${k}x`).join(', '); return g ? `${g.name}, try ${g.k} (${Math.round(g.rate * 100)}%)` : `NOT EARNED: ${tried || 'not tried'}`; };
  console.log(`\nmission  ${who}  tile  tries  ${['first challenge', 'second challenge', 'third challenge'].map((q) => q.padEnd(34)).join('')}wrong   (in brackets: how often that solution earns the cog in the tool)`);
  for (const r of rows) console.log(`${r.id}    ${who}  ${r.tile ?? '?'}/4  ${String(r.n).padStart(5)}  ${[0, 1, 2].map((i) => cell(r, i).padEnd(34)).join('')}${r.wrong.length || ''}`);
  const got = rows.reduce((sum, r) => sum + (r.got?.filter(Boolean).length ?? 0), 0), bad = rows.some((r) => r.wrong.length);
  console.log(`${got} of ${rows.length * 3} challenge cogs earned with ${who}${bad ? ', with something wrong' : ''}`);
  process.exit(got < rows.length * 3 || bad ? 1 : 0);
}
console.log(`\nmission  ${who}  solution            won at try  seconds  cogs   fps  late (most) ms  wrong`);
for (const r of rows) console.log(`${r.id}    ${who}  ${(r.solution ?? '-').padEnd(20)}${(r.won ? `${r.n}` : `no, of ${r.n}`).padEnd(12)}${(r.secs?.toFixed(1) ?? '-').padStart(7)}  ${(r.cogs?.map(Number).join('') ?? '-').padEnd(5)}${String(r.fps ?? '-').padStart(5)}  ${`${r.late ?? '-'} (${r.lateMost ?? '-'})`.padEnd(14)}  ${r.wrong.length || ''}`);
const lost = rows.filter((r) => !r.won).length, faulty = rows.filter((r) => r.wrong.length).length;
console.log(`${rows.length - lost} of ${rows.length} won with ${who}${faulty ? `, ${faulty} with something wrong` : ''}`);
process.exit(lost || faulty ? 1 : 0);
