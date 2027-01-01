// How long a guest waits for what they do: a live round between two browsers on this computer whose bytes really go over one of the two
// relays, measured from the key press to the first picture that shows it, and whether both browsers end with the same battle.
//   npm run dev -- --port 5211            in another window
//   node tools/ahead.mjs near|far [off] [http://localhost:5211/] [--pictures=<folder>]
// `off`: the own rig waits for the host, as before 0.2.03, to compare. near: the relay of rooms with a code; far: that of public rooms.
// One run takes about a minute, and a battle costs the relays about a megabyte.
import { build } from 'esbuild';
import { join } from 'node:path';
import { openHere, sleep } from './page.mjs';

const args = process.argv.slice(2), far = args.includes('far'), off = args.includes('off');
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5211/';
const folder = args.find((a) => a.startsWith('--pictures='))?.slice(11);
const out = await build({ entryPoints: ['src/net/relay.ts'], bundle: true, write: false, format: 'esm' });
const relay = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
const server = far ? relay.SPARE : relay.OWN_RELAY;
// Every link between players goes over this relay and no other way. (The page's own question whether its relays answer stays as it is.)
const FORCE = `window.__pcs=[];{const R=RTCPeerConnection;window.RTCPeerConnection=class extends R{constructor(c){super(c?.iceTransportPolicy==='relay'?c:{...c,iceServers:[${JSON.stringify(server)}],iceTransportPolicy:'relay'});window.__pcs.push(this)}}}`;
const WAY = `(async()=>{for(const pc of __pcs){if(pc.connectionState!=='connected')continue;const s=[...(await pc.getStats()).values()],t=s.find(x=>x.type==='transport'&&x.selectedCandidatePairId),p=s.find(x=>x.id===t?.selectedCandidatePairId);if(p?.currentRoundTripTime)return [s.find(x=>x.id===p.localCandidateId)?.candidateType,Math.round(p.currentRoundTripTime*1000),Math.round((p.bytesSent+p.bytesReceived)/1024)]}return null})()`;
/** In the guest's page: the moment of a key press, and the first picture after it in which the own rig does it. */
const WATCH = `(()=>{const g=window.__game,seat=__app.mySeat;const r=()=>g.battle.rigOf[seat];window.__got={};let want=null;
  const sees={drive:(w,i)=>Math.sign(w.rigThrottle[i])===want.dir,fire:(w,i)=>{for(let k=0;k<w.ns;k++)if(w.shOwner[k]===i&&w.shId[k]>=want.serial)return true;return false},hop:(w,i)=>w.rigHop[i]>0};
  window.__want=(kind,dir=0)=>{want={kind,dir,at:0,serial:g.pic.world.shSerial}};
  const down=e=>{if(want&&!want.at)want.at=performance.now()};addEventListener('keydown',down,true);addEventListener('keyup',e=>{if(want?.kind==='hop')want.at=performance.now()},true);
  window.__x=[];let last=-1;
  const look=()=>{requestAnimationFrame(look);if(!g.battle||!g.pic.world)return;const w=g.pic.world,i=r();
    if(want?.at&&i>=0&&sees[want.kind](w,i)){(window.__got[want.kind]??=[]).push(Math.round(performance.now()-want.at));want=null}
    if(i>=0&&w.tick!==last&&w.rigAlive[i]){last=w.tick;const c=w.rigCore[i];window.__x.push([performance.now(),w.jx[c],w.jy[c],w.jvx[c],w.jvy[c]])}};look();return true})()`;

let failed = 0;
const ok = (name, good, why = '') => { if (!good) failed++; console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${good ? '' : `   ${JSON.stringify(why)}`}`); };
const url = `${base}?debug${off ? '&ahead=off' : ''}`;
const open = async () => {
  const { pages: [t], close } = await openHere({ urls: ['about:blank'], width: 960, height: 540 });
  await t.send('Page.addScriptToEvaluateOnNewDocument', { source: FORCE });
  await t.send('Page.navigate', { url });
  await t.until('!!window.__app && !!document.querySelector("[data-menu=host]")', 40000);
  await t.ev('localStorage.setItem("rrr.hints","1");localStorage.setItem("rrr.tips","flag,join,lift")');
  return Object.assign(t, { close });
};
const [a, b] = await Promise.all([open(), open()]);
const key = async (k, ms) => { const code = k === ' ' ? 'Space' : `Key${k.toUpperCase()}`, e = { key: k, code, windowsVirtualKeyCode: k === ' ' ? 32 : k.toUpperCase().charCodeAt(0) }; await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...e }); await sleep(ms); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', ...e }); };
const mid = (l) => (l?.length ? [...l].sort((x, y) => x - y)[Math.floor(l.length / 2)] : NaN);
try {
  await a.press('[data-menu="host"]');
  ok('a room opens', await a.until('__app.screen==="lobby" && !!__app.room', 30000));
  await b.ev(`__app.join(${JSON.stringify(await a.ev('__app.room.code'))})`);
  ok('the guest joins over the relay', await b.until('__app.screen==="lobby" && __app.mySeat!==null', 40000), await b.ev('__app.state.error'));
  await a.ev('__app.configure({ planMs: 90000, playerCount: 3, live: true })');
  await sleep(700);
  await a.ev('void __app.seatToBot(2)');
  await sleep(600);
  // The guest's own changes in the lobby: from the click to the page that shows it.
  const shows = (act, seen) => b.ev(`(async()=>{const t=performance.now();${act};while(!(${seen}))if(performance.now()-t>4000)return -1;else await new Promise(r=>requestAnimationFrame(r));return Math.round(performance.now()-t)})()`);
  const seat = '__app.room.seats[__app.mySeat]', lobby = [];
  for (const c of ['green', 'yellow']) { lobby.push(await shows(`__app.setColor('${c}')`, `${seat}.color==='${c}'`)); await sleep(700); }
  lobby.push(await shows('__app.sendChat("hello")', '[...document.querySelectorAll(".chat-list *")].some(e=>e.textContent.trim()==="hello")||__app.room.chat.some(c=>c.text==="hello")'));
  await sleep(700);
  ok(`colour, colour, chat show after ${lobby.join(', ')} ms`, lobby.every((ms) => ms >= 0 && ms < 60), lobby);
  ok('the host has them too, once', await a.ev('__app.room.seats[1].color') === 'yellow' && await a.ev('__app.room.chat.filter(c=>c.text==="hello").length') === 1 && await b.ev('__app.room.chat.filter(c=>c.text==="hello").length') === 1);
  for (const t of [b, a]) await t.ev(`[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('Ready')).click()`);
  await sleep(900);
  await a.ev(`[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('Start')).click()`);
  ok('both build', await a.until('!!window.__game?.ed', 20000) && await b.until('!!window.__game?.ed', 20000));
  await sleep(1500);
  for (const t of [a, b]) await t.press('[data-do="ready"]');
  ok('the battle runs in both', await a.until('__app.room.phase==="battle" && !!__game.battle', 15000) && await b.until('!!__game.battle', 15000));
  await b.ev(WATCH);
  await sleep(1800);
  const way = await b.ev(WAY);
  ok(`the bytes go over the ${far ? 'far' : 'near'} relay, there and back in ${way?.[1]} ms`, way?.[0] === 'relay', way);
  // The host drives and shoots as well, so that there is something to put right.
  const other = (i) => a.ev(`(()=>{const g=__app.room.match?.rigs[0].parts;if(!g||__app.room.phase!=='battle')return;__app.live({t:'drive',dir:${i % 2 ? 1 : -1}});for(const p of g)__app.live({t:'fire',part:p.at,angle:${30 + i * 9},power:80})})()`);
  for (let i = 0; i < 9; i++) {
    void other(i);
    const dir = i % 2 ? -1 : 1;
    await b.ev(`__want('drive',${dir})`); await key(dir > 0 ? 'd' : 'a', 650); await sleep(250);
    await b.ev(`__want('fire')`); await key(' ', 90); await sleep(off ? 900 : 650);
    if (i % 3 === 1) { await b.ev(`__want('hop')`); await key('w', 300); await sleep(900); }
    if (i === 4 && folder) await b.picture(join(folder, `ahead-${far ? 'far' : 'near'}${off ? '-off' : ''}.png`));
  }
  const got = await b.ev('__got'), say = (k) => `${k} ${mid(got[k])} ms (${(got[k] ?? []).join(' ')})`;
  console.log(`      from the key to the picture, ${far ? 'far' : 'near'} relay, ${off ? 'waiting for the host' : 'ahead'}: ${say('drive')}; ${say('fire')}; ${say('hop')}`);
  // A step of the rig in the picture that its speed does not explain: a jolt the player can see.
  const jolts = await b.ev(`(()=>{let n=0,most=0;for(let i=1;i<__x.length;i++){const [t0,x0,y0]=__x[i-1],[t1,x1,y1,vx,vy]=__x[i],dt=Math.max(1,Math.round((t1-t0)/16.7))/60,d=Math.hypot(x1-x0-vx*dt,y1-y0-vy*dt);if(d>6)n++;most=Math.max(most,d)}return [__x.length,n,Math.round(most)]})()`);
  const stats = await b.ev(`(()=>{const r=__app.state.online.runner.ahead;return r?{lead:r.lead,...r.stats}:null})()`);
  console.log(`      ${jolts[0]} pictures with the own rig, ${jolts[1]} jolts of more than 6 units, the largest ${jolts[2]}; ${stats ? `ahead by ${stats.lead} ticks, taken over again ${stats.again} times in ${Math.round(stats.ms)} ms; ${stats.late} of ${stats.heard} messages came too late, the last ${stats.early} ticks early` : ''}`);
  if (!off) ok('what the guest does shows within three pictures', ['drive', 'fire'].every((k) => mid(got[k]) <= 60), got);
  ok('both see its end', await a.until('!!__game.summary', 60000) && await b.until('!!__game.summary', 60000));
  const h = (t) => t.ev('JSON.stringify(__app.room.match.rigs.map(r=>[r.x,r.y,r.core,r.credits]))');
  ok('the same result in both', await h(a) === await h(b));
  ok('no differing battle was noted', await a.ev('__app.divergenceCount') === 0);
  console.log(`      ${(await b.ev(WAY))?.[2]} kB over the link`);
} catch (e) { failed++; console.log(`FAIL  ${e.stack}`); await a.picture('.claude/scratch/ahead-a.png'); await b.picture('.claude/scratch/ahead-b.png'); }
for (const t of [a, b]) ok('no page errors', t.errors.length === 0, t.errors.slice(0, 3));
await Promise.all([a.close(), b.close()]);
console.log(`${far ? 'far' : 'near'} relay, ${off ? 'waiting' : 'ahead'}: ${failed} failed`);
process.exit(failed ? 1 : 0);
