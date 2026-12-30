// One online round with two tabs of one browser (the page's own `?t=local` link between tabs): host a
// room, join by code, plan, Ready and Not ready, chat, battle, the same result in both.
// In the battle one of them ejects the Core and steers it. With `live`: a live round, both drive and fire at once.
//   node tools/twotabs.mjs [mouse|touch] [live] [http://localhost:5173/]
import { openPages, sleep } from './page.mjs';

const args = process.argv.slice(2);
const touch = args.includes('touch');
const live = args.includes('live');
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const url = `${base}?t=local&debug`;
const { pages: [a, b], close } = await openPages({ urls: [url, url], touch, width: touch ? 844 : 1280, height: touch ? 390 : 720 });
let failed = 0;
const ok = (name, good, why = '') => { if (!good) failed++; console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${good ? '' : `   ${JSON.stringify(why)}`}`); };
const click = async (t, text) => { const q = await t.ev(`(()=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(text)})&&b.offsetWidth);if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); if (!q) throw new Error(`no button ${text}`); await t.tap(...q); };
try {
  for (const t of [a, b]) {
    await t.until('!!window.__app && !!document.querySelector("[data-menu=host]")', 30000);
    await t.ev('localStorage.setItem("rrr.hints","1");localStorage.setItem("rrr.tips","flag,join,lift")');
  }
  await a.press('[data-menu="host"]');
  ok('a room opens', await a.until('__app.screen==="lobby" && !!__app.room', 10000));
  const code = await a.ev('__app.room.code');
  await b.ev(`__app.join(${JSON.stringify(code)})`);
  ok('the second player joins', await b.until('__app.screen==="lobby" && __app.mySeat!==null', 10000), await b.ev('__app.state.error'));
  for (const [t, other, name] of [[a, b, 'Wren'], [b, a, 'Hobb']]) {
    await t.press('#name'); await t.send('Input.insertText', { text: name });
    ok(`${name} types a name, and the other one sees it`, await other.until(`[...document.querySelectorAll('.seatcard .nm')].some(e=>e.textContent===${JSON.stringify(name)})`, 5000), await other.ev('__app.room.seats.map(s=>s.name)'));
    await t.ev('document.activeElement.blur()');
  }
  await a.ev(`__app.configure({ planMs: 90000, playerCount: 2, live: ${live} })`);
  await sleep(400);
  ok('the guest reads first which kind of battle it is', await b.ev(`document.querySelector(".settings-summary")?.firstElementChild?.dataset.kind`) === (live ? 'live' : 'planned'));
  await click(b, 'Ready');
  await click(a, 'Ready');
  await sleep(400);
  await click(a, 'Start');
  ok('both are in the game', await a.until('!!window.__game?.ed', 20000) && await b.until('!!window.__game?.ed', 20000));
  await sleep(1200);
  await a.press('[data-do="ready"]');
  ok('Ready, and the others see it', await b.until('__app.room.seats[0].ready', 4000));
  ok('no more changes while ready', await a.ev('!__game.mayEdit()'));
  await a.press('[data-do="ready"]');
  ok('Not ready opens the plan again', await a.until('!__app.room.seats[0].ready && __game.mayEdit()', 4000));
  // A plan of one's own, and a page opened again gets it back.
  if (!live) await b.ev('__game.ed.addOrder("fire", __game.ed.lane, 120); __game.changed()');
  if (!live) await b.until('__app.state.online.client.draftState==="kept"', 5000);
  await b.send('Page.reload');
  await sleep(1500);
  await b.until('!!window.__app', 20000);
  if (await b.ev('__app.screen') === 'menu') await b.ev(`__app.join(${JSON.stringify(code)})`);
  ok('a page opened again gets its plan back', await b.until(live ? '!!window.__game?.ed' : 'window.__game?.ed?.model.items.length===1', 20000), await b.ev('({s:__app.screen,e:__app.state.error,n:window.__game?.ed?.model.items.length})'));
  // Chat.
  await a.press('[data-chat-slot] .chat-btn');
  await sleep(300);
  await a.ev('document.querySelector(".chat-input").focus()');
  await a.send('Input.insertText', { text: 'nice tower' });
  await a.press('.chat-send');
  ok('chat reaches the other', await b.until('__app.room.chat?.some(c=>c.text==="nice tower") || document.body.textContent.includes("nice tower")', 5000));
  await a.press('.chat-close');
  await a.press('[data-do="ready"]');
  await b.press('[data-do="ready"]');
  ok('the battle runs in both', await a.until('__app.room.phase==="battle" && !!__game.battle', 15000) && await b.until('!!__game.battle', 15000));
  // Acts by hand, sent from the page as the buttons do.
  const list = (t) => t.ev('JSON.stringify(__app.room.battle.live.map(i=>[i.tick,i.seat,i.act.t]))');
  if (live) {
    for (let i = 0; i < 40; i++) {
      for (const [t, k] of [[a, 0], [b, 1]]) {
        await t.ev(`(()=>{const g=__app.room.match.rigs[${k}].parts;__app.live({t:'drive',dir:${i % 6 < 3 ? 1 : -1}});for(const p of g)__app.live({t:'fire',part:p.at,angle:${k ? 140 : 40}+${i},power:80})})()`);
      }
      await sleep(100);
    }
  } else {
    await a.ev('__app.live({t:"eject",angle:80})');
    for (const x of [100, 60, -100, 0]) { await sleep(400); await a.ev(`__app.live({t:"steer",x:${x}})`); }
  }
  await sleep(500);
  // (The two pages are read one after the other: what is still on its way gets a few seconds.)
  let la, lb;
  for (let i = 0; i < 25; i++) {
    [la, lb] = [await a.ev('JSON.stringify(__app.state.online.hostSession.room.battle?.live.map(i=>[i.tick,i.seat,i.act.t]))'), await list(b)];
    if (la === lb) break;
    await sleep(200);
  }
  ok('the acts reach both in the same order', la === lb && la.length > 40, [la?.slice(0, 200), lb?.slice(0, 200)]);
  if (!live) ok('the Core is out in both', await a.ev('__app.state.online.runner.battle?.world.rigOut[0]') === 1 && await b.ev('__app.state.online.runner.battle?.world.rigOut[0]') === 1);
  ok('both see its end', await a.until('!!__game.summary', 60000) && await b.until('!!__game.summary', 60000));
  const h = (t) => t.ev('JSON.stringify(__app.room.match.rigs.map(r=>[r.x,r.y,r.core,r.credits]))');
  ok('the same result in both', await h(a) === await h(b));
  ok('no differing battle was noted', await a.ev('__app.divergenceCount') === 0);
} catch (e) { failed++; console.log(`FAIL  ${e.stack}`); await a.picture('.claude/scratch/game/tab-a.png'); await b.picture('.claude/scratch/game/tab-b.png'); }
for (const t of [a, b]) ok('no page errors', t.errors.length === 0, t.errors.slice(0, 3));
await close();
console.log(`two tabs, ${live ? 'live, ' : ''}${touch ? 'touch' : 'mouse'}: ${failed} failed`);
process.exit(failed ? 1 : 0);
