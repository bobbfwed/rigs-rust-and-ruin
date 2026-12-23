// Plays a whole solo match against bots through the page, by its own controls: aims, copies its orders,
// mends, presses Ready, skips the rest of each battle after a moment, reads the summary.
//   node tools/playmatch.mjs [mouse|touch] [http://localhost:5173/] [--size=...] [--watch=<ms of each battle>] [--picture=<file>]
//     [--map=shelf] [--seats=8]
// At the end: the longest time the page did not answer (one task on its main thread), by phase of the match.
import { openPage, sleep, startSolo } from './page.mjs';

const args = process.argv.slice(2);
const touch = args.includes('touch');
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const [width, height] = opt('size', touch ? '844x390' : '1600x900').split('x').map(Number);
const watch = Number(opt('watch', '1500'));
const t = await openPage({ url: `${base}?t=local&debug`, touch, width, height });
const small = height < 520;
let code = 0;
const lane = (id, s) => t.ev(`(()=>{const e=document.querySelector('[data-lane="${id}"]');if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+12+(r.width-24)*${s}/20,r.y+r.height/2]})()`);
const open = async (id) => { await t.press(small ? `[data-lane-tab="${id}"]` : `[data-lane-label="${id}"]`); await sleep(500); };
try {
  await startSolo(t, { planMs: 0, playerCount: Number(opt('seats', '4')), ...(opt('map', '') ? { map: opt('map', '') } : {}) });
  // Every task longer than 50 ms, with the round and phase it ended in.
  await t.ev(`window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__long.push([Math.round(e.duration),__app.room?.match?.round??0,__app.room?.phase??''])}).observe({type:'longtask'})`);
  let rounds = 0, bets = 0, watched = 0, lastSeated = false;
  while (rounds < 30) {
    if (await t.ev('__app.room.phase') === 'finished') break;
    rounds++;
    const seated = await t.ev('!!__game.ed');
    lastSeated = seated;
    if (seated) {
      if (await t.at('[data-do="copy"]')) await t.press('[data-do="copy"]');
      if (await t.at('[data-do="mend-all"]')) await t.press('[data-do="mend-all"]');
      if (rounds === 1) {
        const guns = await t.ev(`[...document.querySelectorAll('${small ? '[data-lane-tab^=p]' : '[data-lane-label^=p]'}')].map(e=>e.dataset.laneTab||e.dataset.laneLabel)`);
        for (const g of guns) {
          await open(g); await t.tap(...await lane(g, 2)); await sleep(500);
          const h = await t.ev('(()=>{const h=__game.ed.handle;return h?[h.x,h.y]:null})()');
          if (h) await t.drag(h, [h[0], h[1] - 18]);
          await open(g); for (const s of [8, 14]) await t.tap(...await lane(g, s));
        }
      }
      await t.ev('__game.ed.clear();__game.ed.showRig();__game.changed()');
      await sleep(300);
      await t.press('[data-do="ready"]');
    }
    else if (await t.at('[data-do^="bet-"]')) {
      await t.press('[data-do^="bet-"]');
      if (!await t.until('__app.myBet!==null && !!document.querySelector(".bet.on")', 4000)) throw new Error('the bet was not taken');
      if (bets++ === 0 && opt('picture', '')) await t.picture(opt('picture', '').replace(/\.png$/, '-bet.png'));
    }
    if (!await t.until('__app.room.phase!=="planning"', 30000)) throw new Error('no battle came');
    await sleep(watch);
    if (!seated) {
      // Out: watching, one battle after the other.
      const r = await t.ev('__app.room.match.round');
      watched++;
      if (watched === 1 && await t.at('[data-do="double"]')) { await t.press('[data-do="double"]'); if (await t.ev('__app.state.online.runner.rate') !== 2) throw new Error('watching twice as fast does not work'); }
      if (watched === 3 && await t.at('[data-do="rush"]')) { await t.press('[data-do="rush"]'); if (!await t.until('__app.room.phase==="finished"', 120000)) throw new Error('running to the end did not reach it'); console.log('ran to the end'); break; }
      if (await t.at('[data-do="skip"]')) await t.press('[data-do="skip"]');
      if (!await t.until(`__app.room.phase==="finished" || __app.room.match.round>${r} || !!__game?.summary`, 60000)) throw new Error('the battle did not end for somebody watching');
      if (await t.at('[data-do="close-summary"]')) await t.press('[data-do="close-summary"]');
      console.log(`round ${rounds}: watched`);
      continue;
    }
    if (await t.at('[data-do="skip"]')) await t.press('[data-do="skip"]');
    if (!await t.until('!!__game?.summary || __app.room.phase==="finished"', 40000)) throw new Error('the battle did not end');
    console.log(`round ${rounds}: ${await t.ev('(()=>{const g=__game.summary;const m=__app.room.match;return `core ${m.rigs.map(r=>r.alive?Math.round(r.core*100):"out").join(" ")}`+(g?"   dealt "+g.rows.map(r=>r.dealt).join(" "):"")})()')}`);
    if (await t.ev('__app.room.phase==="finished"')) break;
    // (The page knows the summary a frame before it is drawn.)
    if (!await t.until('!!document.querySelector("[data-do=close-summary]")', 3000)) throw new Error('the summary did not show');
    await t.press('[data-do="close-summary"]');
    await sleep(700);
  }
  // The last battle is summed up like any other, then come the standings.
  if (await t.until('!!document.querySelector("[data-do=close-summary]")', 3000)) { lastSeated = false; console.log(`last round: ${await t.ev('document.querySelector("[data-fell]")?.textContent ?? document.querySelector(".summary .words").textContent')}`); if (opt('picture', '')) await t.picture(opt('picture', '').replace(/\.png$/, '-last.png')); await t.press('[data-do="close-summary"]'); }
  if (lastSeated) throw new Error('the last round had no summary');
  if (!await t.until('__app.room.phase==="finished" && !!document.querySelector(".over-title")', 10000)) throw new Error('the match did not end');
  console.log(`end: ${await t.ev('document.querySelector(".over-title").textContent')}`);
  console.log(`bets placed: ${bets}; ${await t.ev('document.querySelector(".bets")?.textContent ?? "no bets shown"')}`);
  if (opt('picture', '')) await t.picture(opt('picture', ''));
  const long = await t.ev('window.__long');
  for (const phase of ['planning', 'battle', 'finished']) {
    const l = long.filter((e) => e[2] === phase).sort((a, b) => b[0] - a[0]);
    console.log(`longest tasks, ${phase}: ${l.slice(0, 6).map(([ms, r]) => `${ms} ms (round ${r})`).join(', ') || 'none over 50 ms'}; over 150 ms: ${l.filter((e) => e[0] > 150).length}`);
  }
} catch (e) { code = 1; console.log(`FAIL  ${e.stack}`); await t.picture(`.claude/scratch/game/match-${touch ? 'touch' : 'mouse'}.png`); }
if (t.errors.length) { code = 1; console.log(`page errors:\n${t.errors.slice(0, 5).join('\n')}`); } else console.log('no page errors');
await t.close();
process.exit(code);
