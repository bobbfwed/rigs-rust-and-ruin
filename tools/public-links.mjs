// A public room over real links: two browsers of this computer find each other in the list, play, and lose their host, all by way of the
// one relay. Asks the browsers themselves (getStats) which way the bytes go, and reads everything they send to the matchmaking service:
// no address of a player may be in it. The list comes from Firebase's stand-ins on this computer, never from the real project.
//   node tools/account-rules.mjs --keep     in one window
//   npm run dev                             in another
//   node tools/public-links.mjs [mouse|touch] [http://localhost:5173/] [--pictures=<folder>]
import { join } from 'node:path';
import { openHere, sleep } from './page.mjs';

const args = process.argv.slice(2);
const touch = args.includes('touch');
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const folder = args.find((a) => a.startsWith('--pictures='))?.slice(11);
const url = `${base}?account=emulator&debug`;
let failed = 0;
const ok = (name, good, why = '') => { if (!good) failed++; console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${good ? '' : `   ${JSON.stringify(why)}`}`); };

// Before the page runs: every connection and everything that goes to the matchmaking service is written down.
const WATCH = `window.__pcs=[];window.__sent=[];
{ const R=RTCPeerConnection; window.RTCPeerConnection=class extends R{constructor(c){super(c);this.__c=JSON.parse(JSON.stringify(c??null));window.__pcs.push(this)}setRemoteDescription(d){this.__met=true;return super.setRemoteDescription(d)}};
  const s=WebSocket.prototype.send; WebSocket.prototype.send=function(d){if(typeof d==='string'&&/peerjs/i.test(this.url))window.__sent.push(d);return s.call(this,d)};
  window.__out=[]; const o=RTCDataChannel.prototype.send; RTCDataChannel.prototype.send=function(d){window.__out.push(typeof d==='string'?d:new TextDecoder().decode(d));return o.call(this,d)} }`;
/** The connections that are open: which way each goes, and how long a message takes there and back. */
const WAYS = `(async()=>{const out=[];for(const pc of __pcs){if(pc.connectionState!=='connected')continue;const s=[...(await pc.getStats()).values()];const t=s.find(x=>x.type==='transport'&&x.selectedCandidatePairId);const p=s.find(x=>x.id===t?.selectedCandidatePairId);const g=id=>s.find(x=>x.id===id);
  const l=g(p?.localCandidateId);out.push({local:l?.candidateType,by:l?.relayProtocol,remote:g(p?.remoteCandidateId)?.candidateType,rtt:p?.currentRoundTripTime,all:s.filter(x=>x.type==='local-candidate').map(x=>x.candidateType)})}return out})()`;
/** Those that have met another player's browser. (The page also makes some for itself: asking its relays whether they answer, and PeerJS looking what the browser can do.) */
const CONFIGS = `JSON.stringify(__pcs.filter(p=>p.__met).map(p=>[p.__c.iceTransportPolicy,(p.__c.iceServers??[]).flatMap(s=>s.urls).map(u=>u.replace(/^turns?:|:.*$/g,''))]))`;

async function open(name) {
  const { pages: [t], close } = await openHere({ urls: ['about:blank'], touch, width: touch ? 844 : 1280, height: touch ? 390 : 720 });
  await t.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  await t.send('Page.navigate', { url });
  await t.until('!!window.__app && !!document.querySelector("[data-menu=public]")', 40000);
  await t.ev('localStorage.setItem("rrr.hints","1");localStorage.setItem("rrr.tips","flag,join,lift")');
  return Object.assign(t, { close, name });
}
/** Signs in without the provider's window: the stand-in takes made-up tokens. In the page's own copy of the library. */
const signIn = (t, who) => t.ev(`(async()=>{const src=await(await fetch('./src/account/firebase.ts')).text(),at=n=>new URL(src.match(new RegExp('"([^"]*'+n+'[^"]*)"'))[1],location).href;const A=await import(at('firebase_auth.js')),P=await import(at('firebase_app.js'));
  await A.signInWithCredential(A.getAuth(P.getApp('rrr')),A.GoogleAuthProvider.credential(JSON.stringify({sub:${JSON.stringify(who)},email:${JSON.stringify(`${who}@example.com`)},email_verified:true,name:${JSON.stringify(who)}})));return true})()`);
// (A button may come late, or be grey for a moment: what one does goes over the relay and back.)
const click = async (t, text) => { const find = () => t.ev(`(()=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(text)})&&b.offsetWidth&&!b.disabled&&!b.closest('.chat-panel'));if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); let q = await find(); for (let n = 0; n < 40 && !q; n++) { await sleep(200); q = await find(); } if (!q) throw new Error(`no button ${text} among ${await t.ev('[...document.querySelectorAll("button")].filter(b=>b.offsetWidth).map(b=>b.textContent.trim().slice(0,20)+(b.disabled?" (grey)":"")).join(", ")')}`); await t.tap(...q); };
const picture = async (t, name) => { if (folder) await t.picture(join(folder, `${name}-${touch ? 'phone' : 'desk'}.png`)); };
/** Everything that can be pressed on this screen is large enough for a finger. */
const small = (t) => t.ev(`[...document.querySelectorAll('button,a,input')].filter(e=>e.offsetWidth&&!e.closest('[hidden],[inert]')).map(e=>{const r=e.getBoundingClientRect();return [(e.getAttribute('aria-label')||e.textContent||e.id).trim().slice(0,30),Math.round(r.width),Math.round(r.height)]}).filter(([,w,h])=>w<43.5||h<43.5)`);
async function name(t, text) { await t.press('#name'); await t.ev('document.querySelector("#name").select()'); await t.send('Input.insertText', { text }); await t.ev('document.activeElement.blur()'); await sleep(200); }
async function way(label, t) {
  let ways = [];
  for (let i = 0; i < 20 && !ways.some((w) => w.rtt); i++) { ways = await t.ev(WAYS); await sleep(500); }
  ok(`${label}: ${ways.length} open, there and back ${ways.map((w) => `${Math.round((w.rtt ?? 0) * 1000)} ms over ${w.by}`).join(', ')}`, ways.length > 0 && ways.every((w) => w.local === 'relay' && w.remote === 'relay' && w.all.every((c) => c === 'relay')), ways);
}
async function secret(t) {
  const own = await t.ev('localStorage.getItem("rrr.token")'), hello = await t.ev('[...new Set(__out.flatMap(d=>[...d.matchAll(/"token":"([^"]*)"/g)].map(m=>m[1])))]');
  ok(t.name + ': its device token went nowhere; what went out instead: ' + hello.map(h => h.slice(0, 8) + '... (' + h.length + ')').join(' '), !!own && !await t.ev('[...__out,...__sent].some(d=>d.includes(JSON.parse(JSON.stringify(localStorage.getItem("rrr.token"))).replace(/"/g,"")))') && await t.ev('__out.length>0') && (await t.ev('__app.isHost') ? hello.every(h => h.length === 64) : hello.length === 1 && hello[0].length === 64), [own?.length, hello]);
}
/** The page is loaded anew, under another name, and gets its own seat back. */
async function again(label, t, code) {
  const seat = await t.ev('__app.mySeat');
  await t.send('Page.navigate', { url: 'about:blank' }); await sleep(1500);
  await t.send('Page.navigate', { url });
  await t.until('!!window.__app && !!document.querySelector("[data-menu=public]")', 40000);
  await t.ev(`__app.joinPublic(${JSON.stringify(code)})`);
  ok(label, await t.until(`__app.room && __app.mySeat===${seat} && __app.state.online.status==="online"`, 40000), await t.ev('({seat:__app.mySeat,e:__app.state.error,s:__app.state.online?.status})'));
}
async function clean(t) {
  const configs = JSON.parse(await t.ev(CONFIGS)), all = configs.every(([p, u]) => p === 'relay' && u.length > 0 && u.every((x) => /expressturn/.test(x)));
  ok(`${t.name}: every connection to a player was made with the one relay and nothing else (${configs.length})`, configs.length > 0 && all, configs);
  const bad = await t.ev(`__sent.flatMap(d=>[...d.matchAll(/candidate:[^"\\\\]*/g)].map(m=>m[0])).filter(c=>!/typ relay/.test(c)||/raddr (?!0\\.0\\.0\\.0)/.test(c))`);
  ok(`${t.name}: no address of its own went to the matchmaking service (${await t.ev('__sent.filter(d=>/candidate/.test(d)).length')} messages)`, bad.length === 0, bad);
  ok(`${t.name}: no page errors`, t.errors.length === 0, t.errors);
}

// (One after the other: three browsers that start at once are slow to come up.)
const [a, b, c] = [await open('Ann'), await open('Bob'), await open('Cat')];
let aOpen = true;
try {
  await picture(a, '1-menu');
  if (touch) ok('the menu: large enough for a finger', (await small(a)).length === 0, await small(a));
  for (const t of [a, b, c]) { await t.menu('public'); await t.until('__app.accounts.phase==="ready" && __app.found.known', 15000); }
  ok('the list is there without an account', await b.ev('__app.found.error') === null, await b.ev('__app.found'));
  ok('hosting asks for an account', await a.ev('!!document.querySelector(".public-host [data-do=account]")'));
  await picture(b, '2-list-empty');
  await signIn(a, 'ann');
  await a.until('__app.signedIn', 8000);
  for (const t of [a, b, c]) { await name(t, t.name); }
  const t0 = Date.now();
  await click(a, 'Open a public room');
  ok(`a public room opens (${((Date.now() - t0) / 1000).toFixed(1)} s)`, await a.until('__app.screen==="lobby" && __app.isPublic', 25000), await a.ev('__app.state.error'));
  ok('and stands in the list', await a.until('__app.listing.state==="listed"', 8000), await a.ev('__app.listing'));
  await a.ev('__app.listing.stirred=-1e15;__app.listing.go()');
  ok('an hour without a change (the clock set on): out of the list, with a button', await a.until('__app.listing.state==="idle" && !!document.querySelector("[data-do=list-again]")', 5000), await a.ev('__app.listing'));
  await sleep(300); await picture(a, '2b-idle');
  if (touch) ok('that lobby: large enough for a finger', (await small(a)).length === 0, await small(a));
  await click(a, 'List it again');
  ok('and in it again', await a.until('__app.listing.state==="listed" && !document.querySelector("[data-do=list-again]")', 12000), await a.ev('__app.listing'));
  await sleep(2200);
  await b.press('[data-do="refresh"]');
  ok('another player sees it', await b.until(`__app.found.rooms[0]?.code===${JSON.stringify(await a.ev('__app.room.code'))} && !!document.querySelector(".room-row")`, 8000), await b.ev('__app.found'));
  await picture(b, '3-list');
  if (touch) ok('the list: large enough for a finger', (await small(b)).length === 0, await small(b));
  const t1 = Date.now();
  await click(b, 'Join');
  ok(`and joins (${((Date.now() - t1) / 1000).toFixed(1)} s)`, await b.until('__app.screen==="lobby" && __app.mySeat!==null', 30000), await b.ev('__app.state.error'));
  await c.ev(`__app.joinPublic(${JSON.stringify(await a.ev('__app.room.code'))})`);
  ok('a third one, by the code of an invite link', await c.until('__app.screen==="lobby" && __app.mySeat!==null', 30000), await c.ev('__app.state.error'));
  await way('host', a); await way('player', b);
  const code = await a.ev('__app.room.code'), seat = await c.ev('__app.mySeat');
  await c.ev('__pcs.filter(p=>p.__met).forEach(p=>p.close())');
  ok('a cut line is noticed', await a.until(`__app.room.seats[${seat}].connected===false`, 40000));
  ok('and the player is back in the same seat by itself', await a.until(`__app.room.seats[${seat}].connected===true`, 60000) && await c.until(`__app.mySeat===${seat} && __app.state.online.status==="online"`, 10000), await c.ev('({seat:__app.mySeat,s:__app.state.online?.status,e:__app.state.error})'));
  await again('a page loaded anew gets its seat back in the lobby', b, code);
  ok('the marks go with the room, 160 bits each', await b.ev('__app.room.seats.filter(s=>s.kind==="human").every(s=>/^[0-9a-f]{40}$/.test(s.mark))'), await b.ev('__app.room.seats'));
  await secret(a); await secret(b); await secret(c);

  // Phrases and emoji; no field to type in.
  const openChat = async (t) => { if (await t.ev('document.querySelector(".chat-panel").hidden')) await t.press('.chat-btn'); };
  await openChat(b);
  ok('there is nothing to type into', await b.ev('![...document.querySelectorAll(".chat-panel input")].some(e=>e.offsetWidth)'));
  await picture(b, '4-phrases');
  if (touch) ok('phrases: large enough for a finger', (await small(b)).length === 0, await small(b));
  await b.press('[data-say="luck"]');
  ok('a phrase arrives', await a.until('__app.room.chat.some(e=>e.say==="luck" && e.text.startsWith("Good luck"))', 5000));
  await openChat(b);
  await b.press('[data-say="e-clap"]');
  ok('an emoji shows at the seat', await a.until('!!document.querySelector(".seatcard [data-pop]")', 5000));
  await a.ev('document.querySelector(".seatcard [data-pop]")?.scrollIntoView({block:"center"})');
  await picture(a, '5-lobby');
  if (touch) ok('the lobby: large enough for a finger', (await small(a)).length === 0, await small(a));

  await a.ev('__app.configure({ planMs: 0, playerCount: 3, live: true })');
  await sleep(500);
  ok('a full room leaves the list', await a.until('__app.listing.state==="full"', 8000), await a.ev('__app.listing'));
  for (const t of [b, c, a]) await click(t, 'Ready');
  await a.until('[...document.querySelectorAll("button")].some(e=>e.textContent.trim()==="Start"&&!e.disabled)', 5000);
  await click(a, 'Start');
  ok('all are in the game', (await Promise.all([a, b, c].map((t) => t.until('!!window.__game?.ed', 25000)))).every(Boolean));
  await sleep(800);
  for (const t of [a, b, c]) await t.press('[data-do="ready"]');
  ok('the battle runs on all', (await Promise.all([a, b, c].map((t) => t.until('__app.room.phase==="battle" && !!__game.battle', 25000)))).every(Boolean));
  await sleep(1500);
  if (await b.ev('document.querySelector(".chat-panel").hidden')) await b.press('.chat-btn');
  await b.press('[data-say="e-laugh"]');
  if (!touch) await b.key('Escape');
  ok('an emoji over the rig, on the page of another player', await a.until('!!document.querySelector(".emoji-pop:not([hidden])")', 5000));
  await sleep(250);
  await picture(a, '6-emoji-over-rig');
  await a.close();
  aOpen = false;
  const t2 = Date.now();
  ok(`the host's browser is gone, another player takes over (${b.name} or ${c.name})`, await b.until('__app.room.hostSeat!==0 && __app.state.online.status==="online"', 60000), await b.ev('({s:__app.state.online?.status,h:__app.room?.hostSeat})'));
  console.log(`      after ${((Date.now() - t2) / 1000).toFixed(1)} s`);
  ok('the last one is back in the room', await c.until('__app.room.hostSeat!==0 && __app.state.online.status==="online"', 60000));
  ok('and it is still a public one', await b.ev('__app.isPublic') && await c.ev('__app.isPublic'));
  await way('after the hand-over', b); await way('after the hand-over', c);
  for (const t of [b, c]) await clean(t);
  for (const t of [b, c]) await secret(t);
  const guest = await b.ev('__app.isHost') ? c : b;
  await again(`${guest.name}: loaded anew after the hand-over, its seat back from the new host`, guest, code);
  await secret(guest);
} catch (e) { ok('the script ran to its end', false, String(e?.stack ?? e)); for (const t of aOpen ? [a, b, c] : [b, c]) console.log(t.name, await t.ev('JSON.stringify({s:__app.screen,e:__app.state.error,b:__app.state.busy,l:__app.listing})').catch(() => '?'), t.errors); } finally { await Promise.all([...(aOpen ? [a.close()] : []), b.close(), c.close()]); }
console.log(failed ? `${failed} failed` : 'all well');
process.exit(failed ? 1 : 0);
