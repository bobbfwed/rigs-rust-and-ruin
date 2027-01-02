// Helper for scripts that use the running game the way a player does: headless Edge over its debugging
// port, with real mouse or touch input. Used by tools/controls.mjs and tools/playmatch.mjs.
//   const t = await openPage({ url, touch, width, height, dpr });  ...  await t.close();
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

/** `count` tabs of one browser, each with its own input and list of page errors. */
export async function openPages(o) { return process.argv.includes('--phone') ? openOnPhone(o) : openHere(o); }

export async function openHere({ urls, touch = false, width = 1600, height = 900, dpr = touch ? 2 : 1, gpu = process.argv.includes('--gpu') }) {
  const port = 9300 + Math.floor(Math.random() * 1500);
  const profile = mkdtempSync(join(tmpdir(), 'edge-play-'));
  const browser = spawn(EDGE, ['--headless=new', ...(gpu ? ['--ignore-gpu-blocklist', '--enable-gpu'] : ['--disable-gpu']), '--no-first-run', '--mute-audio', '--hide-scrollbars',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
  const api = async (path, method = 'GET') => (await fetch(`http://127.0.0.1:${port}${path}`, { method })).json();
  const close = async () => { for (const p of pages) p.ws.close(); browser.kill(); await sleep(400); try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser lets go of it later */ } };
  const pages = [];
  try {
    let first = null;
    for (let i = 0; i < 80 && !first; i++) { try { first = (await api('/json/list')).find((t) => t.type === 'page'); } catch { /* not up yet */ } if (!first) await sleep(250); }
    if (!first) throw new Error('Edge did not start');
    for (let i = 0; i < urls.length; i++) {
      // Every further page in a window of its own: a tab in the background draws nothing.
      const target = i === 0 ? first : await newWindow(api);
      pages.push(await attach(target.webSocketDebuggerUrl, { url: urls[i], touch, width, height, dpr }));
    }
  } catch (e) { await close(); throw e; }
  return { pages, close };
}

/**
 * `--phone`: the same on an Android phone at the USB cable, in its real Chrome with its real size and speed. One tab, always the
 * same one, of the page served on this computer (its storage is emptied first, as a new browser has it). Other tabs are never touched.
 * The phone must be unlocked; hold it sideways, or set its rotation before.
 */
export async function openOnPhone({ urls }) {
  const adb = (...a) => execFileSync(process.env.ADB ?? join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk/platform-tools/adb.exe'), a, { encoding: 'utf8' });
  if (urls.length > 1) throw new Error('one page at a time on the phone');
  if (/isKeyguardShowing=true/.test(adb('shell', 'dumpsys window | grep isKeyguardShowing')) || !/mCallState=0/.test(adb('shell', 'dumpsys telephony.registry | grep mCallState'))) throw new Error('the phone is locked or in a call');
  const at = new URL(urls[0]);
  if (!['localhost', '127.0.0.1'].includes(at.hostname)) throw new Error('only a page served on this computer');
  at.hostname = 'localhost';
  adb('reverse', `tcp:${at.port}`, `tcp:${at.port}`);
  adb('forward', 'tcp:9223', 'localabstract:chrome_devtools_remote');
  const find = async () => (await (await fetch('http://127.0.0.1:9223/json/list')).json()).find((t) => t.type === 'page' && t.url.startsWith(at.origin));
  let tab = await find().catch(() => null);
  if (!tab) adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `${at.origin}/manifest.webmanifest`, 'com.android.chrome');
  else adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
  for (let i = 0; i < 40 && !tab; i++) { await sleep(250); tab = await find().catch(() => null); }
  if (!tab) throw new Error('no tab on the phone');
  const t = await attach(tab.webSocketDebuggerUrl, { url: at.href, touch: true, phone: true });
  // The size once the page is there; the screen stays on while the page is open.
  await t.until('document.readyState==="complete"', 20000);
  [t.width, t.height] = await t.ev('[innerWidth,innerHeight]');
  await t.ev('navigator.wakeLock?.request("screen").then(()=>1,()=>0)');
  return { pages: [t], close: async () => { t.ws.close(); await sleep(300); } };
}

async function newWindow(api) {
  const ws = new WebSocket((await api('/json/version')).webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const id = await new Promise((resolve) => {
    ws.onmessage = (m) => { const g = JSON.parse(m.data); if (g.id === 1) resolve(g.result.targetId); };
    ws.send(JSON.stringify({ id: 1, method: 'Target.createTarget', params: { url: 'about:blank', newWindow: true } }));
  });
  ws.close();
  return (await api('/json/list')).find((t) => t.id === id);
}

export async function openPage(o) {
  const { pages, close } = await openPages({ ...o, urls: [o.url] });
  return Object.assign(pages[0], { close });
}

async function attach(address, { url, touch, width, height, dpr, phone = false }) {
  const ws = new WebSocket(address);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 1;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = (m) => {
    const g = JSON.parse(m.data);
    if (g.id) { waiting.get(g.id)?.(g); waiting.delete(g.id); }
    if (g.method === 'Runtime.exceptionThrown') errors.push(g.params.exceptionDetails.exception?.description || g.params.exceptionDetails.text);
    if (g.method === 'Runtime.consoleAPICalled' && g.params.type === 'error') errors.push(g.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((resolve) => { const id = nextId++; waiting.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable');
  await send('Runtime.enable');
  if (phone) {
    await send('Page.bringToFront');
    await send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
  } else await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: touch, ...(touch ? { screenOrientation: { type: 'landscapePrimary', angle: 90 } } : {}) });
  if (!phone) await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (touch && !phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url });

  let p = [0, 0];
  const touchTo = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const mouse = (type, x, y, more = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...more });
  const t = {
    ws, send, errors, touch, width, height, phone,
    async ev(js) {
      const r = await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(`${r.result.exceptionDetails.exception?.description} in ${js.slice(0, 120)}`);
      return r.result?.result?.value;
    },
    /** Wait until an expression is true; false after `ms`. */
    async until(js, ms = 8000) { const end = Date.now() + ms; while (Date.now() < end) { if (await t.ev(js)) return true; await sleep(100); } return false; },
    async down(x, y, button = 'left') { p = [x, y]; if (touch) await touchTo('touchStart', [p]); else { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button, clickCount: 1 }); } },
    async move(x, y, steps = 8) {
      const [a, b] = p;
      for (let i = 1; i <= steps; i++) { const q = [a + ((x - a) * i) / steps, b + ((y - b) * i) / steps]; if (touch) await touchTo('touchMove', [q]); else await mouse('mouseMoved', q[0], q[1], { button: 'left', buttons: 1 }); await sleep(16); }
      p = [x, y];
    },
    async up(button = 'left') { if (touch) await touchTo('touchEnd', []); else await mouse('mouseReleased', p[0], p[1], { button, clickCount: 1 }); await sleep(60); },
    async tap(x, y, button = 'left') { await t.down(x, y, button); await sleep(45); await t.up(button); await sleep(260); },
    async drag(a, b, hold = 60) { await t.down(...a); await t.move(...b); await sleep(hold); await t.up(); await sleep(260); },
    async pinch([x, y], from, to) {
      const at = (d) => [[x - d, y], [x + d, y]];
      await touchTo('touchStart', at(from));
      for (let i = 1; i <= 10; i++) { await touchTo('touchMove', at(from + ((to - from) * i) / 10)); await sleep(16); }
      await touchTo('touchEnd', []); await sleep(200);
    },
    /** Two fingers side by side from one place to another. */
    async slide([x, y], [x1, y1]) {
      const at = (u) => [-40, 40].map((d) => [x + (x1 - x) * u + d, y + (y1 - y) * u]);
      await touchTo('touchStart', at(0));
      for (let i = 1; i <= 12; i++) { await touchTo('touchMove', at(i / 12)); await sleep(16); }
      await touchTo('touchEnd', []); await sleep(200);
    },
    async wheel(x, y, dy) { await mouse('mouseWheel', x, y, { deltaX: 0, deltaY: dy }); await sleep(200); },
    async key(key, { ctrl = false, shift = false } = {}) {
      const code = key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key;
      const vk = { ' ': 32, Delete: 46, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key] ?? key.toUpperCase().charCodeAt(0);
      const e = { key, code, windowsVirtualKeyCode: vk, modifiers: (ctrl ? 2 : 0) | (shift ? 8 : 0) };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...e }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...e }); await sleep(150);
    },
    /** Middle of the first element on show that a tap there would really reach; null if none. */
    async at(selector) {
      return t.ev(`(()=>{for(const e of document.querySelectorAll(${JSON.stringify(selector)})){e.scrollIntoView?.({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;if(!r.width||!r.height)continue;const o=document.elementFromPoint(x,y);if(o&&(e.contains(o)||o.contains(e)&&e.classList.contains('bar')))return [x,y]}return null})()`);
    },
    /** Waits until an element stays where it is: the menu moves a little while the page is still loading. */
    async still(selector) {
      for (let i = 0, was = ''; i < 30; i++) { const now = JSON.stringify(await t.at(selector)); if (now === was && now !== 'null') return; was = now; await sleep(120); }
    },
    /** Tap an element; throws if it is not there or covered. */
    async press(selector, button) { const q = await t.at(selector); if (!q) throw new Error(`cannot reach ${selector}`); await t.tap(q[0], q[1], button); return q; },
    /** Press a button of the start menu, by its `data-menu`, after going to the page of the menu it is on. */
    async menu(name) {
      const on = { campaign: 'single', solo: 'single', continue: 'single', 'drop-solo': 'single', public: 'multi', host: 'multi', join: 'multi' }[name] ?? 'main';
      if (await t.ev('__app.state.menu') !== on) {
        if (await t.ev('__app.state.menu') !== 'main') await t.press('.menu-page:not(.off) [data-menu="back"]');
        if (on !== 'main') { await t.still(`[data-menu="${on}"]`); await t.press(`[data-menu="${on}"]`); }
        await t.until(`__app.state.menu===${JSON.stringify(on)}&&!document.querySelector('[data-page="${on}"]').classList.contains('off')`, 3000);
      }
      // (On a busy computer the page of the menu is a few frames late.)
      for (let i = 0; i < 30 && !await t.at(`[data-menu="${name}"]`); i++) await sleep(100);
      return t.press(`[data-menu="${name}"]`);
    },
    async picture(file) { const r = await send('Page.captureScreenshot', { format: 'png' }); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(r.result.data, 'base64')); },
  };
  return t;
}

/**
 * Real fingers: each with a number of its own, put down and lifted by themselves, and never quite still. A finger that does
 * not tremble proves little: nothing on a phone holds like that.
 *   const f = fingers(t);  await f.down(1, x, y);  await f.tremble(6000);  await f.slide(1, x2, y2);  await f.up(1);
 */
export function fingers(t) {
  const on = new Map(), send = (type, touchPoints) => t.send('Input.dispatchTouchEvent', { type, touchPoints });
  const all = () => [...on].map(([id, p]) => ({ id, x: p.x + p.dx, y: p.y + p.dy, radiusX: p.r, radiusY: p.r + 2, force: 0.6 }));
  let n = 0;
  const f = {
    async down(id, x, y) { on.set(id, { x, y, dx: 0, dy: 0, r: 10 }); await send('touchStart', all()); },
    /** All that are down tremble for so long, by a few pixels, each in its own way. */
    async tremble(ms, far = 4) {
      const end = Date.now() + ms;
      do { n++; for (const [id, p] of on) { p.dx = Math.sin(n * 0.9 + id) * far; p.dy = Math.cos(n * 1.3 + id * 2) * far; p.r = 10 + Math.sin(n * 0.4) * 3; } await send('touchMove', all()); await sleep(16); } while (Date.now() < end);
    },
    async slide(id, x, y, steps = 12) { const p = on.get(id), a = p.x, b = p.y; for (let i = 1; i <= steps; i++) { p.x = a + ((x - a) * i) / steps; p.y = b + ((y - b) * i) / steps; await f.tremble(0); } },
    /** (An end names the finger that is lifted, unless it is the last.) */
    async up(id) { const p = all().find((q) => q.id === id); on.delete(id); await send('touchEnd', on.size ? [p] : []); await sleep(60); },
  };
  return f;
}

/** Gives the player a name. */
export async function enterName(t, name) {
  // (Its field is only in the lobby with others, where twotabs.mjs types into it.)
  await t.ev(`__app.setName(${JSON.stringify(name)})`);
}

/**
 * Holds a finger on every button and on the picture for longer than a phone needs to call it a long press.
 * Returns what went wrong: words selected, or the browser's own menu coming up. Nothing gets pressed.
 * (This desktop browser selects nothing by a long press whatever the styles say, so it is also asked what
 * "select everything" takes, whether each place refuses the menu, and whether a double tap could zoom.)
 */
export async function longPresses(t) {
  await t.ev(`window.__menus=0;window.__menuSeen||=(addEventListener('contextmenu',e=>{setTimeout(()=>{if(!e.defaultPrevented)window.__menus++})},true),true)`);
  const spots = await t.ev(`[...document.querySelectorAll('button,canvas.world,.tl-track,.pill,h1,h2')].flatMap(e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,o=document.elementFromPoint(x,y);return r.width&&o&&(e.contains(o)||e.tagName==='CANVAS')?[[x,y,(e.dataset.do||e.getAttribute('aria-label')||e.textContent||e.className).trim().slice(0,30)]]:[]})`);
  const bad = [];
  for (const [x, y, name] of spots) {
    await t.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await sleep(620);
    const s = await t.ev('getSelection().toString()+(window.__menus?"[menu]":"")');
    await t.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    if (s) { bad.push(`${name}: ${s.slice(0, 30)}`); await t.ev('getSelection().removeAllRanges();window.__menus=0'); }
  }
  bad.push(...await t.ev(`(()=>{const bad=[];
    getSelection().selectAllChildren(document.body);
    const got=getSelection().toString().replace(/\\s+/g,' ').trim();getSelection().removeAllRanges();
    const may=[...document.querySelectorAll('.room-code,.chat-list')].map(e=>e.innerText.replace(/\\s+/g,' ').trim()).filter(Boolean);
    let rest=got;for(const m of may)rest=rest.replace(m,'');if(rest.trim())bad.push('can be selected: '+rest.trim().slice(0,80));
    for(const e of document.querySelectorAll('button,canvas')){if(!e.offsetWidth)continue;const ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true});e.dispatchEvent(ev);if(!ev.defaultPrevented)bad.push('menu on '+(e.dataset.do||e.className));
      let zoom=true;for(let p=e;p;p=p.parentElement)if(getComputedStyle(p).touchAction!=='auto')zoom=false;if(zoom)bad.push('double tap zooms on '+(e.dataset.do||e.className))}
    return bad})()`));
  return { tried: spots.length, bad };
}

/** From the menu into a solo match with settings of our own, by the page's own controls. */
export async function startSolo(t, settings = {}, { hints = false } = {}) {
  if (!await t.until('!!window.__app && !!document.querySelector("[data-menu=solo]")', 30000)) throw new Error('the menu did not come');
  if (!hints) await t.ev('localStorage.setItem("rrr.hints","1");localStorage.setItem("rrr.tips","flag,join,lift")');
  await enterName(t, 'Wren');
  await t.menu('solo');
  if (!await t.until('__app.screen==="lobby" && __app.room.seats.some(s=>s.kind==="bot")', 15000)) throw new Error('no lobby');
  if (Object.keys(settings).length) await t.ev(`__app.configure(${JSON.stringify(settings)})`);
  await sleep(300);
  if (!await t.until('[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Start")', 15000)) throw new Error('no Start button');
  await t.ev('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Start").scrollIntoView()');
  const q = await t.ev('(()=>{const r=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Start").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()');
  await t.tap(q[0], q[1]);
  if (!await t.until('!!window.__game?.ed', 20000)) throw new Error('no game screen');
  await sleep(900);
}
