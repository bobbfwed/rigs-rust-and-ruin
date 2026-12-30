// Accounts on the running page, with real mouse or touch input and two browsers as two devices: signing in and out, the same progress on
// both, a deleted rig, no network, somebody else's saves, two ways into one account, deleting it. And the built page without accounts.
//   node tools/account-rules.mjs --keep     in another window: Firebase's stand-ins on this computer (nothing here ever reaches a real project)
//   npm run dev                             in a third one
//   node tools/account.mjs [mouse|touch|built] [http://localhost:5173/] [--size=750x298] [--picture=<folder>]
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { openPage, sleep } from './page.mjs';

const args = process.argv.slice(2), touch = args.includes('touch'), opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/', folder = opt('picture'), who = args.includes('built') ? 'built' : touch ? 'touch' : 'mouse';
const [width, height] = (opt('size') ?? (touch ? '750x298' : '1280x800')).split('x').map(Number);
const AUTH = 'http://127.0.0.1:9399', DATA = 'http://127.0.0.1:8399', PROJECT = 'demo-rrr';
let failed = 0, passed = 0;
const pages = [];

async function open(url, name) {
  // (First an empty page: the requests have to be watched from the beginning.)
  const t = await openPage({ url: 'about:blank', touch, width, height });
  pages.push(t);
  t.asked = [];
  t.ws.addEventListener('message', (m) => { const g = JSON.parse(m.data); if (g.method === 'Network.requestWillBeSent') t.asked.push(g.params.request.url); });
  await t.send('Network.enable');
  await t.send('Page.navigate', { url });
  t.check = async (what, fn) => {
    let ok = false, why = '';
    try { const r = await fn(); ok = r === true; if (!ok) why = JSON.stringify(r) ?? 'nothing'; } catch (e) { why = e.message; }
    if (ok) passed++; else { failed++; if (folder) await t.picture(`${folder}/fail-${who}-${failed}.png`); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${what}${why ? `   ${why.slice(0, 400)}` : ''}`);
  };
  t.pic = (n) => (folder ? t.picture(`${folder}/${width}x${height}-${n}.png`) : null);
  t.do = (n) => t.press(`[data-account-do="${n}"]`);
  t.status = () => t.ev('__app.accounts.state.status');
  t.has = (status, ms = 12000) => t.until(`__app.accounts.state.status===${JSON.stringify(status)}`, ms);
  t.synced = () => t.until('__app.accounts.state.status==="synced"&&!__app.accounts.state.dirty', 15000);
  /** Does something, and waits until the account has it. */
  t.sent = async (js) => { const was = await t.ev('__app.accounts.state.syncedAt'); await t.ev(js); return await t.until(`__app.accounts.state.syncedAt>${was}&&__app.accounts.state.status==="synced"&&!__app.accounts.state.dirty`, 15000); };
  t.text = (s) => t.ev(`document.querySelector(${JSON.stringify(s)})?.textContent??null`);
  /** What the player has here, as they see it. */
  t.all = () => t.ev('JSON.stringify([__app.state.name,__app.campaign.cogs.have,__app.campaign.designs.map(d=>d.name).sort()])');
  t.is = async (name, cogs, ...designs) => { const want = JSON.stringify([name, cogs, designs]); return await t.until(`JSON.stringify([__app.state.name,__app.campaign.cogs.have,__app.campaign.designs.map(d=>d.name).sort()])===${JSON.stringify(want)}`, 12000) || [await t.all(), await t.status()]; };
  t.panel = async () => { if (!await t.ev('__app.state.accountOpen')) await t.press('[data-do="account"]'); return t.until('!!document.querySelector(".account-box")'); };
  t.closed = () => t.until('!document.querySelector(".account-box")&&!__app.state.accountOpen', 2000);
  /** Everything in the panel can be reached by a thumb, and nothing is cut off. */
  t.fits = () => t.ev(`(()=>{const b=document.querySelector('.account-box'),r=b.getBoundingClientRect(),bad=[];
    if(r.top<0||r.left<0||r.bottom>innerHeight||r.right>innerWidth)bad.push('outside '+[r.top,r.bottom,innerHeight]);
    if(b.scrollWidth>b.clientWidth)bad.push('too wide');if(b.scrollHeight>b.clientHeight+1)bad.push('has to be scrolled: '+b.scrollHeight+' in '+b.clientHeight);
    for(const e of b.querySelectorAll('button,a')){const q=e.getBoundingClientRect();if(q.height<44||q.width<44)bad.push('small: '+e.textContent);if(e.scrollWidth>e.clientWidth+1)bad.push('cut off: '+e.textContent)}
    return bad.length?bad:true})()`);
  t.closePanel = async () => { if (await t.ev('__app.state.accountOpen')) await t.do('close'); return t.closed(); };
  return t;
}

/** The game has come. */
const come = async (t) => { if (!await t.until('!!window.__app&&!!document.body.dataset.screen', 40000)) throw new Error('the page did not come'); await sleep(300); };

/** Presses a button that opens a provider's window; `then` gets that window. */
async function atWindow(t, selector, then) {
  if (!await t.until(`document.querySelector(${JSON.stringify(selector)})?.disabled===false`, 20000)) throw new Error(`${selector} cannot be pressed`);
  await t.press(selector);
  const list = `http://${new URL(t.ws.url).host}/json/list`;
  let w = null;
  for (let i = 0; i < 50 && !w; i++) { w = (await (await fetch(list)).json()).find((x) => x.type === 'page' && x.url.includes('/emulator/auth/handler')); if (!w) await sleep(150); }
  if (!w) throw new Error('no window opened');
  const ws = new WebSocket(w.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const waits = new Map(); let n = 0;
  ws.onmessage = (m) => { const g = JSON.parse(m.data); waits.get(g.id)?.(g); };
  const send = (method, params) => new Promise((r) => { waits.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  for (let i = 0; i < 60 && await ev('document.readyState!=="complete"||!document.querySelector("#sign-in")'); i++) await sleep(100);
  await then({ ev, send });
  ws.close();
}
/** The stand-in's window: chooses a person who was there before, or makes a new one. (An address from GitHub counts as not proven, as with the real service.) */
const choose = (p) => ({ ev }) => ev(`(async()=>{const z=ms=>new Promise(r=>setTimeout(r,ms));
  if(new URLSearchParams(location.search).get('providerId')==='github.com'){const c={sub:'gh-'+${JSON.stringify(p.email)},email:${JSON.stringify(p.email)},email_verified:false,name:${JSON.stringify(p.name)}};setTimeout(()=>finishWithUser(encodeURIComponent(JSON.stringify(c)),c.email),30);return}
  const had=[...document.querySelectorAll('.js-reuse-account')].find(e=>decodeURIComponent(e.dataset.idToken).includes(${JSON.stringify(p.email)}));
  if(had){setTimeout(()=>had.click(),30);return}
  document.querySelector('.js-new-account').click();await z(100);
  for(const [id,v] of [['email-input',${JSON.stringify(p.email)}],['display-name-input',${JSON.stringify(p.name)}]]){const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}
  setTimeout(()=>document.getElementById('sign-in').click(),30)})()`);
const enter = async (t, person, provider = 'google') => { await t.panel(); await atWindow(t, `[data-provider="${provider}"]`, choose(person)); };

const won = (n, cogs) => `__app.campaign.record(__app.campaign.ids[${n}],{won:true,cogs:${JSON.stringify(cogs)},ticks:400,spent:80,credits:0,done:1,of:1},[])`;
/** The service no longer knows who was signed in here. */
const forget = 'new Promise(r=>{const q=indexedDB.open("firebaseLocalStorageDb");q.onsuccess=()=>{const d=q.result,t=d.transaction("firebaseLocalStorage","readwrite");t.objectStore("firebaseLocalStorage").clear();t.oncomplete=()=>{d.close();r()}}})';
const rig = (name) => `__app.campaign.saveDesign({beams:[],parts:[{at:33406,kind:"wheel",facing:0,wear:0}],gear:"gyro"},${JSON.stringify(name)}).ok`;

/** Two devices of one player. */
async function devices() {
  await fetch(`${DATA}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' }).catch(() => { throw new Error('the stand-ins do not run: node tools/account-rules.mjs --keep'); });
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  const wren = { email: 'wren@example.com', name: 'Wren Alder' }, hobb = { email: 'hobb@example.com', name: 'Hobb' };
  const url = `${base}?account=emulator`, [a, b] = await Promise.all([open(url, 'A'), open(url, 'B')]);
  await Promise.all([come(a), come(b)]);

  // ---------------------------------------------------------------- the panel
  await a.check('the menu offers to sign in, and nothing of the service is loaded', async () => await a.text('[data-do="account"]') === 'Sign in' && !a.asked.some((u) => /firebase|:9399|:8399/.test(u)) || a.asked.filter((u) => /firebase|:9399|:8399/.test(u)));
  await a.pic('menu-out');
  const before = await a.ev(`(${won(0, [true, true, false, false])}).first&&${rig('Rollo')}&&__app.campaign.cogs.have`);
  await a.check('the menu asks for no name, and signing in stands in a corner of its own', () => a.ev(`(()=>{const e=document.querySelector('.menu-corner button').getBoundingClientRect(),x=document.querySelector('.menu-box').getBoundingClientRect(),t=document.querySelector('.menu-title h1').getBoundingClientRect();
    const over=q=>e.left<q.right&&e.right>q.left&&e.top<q.bottom&&e.bottom>q.top;return !document.querySelector('#name')&&!document.querySelector('.menu-tools [data-do=account]')&&e.top<30&&e.height>=44&&!over(x)&&!over(t)||[e.top,e.left,e.right,e.height,over(x),over(t)]})()`));
  // A lobby between tabs of this browser: nothing here needs the internet.
  await a.check('in the lobby one types a name, or signs in beside it', async () => {
    await a.ev('__app.state={...__app.state,transportKind:"local"};1'); await a.press('[data-menu="host"]'); if (!await a.until('document.body.dataset.screen==="lobby"', 8000)) return a.text('.messages');
    const spare = await a.text('.seatcard.mine .nm'); await a.press('#name'); await a.send('Input.insertText', { text: 'Wren' }); await sleep(100); const top = await a.ev('document.querySelector(".name-row").getBoundingClientRect().bottom<=innerHeight&&scrollY===0'); await a.pic('lobby-out');
    const said = await a.until('document.querySelector(".seatcard.mine .nm").textContent==="Wren"', 4000), kept = await a.ev('document.activeElement.id+document.activeElement.value');
    await a.press('.name-row [data-do="account"]'); const panel = await a.until('!!document.querySelector(".account-box")', 4000); await a.do('close'); await a.closed();
    await a.press('.leave-btn'); const back = await a.until('document.body.dataset.screen==="menu"', 4000); await a.ev('__app.state={...__app.state,transportKind:"internet"};1');
    return (/^Player \d{3}$/.test(spare) && top && said && kept === 'nameWren' && panel && back) || [top, spare, said, kept, panel, back];
  });
  await a.check('the panel opens; the providers can be pressed once the service is there', async () => { await a.press('[data-do="account"]'); return await a.until('!!document.querySelector(".account-box")') && await a.until('[...document.querySelectorAll("[data-provider]")].length===2&&[...document.querySelectorAll("[data-provider]")].every(e=>!e.disabled)', 30000); });
  await a.pic('panel-out');
  await a.check('it says that one of the two is enough', async () => /^Either one is enough/.test(await a.text('[data-either]')));
  await a.check('it fits', a.fits);
  await a.check('Escape, the cross and the dark around it close it; the focus goes back', async () => {
    await a.key('Escape'); const x = await a.closed(), f = await a.ev('document.activeElement?.dataset.do');
    await a.panel(); await a.do('close'); const y = await a.closed();
    await a.panel(); await a.tap(5, height / 2); const z = await a.closed();
    return (x && y && z && f === 'account') || [x, y, z, f];
  });
  await a.check('the Tab key stays in it', async () => { await a.panel(); const seen = []; for (let i = 0; i < 7; i++) { await a.key('Tab'); seen.push(await a.ev('!!document.activeElement.closest(".account-box")&&document.activeElement.tagName')); } return seen.every((x) => x === 'BUTTON' || x === 'A') || seen; });
  await a.check('Back closes it, and the page stays', async () => { await a.ev('history.back()'); return await a.closed() && await a.ev('__app.screen==="menu"'); });
  await a.check('closing the window of the provider says nothing', async () => {
    await a.panel(); await atWindow(a, '[data-provider="google"]', ({ send }) => { void send('Page.close', {}); return sleep(200); });
    const gone = await a.until('!/window that has opened/.test(document.querySelector(".account-box").textContent)', 12000);
    return (gone && await a.ev('!document.querySelector("[data-account-said]")&&!document.querySelector("[data-provider=google]").disabled')) || await a.text('.account-box');
  });

  // ---------------------------------------------------------------- the offer above the missions
  await a.check('the campaign offers to sign in, says that nobody has to, and it is in view', async () => {
    await a.closePanel(); await a.press('[data-menu="campaign"]'); await a.until('document.body.dataset.screen==="campaign"'); await sleep(500); await a.pic('campaign-offer');
    const s = await a.text('[data-sign-in-note]'), f = await a.ev(`(()=>{const n=document.querySelector('[data-sign-in-note]').getBoundingClientRect(),b=[...document.querySelectorAll('[data-sign-in-note] button')].map(e=>e.getBoundingClientRect());
      return n.top>=0&&n.bottom<=innerHeight&&n.right<=innerWidth&&b.every(q=>q.height>=44&&q.width>=44)||[n.top,n.bottom,innerHeight,b.map(q=>q.height)]})()`);
    return (/Sign in with Google or GitHub.*do not have to.*not guaranteed to be saved/.test(s) && f === true) || [s, f];
  });
  await a.check('its button opens the panel', async () => { await a.press('[data-do="note-sign-in"]'); const o = await a.until('!!document.querySelector(".account-box")', 3000); await a.do('close'); return o && a.closed(); });
  await a.check('"Not now" puts it aside, and it stays so in the list', async () => {
    await a.press('[data-do="note-not-now"]'); const x = await a.until('!document.querySelector("[data-sign-in-note]")', 2000);
    await a.press('[data-do="to-menu"]'); await a.until('document.body.dataset.screen==="menu"'); await a.press('[data-menu="campaign"]'); await a.until('document.body.dataset.screen==="campaign"');
    const y = await a.ev('!document.querySelector("[data-sign-in-note]")&&!!document.querySelector(".mission")'); await a.press('[data-do="to-menu"]'); return (x && y && await a.until('document.body.dataset.screen==="menu"')) || [x, y];
  });

  // ---------------------------------------------------------------- the same on both
  await a.check('signing in on A, with what it has', async () => { await enter(a, wren); return await a.synced() && await a.is('Wren', before, 'Rollo'); });
  await sleep(300); await a.pic('panel-in');
  await a.check('the panel says who and since when, and fits', async () => { const s = await a.text('.account-box'); return (/Your profile/.test(s) && /Scrapyard.*\/ \d+Open Country.*\/ \d+The Ruin.*\/ \d+/.test(s) && await a.ev('document.querySelector(".profile-name input").value') === 'Wren' && /Wren Alder/.test(s) && /wren@example\.com/.test(s) && /Synced at \d/.test(s) && await a.fits()) || s; });
  await a.check('the profile stands in the corner, with a green light', async () => { await a.closePanel(); return await a.ev('document.querySelector(".profile-btn").getAttribute("aria-label")+!!document.querySelector(".light.ok")') === 'Your profile: Syncedtrue'; });
  await a.pic('menu-in');
  await b.check('signing in on B brings all of it, the name into the profile, too', async () => { await enter(b, wren); const r = await b.is('Wren', before, 'Rollo'); const n = await b.until('document.querySelector(".profile-name input")?.value==="Wren"', 4000); return (r === true && n) || [r, n]; });
  await b.synced();
  await b.check('changes on B are sent by themselves', async () => {
    await b.press('.profile-name input'); await b.ev('document.querySelector(".profile-name input").select()'); await b.send('Input.insertText', { text: 'Wrenna' }); await b.ev('document.activeElement.blur()'); await b.closePanel();
    return b.sent(`${won(1, [true, false, false, false])};${rig('Bumper')}`);
  });
  await b.press('[data-menu="campaign"]'); await b.until('document.body.dataset.screen==="campaign"');
  await b.check('the campaign says where it is kept, and has the button, too', async () => { await b.ev('document.querySelector(".keep").scrollIntoView()'); await sleep(200); await b.pic('campaign-in'); return /are in your account/.test(await b.text('[data-said]')) && await b.text('.keep [data-do="account"]') === 'Synced'; });
  await a.check('A has them as soon as it is shown again (30 s after its last sync)', async () => {
    const wait = await a.ev('30500-(Date.now()-__app.accounts.state.syncedAt)'); if (wait > 0) await sleep(wait);
    await a.ev('document.dispatchEvent(new Event("visibilitychange"))');
    return await a.is('Wrenna', before + 1, 'Bumper', 'Rollo') === true || await a.all();
  });
  await a.check('a rig deleted on A goes from B with "Sync now"', async () => {
    await a.synced(); if (!await a.sent('__app.campaign.removeDesign("Rollo")')) return a.status();
    await b.panel(); await b.do('sync'); return b.is('Wrenna', before + 1, 'Bumper');
  });

  // ---------------------------------------------------------------- without a network, and signing out
  const net = (t, offline, latency = 0) => t.send('Network.emulateNetworkConditions', { offline, latency, downloadThroughput: -1, uploadThroughput: -1 });
  await b.check('without a network the panel says so, and when it tries again', async () => {
    await b.synced(); await net(b, true); await b.ev(rig('Late')); await b.has('waiting'); await sleep(200); await b.pic('panel-waiting');
    const s = await b.text('[data-account-state]'); return (/Not synced yet\. .*next try is at/.test(s) && await b.fits() === true) || [s, await b.fits()];
  });
  await b.check('signing out would lose something: it asks first', async () => { await b.do('sign-out'); const q = await b.until('document.querySelector("[data-account-step]").dataset.accountStep==="unsynced"', 25000); await b.pic('panel-unsynced'); return (q && /not in your account yet/.test(await b.text('.account-body')) && await b.fits() === true) || [await b.text('.account-box'), await b.fits()]; });
  await b.check('staying, and with the network back it is sent', async () => { await b.do('back'); await net(b, false); return await b.synced() || await b.status(); });
  await b.check('without an answer it cannot be checked what the account has: three choices, trying again first', async () => {
    await net(b, true); await b.do('sign-out'); const u = await b.until('document.querySelector("[data-account-step]").dataset.accountStep==="unchecked"'); await sleep(200); await b.pic('panel-unreached');
    const s = await b.text('.account-body'), f = await b.fits(); return (u && /^Your account cannot be reached right now.*Try again.*keep.*remove/.test(s) && f === true && await b.is('Wrenna', before + 1, 'Bumper', 'Late') === true) || [s, f];
  });
  await b.check('trying again on a slow network: the button shows that it works, and nothing else changes', async () => {
    await net(b, false, 2500); await b.do('sign-out'); await sleep(400); await b.pic('panel-working');
    const w = await b.ev('(()=>{const e=document.querySelector("[data-account-do=sign-out]");return [e.disabled,e.getAttribute("aria-busy"),!!e.querySelector(".spinner"),document.querySelector("[data-account-step]").dataset.accountStep].join()})()');
    await net(b, false); return (w === 'true,true,true,unchecked' && await b.has('out', 25000)) || [w, await b.status()];
  });
  await b.check('signing out leaves nothing of the player on B', async () => {
    if (!await b.has('out')) return b.status();
    await sleep(200); const left = await b.ev('Object.keys(localStorage).filter(k=>/^rrr\\.(campaign|designs|name|account)/.test(k)).join()');
    return (left === '' && await b.is('', 0) === true && /signed out/.test(await b.text('.account-box'))) || [left, await b.all()];
  });
  await b.check('signing in again brings it back', async () => { await enter(b, wren); return await b.synced() && b.is('Wrenna', before + 1, 'Bumper', 'Late'); });

  // ---------------------------------------------------------------- somebody else
  await b.check('when the sign-in has run out everything stays, and it says so', async () => {
    await b.ev(forget);
    await b.send('Page.navigate', { url }); await sleep(500); await come(b);
    if (!await b.has('expired')) return b.status();
    await b.panel(); await sleep(300); await b.pic('panel-expired');
    const f = await b.fits(); return (await b.is('Wrenna', before + 1, 'Bumper', 'Late') === true && f === true && await b.text('[data-do="account"]') === 'Sign in again') || f;
  });
  await b.check('somebody else on B: a question, and nothing is touched', async () => {
    await enter(b, hobb); if (!await b.has('foreign')) return b.status();
    await sleep(300); await b.pic('panel-foreign'); const f = await b.fits();
    return (/belong to another account, or one that was deleted/.test(await b.text('.account-body')) && await b.is('Wrenna', before + 1, 'Bumper', 'Late') === true && f === true) || f;
  });
  await b.check('it comes up by itself after a reload', async () => { await b.send('Page.navigate', { url }); await sleep(500); await come(b); return await b.until('__app.accounts.state.status==="foreign"&&!!document.querySelector("[data-account-do=adopt]")', 15000); });
  await b.check('keeping them signs the other one out', async () => { await b.do('leave'); return await b.has('expired') && await b.is('Wrenna', before + 1, 'Bumper', 'Late'); });
  await b.check('replacing them asks first; the other account is empty, so nothing is replaced', async () => {
    await enter(b, hobb); await b.has('foreign'); await b.do('ask-replace'); await sleep(200); await b.pic('panel-replace'); const f = await b.fits(), s = await b.text('.account-body');
    if (f !== true || !/3 cogs, 2 saved designs/.test(s)) return [f, s];
    await b.do('replace'); const e = await b.until('document.querySelector("[data-account-step]")?.dataset.accountStep==="empty"'); await b.pic('panel-empty');
    return (e && await b.fits() === true && await b.is('Wrenna', before + 1, 'Bumper', 'Late')) || b.text('.account-box');
  });
  await b.check('adding them to it: now that account has them, too', async () => { await b.do('adopt'); return await b.synced() && await b.is('Wrenna', before + 1, 'Bumper', 'Late'); });
  await b.check('signing out without being signed in: three choices, and a question before anything goes', async () => {
    await b.ev(forget); await b.send('Page.navigate', { url }); await sleep(500); await come(b); if (!await b.has('expired')) return b.status();
    await b.panel(); await b.do('sign-out'); const u = await b.until('document.querySelector("[data-account-step]").dataset.accountStep==="unchecked"'); await sleep(200); await b.pic('panel-unchecked'); const f = await b.fits();
    if (!u || f !== true) return [u, f];
    await b.do('ask-lose'); await sleep(200); await b.pic('panel-lose'); const g = await b.fits(); if (g !== true) return g;
    await b.do('back'); await b.do('sign-out'); await b.until('!!document.querySelector("[data-account-do=ask-lose]")'); await b.do('ask-lose'); await b.do('lose');
    return await b.has('out') && b.is('', 0);
  });
  await b.check('or keeping them', async () => {
    await enter(b, hobb); await b.synced(); const had = await b.is('Wrenna', before + 1, 'Bumper', 'Late');
    await b.ev(forget); await b.send('Page.navigate', { url }); await sleep(500); await come(b); await b.has('expired'); await b.panel(); await b.do('sign-out'); await b.until('!!document.querySelector("[data-account-do=keep-here]")'); await b.do('keep-here');
    return (had === true && await b.has('out') && await b.is('Wrenna', before + 1, 'Bumper', 'Late')) || [had, await b.status()];
  });
  await b.check('somebody else again, with progress: it takes the place of what is here', async () => {
    await enter(b, wren); await b.synced(); await b.ev(forget); await b.send('Page.navigate', { url }); await sleep(500); await come(b); await b.has('expired');
    await b.ev(rig('Unsent')); await enter(b, hobb); if (!await b.has('foreign')) return b.status();
    await b.do('ask-replace'); await b.do('replace'); return await b.synced() && b.is('Wrenna', before + 1, 'Bumper', 'Late');
  });
  await a.check('and nothing of the first player is lost', async () => { await a.panel(); await a.do('sync'); return await a.synced() && a.is('Wrenna', before + 1, 'Bumper', 'Late'); });

  // ---------------------------------------------------------------- two ways, and the end
  await b.check('GitHub with an address that has a Google account: it says what to do, and that works', async () => {
    await b.do('sign-out'); await b.has('out'); await enter(b, wren, 'github');
    const said = await b.until('/already have an account with this address through Google/.test(document.querySelector("[data-account-said]")?.textContent)'); await b.pic('panel-otherway'); const f = await b.fits();
    const look = await b.ev('!document.querySelector("[data-account-said].bad")&&document.querySelector(".door.next")?.dataset.provider==="google"');
    if (!said || f !== true || !look) return [await b.text('.account-box'), f, look];
    // (That the two are joined then is checked by tools/account-rules.mjs: the stand-in's window hands out tokens for GitHub that it does not take itself.)
    await enter(b, wren); await b.synced(); return b.is('Wrenna', before + 1, 'Bumper', 'Late');
  });
  await a.check('deleting the account asks first, and says what goes and what stays', async () => { await a.panel(); await a.do('delete'); await sleep(200); await a.pic('panel-delete'); const s = await a.text('.account-body'), f = await a.fits(); return (/Deleted for good/.test(s) && /What stays/.test(s) && f === true) || [s, f]; });
  await a.check('confirmed as somebody else nothing is deleted', async () => { await atWindow(a, '[data-account-do="erase-google"]', choose(hobb)); return await a.until('/different account/.test(document.querySelector("[data-account-said]")?.textContent)') && await a.status() === 'synced' || a.text('.account-box'); });
  await a.check('deleted: A plays on without an account, with everything', async () => {
    await atWindow(a, '[data-account-do="erase-google"]', choose(wren)); if (!await a.has('out')) return [await a.status(), await a.text('.account-box')];
    const left = (await (await fetch(`${DATA}/v1/projects/${PROJECT}/databases/(default)/documents:runQuery`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'saves', allDescendants: true }] } }) })).json()).filter((r) => r.document && !/"name": ?".*hobb/i.test(JSON.stringify(r)));
    const theirs = new Set(left.map((r) => r.document.name.split('/')[6]));
    return (await a.is('Wrenna', before + 1, 'Bumper', 'Late') === true && theirs.size === 1 && /is deleted/.test(await a.text('[data-account-said]'))) || [await a.all(), [...theirs]];
  });
  await b.check('B finds the account empty, sends nothing, and asks', async () => {
    await b.panel(); await b.do('sync'); if (!await b.has('erased')) return [await b.status(), await b.text('.account-box')];
    await sleep(200); await b.pic('panel-erased'); return b.fits();
  });
  await b.check('signing out there keeps the copy', async () => { await b.do('sign-out'); return await b.has('out') && await b.is('Wrenna', before + 1, 'Bumper', 'Late'); });
  // (What the service itself writes to the console about a missing network is meant for developers.)
  for (const t of [a, b]) await t.check('no page errors', async () => { const e = t.errors.filter((x) => !/firestore|firebase|ERR_INTERNET|INTERNET_DISCONNECTED/i.test(x)); return e.length === 0 || e.slice(0, 3); });
}

/** The game as it is published: with nothing of accounts where there is no project, and without a request where there is one. */
async function built() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const google = (u) => /google|gstatic|firebase|firestore/i.test(u);
  for (const config of ['null', "{ apiKey: 'demo-key', authDomain: 'demo-rrr.firebaseapp.com', projectId: 'demo-rrr', appId: 'demo-app' }"]) {
    const dir = mkdtempSync(join(tmpdir(), 'rrr-built-'));
    const swap = { name: 'other-project', enforce: 'pre', transform: (code, id) => (id.endsWith('/src/account/config.ts') ? code.replace(/(export const ACCOUNT_CONFIG[^=]*=)[\s\S]*?;(\r?\n)/, (_, a, end) => `${a} ${config};${end}`) : null) };
    await build({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'error', plugins: [swap], build: { outDir: dir, emptyOutDir: true } });
    const srv = createServer((q, s) => {
      const file = join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
      if (!file.startsWith(dir) || !existsSync(file)) { s.statusCode = 404; s.end(); return; }
      s.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream'); s.end(readFileSync(file));
    });
    await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
    try {
      const at = `http://127.0.0.1:${srv.address().port}/`, t = await open(`${at}?debug&account=emulator`, config === 'null' ? 'without a project' : 'with a project');
      await come(t); await sleep(3000);
      const words = `(()=>{const s=document.body.innerText;return /sign in|account|privacy|sync/i.test(s)||!!document.querySelector('[data-do=account],.account-host,.account-slot')})()`;
      const menu = await t.ev(words); await t.pic(config === 'null' ? 'built-without' : 'built-with');
      await t.press('[data-menu="campaign"]'); await t.until('document.body.dataset.screen==="campaign"'); await sleep(500);
      const list = await t.ev(words), line = await t.text('[data-said]');
      if (config === 'null') {
        await t.check('nothing about accounts on the menu or in the campaign, whatever the address says', async () => (!menu && !list && line === 'Keeps your cogs and designs, or takes them to another device.') || [menu, list, line]);
        await t.check('nothing of it in the storage', async () => { const k = await t.ev('Object.keys(localStorage).filter(k=>/account|firebase/.test(k)).join()'); return k === '' || k; });
      } else await t.check('the button, and the page about privacy', async () => (menu && list && await t.text('[data-do="account"]') === 'Sign in' && (await fetch(`${at}privacy.html`)).ok) || [menu, list]);
      await t.check(`none of ${t.asked.length} requests goes to Google, nor for the part for accounts`, async () => { const g = t.asked.filter(google); return g.length === 0 || g; });
      await t.check('no page errors', async () => t.errors.length === 0 || t.errors.slice(0, 3));
      if (config !== 'null') { await t.send('Page.navigate', { url: `${at}privacy.html` }); await sleep(700); await t.pic('privacy'); }
    } finally { srv.close(); rmSync(dir, { recursive: true, force: true }); }
  }
}

try { await (who === 'built' ? built() : devices()); } catch (e) { failed++; console.log(`FAIL  ${e.stack}`); } finally { for (const p of pages) await p.close(); }
console.log(`${passed} passed, ${failed} failed (${who})`);
process.exit(failed ? 1 : 0);
