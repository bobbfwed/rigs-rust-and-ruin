// Plays a whole solo match against bots through the page, by its own controls: sends the rig somewhere, aims, copies its orders,
// mends, presses Ready, skips the rest of each battle after a moment, reads the summary.
//   node tools/playmatch.mjs [mouse|touch] [http://localhost:5173/] [--size=...] [--watch=<ms of each battle>] [--picture=<file>]
//     [--map=shelf] [--seats=8] [--teams] [--live] (live rounds: drives, aims, hops and fires by hand for a while, then skips)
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
/** Skip, and yes to giving up the wheel in a live round. */
const skip = async () => { if (await t.at('[data-do="skip"]')) await t.press('[data-do="skip"]'); if (await t.at('[data-confirm-ok]')) await t.press('[data-confirm-ok]'); };
const open = async (id) => { await t.press(small ? `[data-lane-tab="${id}"]` : `[data-lane-label="${id}"]`); await sleep(500); };
try {
  const live = args.includes('--live');
  await startSolo(t, { planMs: 0, playerCount: Number(opt('seats', '4')), live, ...(args.includes('--teams') ? { teams: true } : {}), ...(opt('map', '') ? { map: opt('map', '') } : {}) });
  // Every task longer than 50 ms, with the round and phase it ended in.
  await t.ev(`window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__long.push([Math.round(e.duration),__app.room?.match?.round??0,__app.room?.phase??''])}).observe({type:'longtask'})`);
  const ways = [];
  let rounds = 0, bets = 0, watched = 0, lastSeated = false;
  while (rounds < 30) {
    if (await t.ev('__app.room.phase') === 'finished') break;
    rounds++;
    const seated = await t.ev('!!__game.ed');
    lastSeated = seated;
    if (seated) {
      if (await t.at('[data-do="copy"]')) await t.press('[data-do="copy"]');
      if (await t.at('[data-do="mend-all"]')) await t.press('[data-do="mend-all"]');
      if (rounds === 1 && !live) {
        const guns = await t.ev(`[...document.querySelectorAll('${small ? '[data-lane-tab^=p]' : '[data-lane-label^=p]'}')].map(e=>e.dataset.laneTab||e.dataset.laneLabel)`);
        for (const g of guns) {
          await open(g); await t.tap(...await lane(g, 2)); await sleep(500);
          const h = await t.ev('(()=>{const h=__game.ed.handle;return h?[h.x,h.y]:null})()');
          if (h) await t.drag(h, [h[0], h[1] - 18]);
          await open(g); for (const s of [8, 14]) await t.tap(...await lane(g, s));
        }
      }
      if (!live) {
        // Toward whoever is known, or the middle of the map: a place well within reach.
        await t.ev('__game.ed.clear();__game.changed()');
        // (The button comes back with the next picture.)
        for (let i = 0; i < 20 && !(await t.at('[data-do="move"]')); i++) await sleep(100);
        await t.press('[data-do="move"]'); await t.until('(__game.ed.stops.reach.points?.length??0)>2', 20000); await sleep(700);
        const p = await t.ev(`(()=>{const e=__game.ed,c=__game.pic.r.camera,n=e.state.ruin.next,to=e.targets()[0]?.x??(n.left+n.right)/2,s=Math.sign(to-e.rig.x)||1,q=e.stops.reach.points;let best=null;for(let i=0;i<q.length;i+=2){const d=(q[i]-e.rig.x)*s,x=c.toScreenX(q[i]),y=c.toScreenY(q[i+1])-6;if(d>60&&d<700&&q[i]>n.left+60&&q[i]<n.right-60&&q[i+1]<n.floor-20&&document.elementFromPoint(x,y)?.classList.contains('world')&&(!best||d>best[2]))best=[x,y,d]}return best})()`);
        if (p) { await t.tap(p[0], p[1]); const s0 = Date.now(); await t.until('!__game.ed.finding', 20000); ways.push([Date.now() - s0, await t.ev('__game.ed.stops.way.missed?.why??"there"')]); }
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
    if (live && seated) {
      // By hand: toward whoever is known, or the middle; the guns at the angle that carries.
      if (await t.until('__game.pilot.mode==="rig"', 5000)) for (let i = 0; i < 5 && await t.ev('__game.pilot.mode==="rig"'); i++) {
        const s = await t.ev('(()=>{const c=__game.battle,w=c.world,me=__app.mySeat,j=w.rigCore[c.rigOf[me]],k=c.known[me].filter((q,s)=>q&&s!==me)[0];const to=k?k.x:(c.ruin.next.left+c.ruin.next.right)/2,cam=__game.pic.r.camera;return {dx:to-w.jx[j],sx:cam.toScreenX(w.jx[j]),sy:cam.toScreenY(w.jy[j])}})()'), way = s.dx > 0 ? 1 : -1;
        const drives = Math.abs(s.dx) > 700;
        if (small) {
          const T = (type, pts) => t.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
          const pad = await t.ev('(()=>{const r=document.querySelector(".pilot-pad")?.getBoundingClientRect();return r?[r.x+r.width/2,r.y+r.height/2]:null})()'), f = await t.at('[data-hold="fire"]'), b = await t.ev('(()=>{const e=document.querySelector(".pilot-stick:not([hidden]) span"),r=e?.getBoundingClientRect();return r?[r.x+r.width/2,r.y+r.height/2]:null})()');
          if (!pad || !f || !b) break;
          const aim = [pad[0] + way * 38, pad[1] - 34], on = drives ? [[b[0] + way * 34, b[1]]] : [];
          if (drives) { await T('touchStart', [b]); await T('touchMove', on); } await T('touchStart', [...on, pad]); await T('touchMove', [...on, aim]); await T('touchStart', [...on, aim, f]); await sleep(1500); await T('touchEnd', []);
        } else {
          const k = way > 0 ? ['d', 'KeyD', 68] : ['a', 'KeyA', 65], key = (type) => t.send('Input.dispatchKeyEvent', { type, key: k[0], code: k[1], windowsVirtualKeyCode: k[2] });
          // The mouse aims; every second time Space fires, else its button.
          const mx = Math.max(20, Math.min(width - 20, s.sx + way * 260)), my = Math.max(90, s.sy - 190), space = (type) => t.send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
          if (drives) await key('rawKeyDown'); await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my });
          if (i % 2) await space('rawKeyDown'); else await t.down(mx, my); await sleep(1500); if (i % 2) await space('keyUp'); else await t.up(); if (drives) await key('keyUp');
        }
        if (i === 2 && await t.ev('__game.pilot.mode==="rig"')) { if (small) { const j = await t.at('[data-hold="jump"]'); if (j) { await t.down(...j); await sleep(700); await t.up(); } } else { const up = (type) => t.send('Input.dispatchKeyEvent', { type, key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 }); await up('rawKeyDown'); await sleep(700); await up('keyUp'); } }
      }
    } else await sleep(watch);
    if (!seated) {
      // Out: watching, one battle after the other.
      const r = await t.ev('__app.room.match.round');
      watched++;
      if (watched === 1 && await t.at('[data-do="double"]')) { await t.press('[data-do="double"]'); if (await t.ev('__app.room.phase==="battle"&&__app.room.match.round===' + r + '&&__app.state.online.runner.rate!==2')) throw new Error('watching twice as fast does not work'); }
      if (watched === 3 && await t.at('[data-do="rush"]')) { await t.press('[data-do="rush"]'); if (!await t.until('__app.room.phase==="finished"', 120000)) throw new Error('running to the end did not reach it'); console.log('ran to the end'); break; }
      await skip();
      if (!await t.until(`__app.room.phase==="finished" || __app.room.match.round>${r} || !!__game?.summary`, 60000)) throw new Error('the battle did not end for somebody watching');
      if (await t.at('[data-do="close-summary"]')) await t.press('[data-do="close-summary"]');
      console.log(`round ${rounds}: watched`);
      continue;
    }
    await skip();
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
  if (ways.length) console.log(`ways worked out: ${ways.map(([ms, how]) => `${ms} ms ${how}`).join(', ')}`);
  const long = await t.ev('window.__long');
  for (const phase of ['planning', 'battle', 'finished']) {
    const l = long.filter((e) => e[2] === phase).sort((a, b) => b[0] - a[0]);
    console.log(`longest tasks, ${phase}: ${l.slice(0, 6).map(([ms, r]) => `${ms} ms (round ${r})`).join(', ') || 'none over 50 ms'}; over 150 ms: ${l.filter((e) => e[0] > 150).length}`);
  }
} catch (e) { code = 1; console.log(`FAIL  ${e.stack}`); await t.picture(`.claude/scratch/game/match-${touch ? 'touch' : 'mouse'}.png`); }
if (t.errors.length) { code = 1; console.log(`page errors:\n${t.errors.slice(0, 5).join('\n')}`); } else console.log('no page errors');
await t.close();
process.exit(code);
