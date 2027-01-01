// Tries every control of the game screen on the running page with real mouse or touch input, and prints
// PASS or FAIL for each. (The playhead, what is done by hand in a battle, live rounds and teams: hands.mjs.) Needs the dev server (or a build opened with ?debug).
//   node tools/controls.mjs [mouse|touch] [http://localhost:5173/] [--size=1600x900] [--picture=<folder>]
// Both kinds of input at once: run it twice, side by side.
import { enterName, longPresses, openPage, sleep, startSolo } from './page.mjs';

const args = process.argv.slice(2);
const touch = args.includes('touch');
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const [width, height] = (opt('size') ?? (touch ? '844x390' : '1600x900')).split('x').map(Number);
const folder = opt('picture');
const small = height < 520;

const t = await openPage({ url: `${base}?t=local&debug`, touch, width, height });
let failed = 0, passed = 0;
const near = (a, b, d = 0.01) => Math.abs(a - b) <= d;
async function check(name, fn) {
  let ok = false, why = '';
  try { const r = await fn(); ok = r === true || r === undefined; if (!ok) why = JSON.stringify(r); } catch (e) { why = e.message; }
  if (ok) passed++; else { failed++; if (folder) await t.picture(`${folder}/fail-${touch ? 'touch' : 'mouse'}-${failed}.png`); }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${why ? `   ${why}` : ''}`);
}

/** What the screen knows. */
const S = () => t.ev(`(()=>{const g=__game,e=g.ed,m=e?.model,c=g.pic.r.camera;return {phase:__app.room.phase,round:__app.room.match.round,money:m?.rig.credits,beams:m?.rig.beams.length,parts:m?.rig.parts.map(p=>({...p})),
  orders:m?.items.map(i=>({id:i.id,...i.o})),order:e?.order,stops:m?.stops.map(s=>({...s})),moves:m?.moves.length,finding:e?.finding,sel:e?.sel,tool:e?.tool,armed:e?.armed,view:e?.view,lane:e?.lane,card:document.querySelector('.card')?.dataset.card??null,x:c.tx,y:c.ty,k:c.tk,playing:!!e?.head.playing,head:e?.head.at,
  summary:!!g.summary,follow:g.cam.follow,say:g.toast.hidden?'':g.toast.textContent,wear:m?m.rig.beams.filter(b=>b.wear>0).length+m.rig.parts.filter(b=>b.wear>0).length:0,core:m?.rig.core}})()`);
const settled = () => t.until('(()=>{const c=__game.pic.r.camera;return Math.abs(c.tk/c.k-1)<.002&&Math.hypot(c.tx-c.x,c.ty-c.y)*c.k<.6&&!__game.dirty})()', 6000);
/** Screen place of the joint so many steps from the Core. */
const joint = (dx, dy) => t.ev(`(()=>{const c=__game.pic.r.camera,r=__game.ed.rig;return [c.toScreenX(r.x+${dx}*10),c.toScreenY(r.y+${dy}*10)]})()`);
const mid = async (a, b) => { const p = await joint(...a), q = await joint(...b); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
const key = (dx, dy) => (dy + 128) * 256 + dx + 128;
/** A dragged thing floats above a finger. */
const lift = ([x, y]) => [x, y + (touch ? 58 : 0)];
const openLane = async (id) => { if (small) await t.press(`[data-lane-tab="${id}"]`); else await t.press(`[data-lane-label="${id}"]`); await settled(); };
const lane = async (id, s) => {
  const p = await t.ev(`(()=>{const e=document.querySelector('[data-lane="${id}"]');if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+12+(r.width-24)*${s}/20,r.y+r.height/2]})()`);
  if (!p) throw new Error(`no line ${id}`);
  return p;
};
const home = async () => { await t.ev('__game.ed.clear();__game.ed.armed=null;__game.ed.showRig();__game.toast.hidden=true;__game.changed()'); await settled(); };
const wipe = async () => { await t.ev('(()=>{const m=__game.ed.model;m.set([],[],null);m.setStops([]);__game.ed.refresh();__game.ed.clear();__game.changed()})()'); await home(); };
const gunLane = `p${key(0, -5)}`;

try {
  // --- a long press must not select words or open the browser's menu
  const held = async (where) => { const r = await longPresses(t); console.log(`      (${where}: ${r.tried} places held)`); return (r.tried > 1 && !r.bad.length) || r; };
  if (touch) {
    await t.until('!!window.__app && !!document.querySelector("[data-menu=solo]")', 30000);
    await check('long press in the menu selects nothing', () => held('menu'));
    await enterName(t, 'Wren');
    await t.menu('solo');
    await t.until('__app.screen==="lobby"', 15000);
    await check('long press in the lobby selects nothing', () => held('lobby'));
    await t.ev('__app.leave()');
    await sleep(500);
  }
  await startSolo(t, { planMs: 0, playerCount: 6, live: false, map: 'longgorge' }, { hints: true });

  // --- hints
  await check('the first hint says what it is all about', async () => await t.ev('document.querySelector("[data-hint]")?.dataset.hint') === 'goal' && /last one wins/.test(await t.ev('document.querySelector("[data-hint]").textContent')));
  await check('hint: Next', async () => { await t.press('[data-hint-next]'); return await t.ev('document.querySelector("[data-hint]")?.dataset.hint') === 'beam'; });
  await check('hint: Skip all, and it is remembered', async () => { await t.press('[data-hint-skip]'); return await t.ev('!document.querySelector("[data-hint]") && localStorage.getItem("rrr.hints")!==null && localStorage.getItem("rrr.tips")==="flag,join,lift"'); });

  if (touch) await check('long press on the game screen selects nothing', () => held('game'));

  // --- the shop
  for (const m of ['steel', 'stone', 'cable', 'plate', 'reactive', 'timber']) await check(`material ${m}`, async () => { await t.press(`[data-tool="${m}"]`); return (await S()).tool === m; });
  await check('a part of a later round says when it comes', async () => { await t.press('[data-tool="howitzer"]'); return /round 5/.test((await S()).say); });
  await home();
  await check('a beam pulled out of a joint, and its price', async () => {
    const a = await S(); await t.drag(await joint(4, -1), lift(await joint(7, -3))); await sleep(200);
    const b = await S(); return (b.beams === a.beams + 1 && b.money < a.money) || { a: a.beams, b: b.beams, say: b.say };
  });
  await check('a pull that starts a little beside a joint', async () => {
    const a = await S(), p = await joint(-4, -1), q = lift(await joint(-7, -3)); await t.drag([p[0] - (touch ? 24 : 17), p[1]], [q[0], q[1]]); await sleep(200); const b = await S(); const ok = b.beams === a.beams + 1; if (ok) await t.press('[data-do="undo"]'); return ok || { a: a.beams, b: b.beams, say: b.say };
  });
  await check('a tap on the money explains the limit', async () => { await t.press('[data-do="money"]'); return /two rounds.*lost after this round|extra for a poor start/.test((await S()).say); });
  await check('Undo', async () => { const a = await S(); await t.press('[data-do="undo"]'); const b = await S(); return b.beams === a.beams - 1 && b.money > a.money; });
  await check('Redo', async () => { const a = await S(); await t.press('[data-do="redo"]'); return (await S()).beams === a.beams + 1; });
  await wipe();
  await check('a beam by two taps', async () => { const a = await S(); await t.tap(...await joint(4, -1)); await t.tap(...await joint(7, -3)); await sleep(150); const b = await S(); return b.beams === a.beams + 1 || b; });
  await check('tap on a beam opens its bar', async () => { await home(); await t.tap(...await mid([4, -1], [7, -3])); return (await S()).card === 'beam' || await S(); });
  await check('swap the material in the bar', async () => { const a = await S(); await t.press('[data-swap="steel"]'); const b = await S(); return b.money < a.money && b.beams === a.beams; });
  await check('remove the beam in the bar', async () => { const a = await S(); if (a.card !== 'beam') await t.tap(...await mid([4, -1], [7, -3])); await t.press('.card [data-do="remove"]'); return (await S()).beams === a.beams - 1; });
  await wipe();
  await check('a part pulled from the side onto a joint', async () => { const a = await S(); const p = await t.at('[data-tool="scatter"]'), to = lift(await joint(2, -4)); await t.down(...p); await t.move(p[0] + (small ? -40 : 40), p[1]); await t.move(...to); await sleep(80); await t.up(); await sleep(200); const b = await S(); return b.parts.length === a.parts.length + 1 || b.say; });
  await check('Undo takes the part away', async () => { const a = await S(); await t.press('[data-do="undo"]'); return (await S()).parts.length === a.parts.length - 1; });
  await home();
  await check('a part by tapping it, then the joint', async () => { const a = await S(); await t.press('[data-tool="scatter"]'); await settled(); await t.tap(...await joint(-2, -4)); await sleep(150); const b = await S(); return b.parts.length === a.parts.length + 1 || b.say; });
  await home();
  await check('tap on a part opens its bar', async () => { await t.press('[data-tool="timber"]'); await settled(); await t.tap(...await joint(-2, -4)); const b = await S(); return b.card === 'part' || b; });
  await check('add a shot from the bar of a gun', async () => { await settled(); await t.press('[data-do="add-shot"]'); return (await S()).orders.length === 1; });
  await home();
  await check('the tool Remove takes a part off, with its orders', async () => { const a = await S(); await t.press('[data-tool="cut"]'); await settled(); await t.tap(...await joint(-2, -4)); const b = await S(); return b.parts.length === a.parts.length - 1 && b.orders.length === 0 || b; });
  await wipe();
  await check('tap on the Core opens its bar', async () => { await t.press('[data-tool="timber"]'); await settled(); await t.tap(...await joint(0, 0)); return (await S()).card === 'core' || await S(); });
  await wipe();

  // --- the timeline
  await openLane(gunLane);
  await check('tap on a gun\'s line gives a shot, and it is selected', async () => { await t.tap(...await lane(gunLane, 3)); await settled(); const b = await S(); return (b.orders.length === 1 && b.orders[0].at === 180 && b.order === b.orders[0].id && b.view === 'aim') || b.orders; });
  await check('the whole flight is drawn', async () => t.until('(__game.ed.path?.length??0)>20', 4000));
  await check('pull the handle: angle and power', async () => {
    const a = (await S()).orders[0]; await settled();
    const h = await t.ev('[__game.ed.handle.x,__game.ed.handle.y]');
    await t.down(...h); await t.move(h[0] + 26, h[1] - 34); await sleep(200);
    const hidden = await t.ev('new DOMMatrix(getComputedStyle(document.querySelector(".dock")).transform).m42>20');
    await t.up(); await sleep(250);
    const b = (await S()).orders[0];
    return ((b.angle !== a.angle || b.power !== a.power) && hidden === small) || { a, b, hidden };
  });
  await sleep(300); await settled();
  await check('step: angle', async () => { const a = (await S()).orders[0].angle; await t.press('[data-do="angle+"]'); await t.press('[data-do="angle+"]'); await t.press('[data-do="angle-"]'); return (await S()).orders[0].angle === (a + 1) % 360; });
  await check('step: power', async () => { const a = (await S()).orders[0].power; await t.press('[data-do="power-"]'); return (await S()).orders[0].power === a - 1; });
  await check('step: time', async () => { const a = (await S()).orders[0].at; await t.press('[data-do="at+"]'); return (await S()).orders[0].at === a + 6; });
  await check('drag a shot to another second', async () => { await t.drag(await lane(gunLane, 3.1), await lane(gunLane, 9)); return near((await S()).orders[0].at, 540, 30) || (await S()).orders; });
  await check('a second shot keeps clear of the reload', async () => { await home(); await openLane(gunLane); await t.tap(...await lane(gunLane, 10)); const o = (await S()).orders; return (o.length === 2 && Math.abs(o[0].at - o[1].at) >= 200) || (o.length === 1 && (await S()).say !== '') || o; });
  await check('remove an order in its bar', async () => { const a = await S(); if (a.order === null) await t.tap(...await lane(gunLane, 9)); await settled(); const n = (await S()).orders.length; await t.press('.card [data-do="remove"]'); return (await S()).orders.length === n - 1; });
  await wipe();
  // --- everything at once
  await t.press('[data-tool="scatter"]'); await t.tap(...await joint(4, -1)); await home();
  const scatter = `p${key(4, -1)}`;
  await openLane(scatter); await t.tap(...await lane(scatter, 3)); await settled();
  await check('a second gun has its own aim', async () => { const a = (await S()).orders[0].angle; await t.press('[data-do="angle+"]'); const o = (await S()).orders; return (o.length === 1 && o[0].part === key(4, -1) && o[0].angle === (a + 1) % 360) || o; });
  await home();
  await check('Fire all: one shot for every loaded weapon, each with its own aim', async () => {
    const one = (await S()).orders[0]; await t.press('[data-do="fire-all"]'); const o = (await S()).orders.slice(1);
    return (o.length === 2 && o[0].at === o[1].at && new Set(o.map(x => x.part)).size === 2 && o.find(x => x.part === one.part).angle === one.angle) || { o, say: (await S()).say };
  });
  await check('Fire all is one step for undo', async () => { await t.press('[data-do="undo"]'); return (await S()).orders.length === 1; });
  await wipe();

  // --- where to: flags on the picture
  const px = (dx, dy = 10) => t.ev(`(()=>{const e=__game.ed,c=__game.pic.r.camera;return [c.toScreenX(e.rig.x+${dx}),c.toScreenY(e.rig.y+${dy})]})()`);
  /** Two places on ground the rig can get to, clear of the rig and of each other for a finger, the first as near as that allows; `turn`: from the other side. */
  const spots = (turn = false) => t.ev(`(()=>{const e=__game.ed,c=__game.pic.r.camera,p=e.stops.reach.points,out=[],rx=c.toScreenX(e.rig.x),ry=c.toScreenY(e.rig.y),free=(x,y)=>document.elementFromPoint(x,y)?.classList.contains('world'),all=[];
    for(let i=0;i<p.length;i+=2){const x=c.toScreenX(p[i]),y=c.toScreenY(p[i+1])-6,far=Math.hypot(x-rx,y-ry);if(far>80&&free(x,y)&&free(x,y-60)&&free(x+30,y))all.push([x,y,far+4*Math.abs(p[i+1]-e.rig.y)*c.k+((p[i]>e.rig.x)===${turn}?2000:0)])}
    for(const q of all.sort((a,b)=>a[2]-b[2]))if(out.length<2&&out.every(o=>Math.hypot(o[0]-q[0],o[1]-q[1])>85))out.push(q.slice(0,2));return out})()`);
  const flag = (i) => t.ev(`(()=>{const e=__game.ed,f=e.stops.flag(e.model.stops[${i}]);return [f.cx,f.cy]})()`);
  const found = () => t.until('!__game.ed.finding', 30000);
  await home();
  await check('Move shows the ground around, and what can be reached', async () => { await t.press('[data-do="move"]'); await settled(); const s = await S(); return (s.view === 'route' && await t.until('(__game.ed.stops.reach.points?.length??0)>20', 15000)) || s.view; });
  await settled();
  let [near1, far1] = await spots();
  if (!touch) await check('the mouse shows where the next flag would stand', async () => { await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: near1[0], y: near1[1] }); await sleep(150); return t.ev('__game.ed.stops.pointing'); });
  await check('a tap on the ground sets a stop, and the picture stays', async () => { const a = await S(); await t.tap(...near1); const b = await S(); return (b.stops.length === 1 && near(a.x, b.x, 0.5) && near(a.k, b.k, 0.001) && b.sel === null) || b; });
  await check('the way is worked out, and moves the rig', async () => {
    await found();
    if (await t.ev('!!__game.ed.stops.way.missed')) { console.log(`      (not reached: ${await t.ev('JSON.stringify([__app.room.match.map,__app.room.match.seed,__game.ed.rig.x,__game.ed.model.stops[0],__game.ed.stops.way.missed.why])')}; the other side)`); await t.press('[data-do="undo"]'); [near1, far1] = await spots(true); await t.tap(...near1); await found(); }
    const s = await S(); return s.moves > 0 || s;
  });
  await check('another tap, another stop', async () => { await t.tap(...far1); return (await S()).stops.length === 2; });
  await check('the Route line shows it, with a small flag for each stop', async () => { await found(); await openLane('route'); await sleep(200); return t.ev('document.querySelectorAll("[data-lane=route] [data-leg]").length>0&&document.querySelectorAll("[data-lane=route] [data-stop]").length===2'); });
  await check('drag a flag: the stop goes along', async () => { await t.press('[data-do="move"]').catch(() => null); if ((await S()).view !== 'route') await t.press('[data-do="move"]'); await settled(); const a = (await S()).stops[1], f = await flag(1); await t.drag(f, [f[0] - 40, f[1]]); const b = await S(); return (Math.abs(b.stops[1].x - a.x) > 20 && b.stops[1].id === a.id && b.stops.length === 2) || { a, b: b.stops }; });
  await check('Undo and Redo: the flag', async () => { const a = (await S()).stops[1].x; await t.press('[data-do="undo"]'); const b = (await S()).stops[1].x; await t.press('[data-do="redo"]'); return (a !== b && (await S()).stops[1].x === a) || { a, b }; });
  await check('tap a flag: its card, with the time or the reason', async () => { await found(); await t.tap(...await flag(0)); const s = await S(); return (s.card === 'stop' && /^(There at|Too far|No way|Not |It )/.test(await t.ev('document.querySelector("[data-verdict]").textContent'))) || s; });
  await check('longer and shorter wait', async () => { await t.press('[data-do="wait+"]'); await t.press('[data-do="wait+"]'); await t.press('[data-do="wait-"]'); const s = await S(); return s.stops[0].wait === 30 || s.stops; });
  await check('pull the wait longer on the Route line', async () => {
    await found(); await home(); await openLane('route'); await sleep(200);
    const at = await t.ev('(()=>{const e=__game.ed,s=e.model.stops[0];return (e.stops.way.arrival(s.id)+s.wait)/60})()'); await t.drag(await lane('route', at), await lane('route', at + 2)); const s = await S(); return (near(s.stops[0].wait, 150, 31)) || { at, s: s.stops };
  });
  await check('Esc while a wait is pulled puts it back', async () => {
    await found(); const at = await t.ev('(()=>{const e=__game.ed,s=e.model.stops[0];return (e.stops.way.arrival(s.id)+e.stops.way.waits(s.id))/60})()'), was = (await S()).stops[0].wait; await t.down(...await lane('route', at)); await t.move(...await lane('route', at + 2.5)); const mid = (await S()).stops[0].wait;
    await t.key('Escape'); const now = (await S()).stops[0].wait; await t.up(); return (mid > was + 60 && now === was && (await S()).stops.length === 2) || { was, mid, now };
  });
  await check('Remove in the hand, then Move: taps send the rig, and take no flag away', async () => {
    await home(); await t.press('[data-tool="cut"]'); await t.press('[data-do="move"]'); await settled(); const n = (await S()).stops.length, f = await flag(0); await t.tap(...f); const s = await S(); return (n === 2 && s.stops.length === 2 && s.sel?.t === 'stop' && s.tool !== 'cut') || { n, s };
  });
  await home(); await openLane('route');
  await check('a tap on the Route line goes to that moment', async () => { await t.tap(...await lane('route', 1)); const s = await S(); await t.ev('__game.ed.head.toStart();__game.changed()'); return near(s.head, 60, 4) || s.head; });
  await t.ev('(()=>{const e=__game.ed;e.showRoute();__game.changed()})()'); await settled();
  await check('remove a stop in its card', async () => { await t.tap(...await flag(1)); await t.press('.card [data-do="remove"]'); return (await S()).stops.length === 1; });
  if (!touch) await check('right click takes a flag away', async () => { await t.tap(...await flag(0), 'right'); const n = (await S()).stops.length; await t.press('[data-do="undo"]'); return n === 0 && (await S()).stops.length === 1; });
  await check('a tap with something chosen only lets go of it', async () => { await t.ev('(()=>{const e=__game.ed;e.sel={t:"core"};e.card=true;__game.changed()})()'); await sleep(300); await t.tap(...(await spots())[1]); const s = await S(); return (s.stops.length === 1 && s.sel === null) || s; });
  await check('a place without ground is refused in words', async () => { await t.ev('__game.ed.stops.add(__game.pic.r.camera.toScreenX(-3000),__game.pic.r.camera.toScreenY(0))'); await sleep(100); const s = await S(); return (s.stops.length === 1 && /no ground/.test(s.say)) || s.say; });
  await check('Clear route, and Undo brings it back', async () => { await t.press('[data-do="clear-route"]'); const a = await S(); await t.press('[data-do="undo"]'); const b = await S(); return (a.stops.length === 0 && a.moves === 0 && b.stops.length === 1) || { a: a.stops, b: b.stops }; });
  await check('Ready waits for the way', async () => {
    await t.ev('(()=>{const g=__game;window.__plan=null;window.__was=g.ctrl.setReady;g.ctrl.setReady=(on,p)=>{window.__plan=p;return Promise.resolve()};const e=g.ed;e.stops.setWait(e.model.stops[0].id,e.model.stops[0].wait+30);e.refresh();g.ready()})()');
    const ok = await t.until('!!window.__plan', 12000); const r = await t.ev('({finding:__game.ed.finding,moves:__game.ed.model.moves.length,sent:(window.__plan?.orders??[]).filter(o=>o.t!=="fire").length,stops:window.__plan?.stops?.length})'); await t.ev('delete __game.ctrl.setReady;if(__game.ctrl.setReady!==window.__was)__game.ctrl.setReady=window.__was'); return (ok && !r.finding && r.sent > 0 && r.stops === 1) || r;
  });
  await wipe();
  await openLane('brace');
  await check('pull on the Brace line: a bar as long as the pull', async () => { await t.drag(await lane('brace', 1), await lane('brace', 4)); const o = (await S()).orders[0]; return (o?.t === 'brace' && o.at === 60 && o.len === 180) || o; });
  await check('pull the end of the bar', async () => { await t.drag(await lane('brace', 3.94), await lane('brace', 5.94)); const o = (await S()).orders[0]; return near(o.len, 300, 1) || o; });
  await check('push the whole bar', async () => { await t.drag(await lane('brace', 2), await lane('brace', 6)); const o = (await S()).orders[0]; return (near(o.at, 300, 1) && o.len === 300) || o; });
  await check('step: length', async () => { const a = (await S()).orders[0].len; await t.press('[data-do="len-"]'); return (await S()).orders[0].len === a - 6; });
  // What the rehearsal says stands in the order's bar, and no label of the picture lies under a panel.
  const words = async (name) => check(`${name}: the bar says what comes of it, and every label is free`, async () => {
    if (!await t.until('(()=>{const e=document.querySelector("[data-verdict]");return !!e&&e.textContent.trim().length>3&&!/Working/.test(e.textContent)})()', 9000)) return 'no words';
    await settled(); await sleep(250);
    return t.ev('(()=>{const L=__game.ed.labels.placed,P=[...document.querySelectorAll(".side,.dock,.hud-top>*:not(.gap),.mini,.card,.float-row>*")].filter(e=>getComputedStyle(e).visibility!=="hidden").map(e=>[e.className,e.getBoundingClientRect()]).filter(p=>p[1].width);const bad=[];for(const l of L){const b=l.box;if(b.left<0||b.top<0||b.right>innerWidth||b.bottom>innerHeight)bad.push(l.text+" outside");for(const [c,r] of P)if(b.left<r.right-1&&b.right>r.left+1&&b.top<r.bottom-1&&b.bottom>r.top+1)bad.push(l.text+" under "+c)}return bad.length?bad:L.length>0||"no labels"})()');
  });
  await t.ev(`(()=>{const e=__game.ed;const id=e.addOrder("fire","${gunLane}",60);e.selectOrder(id);e.refresh();__game.changed()})()`); await words('shot');
  await t.press('[data-do="remove"]'); await openLane('brace');
  if (!touch) await check('Shift: fine steps', async () => {
    await home(); const o0 = (await S()).orders[0];
    await t.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: 8 });
    const p = await lane('brace', o0.at / 60 + 0.6), q = await lane('brace', o0.at / 60 + 1.32); const m = (type, x, y, e = {}) => t.send('Input.dispatchMouseEvent', { type, x, y, modifiers: 8, ...e });
    await m('mouseMoved', ...p); await m('mousePressed', ...p, { button: 'left', clickCount: 1 }); await m('mouseMoved', ...q, { button: 'left', buttons: 1 }); await sleep(60); await m('mouseReleased', ...q, { button: 'left', clickCount: 1 });
    await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 }); await sleep(200);
    const o = (await S()).orders[0]; return (o.at !== o0.at && o.at % 6 === 0 && o.at % 30 !== 0) || { o0, o };
  });
  await wipe();
  await openLane('core');
  await check('a tap on the Core line overcharges it', async () => { await t.tap(...await lane('core', 10)); return (await S()).orders[0]?.t === 'overcharge' || await S(); });
  await wipe();

  // --- the view
  if (await t.ev('!__game.mini.open')) await check('the overview unfolds', async () => { await t.press('[data-do="mini"]'); return t.ev('__game.mini.open && !document.querySelector(".mini").hidden'); });
  await check('a tap on the overview goes there, and My rig comes back', async () => {
    const a = await S(); const r = await t.ev('(()=>{const r=document.querySelector(".mini canvas").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()');
    await t.tap(r[0] + r[2] * (a.x > 2000 ? 0.15 : 0.85), r[1] + r[3] * 0.5); const b = await S(); await settled(); await t.press('[data-do="view"]'); await settled(); const c = await S();
    return (Math.abs(b.x - a.x) > 300 && Math.abs(c.x - a.x) < 5 && c.view === 'rig') || { a: a.x, b: b.x, c: c.x };
  });
  await check('dragging along the overview moves the view', async () => { const r = await t.ev('(()=>{const r=document.querySelector(".mini canvas").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()'); await t.down(r[0] + r[2] * 0.3, r[1] + r[3] / 2); await t.move(r[0] + r[2] * 0.4, r[1] + r[3] / 2); const a = await S(); await t.move(r[0] + r[2] * 0.7, r[1] + r[3] / 2); const b = await S(); await t.up(); return b.x > a.x + 200; });
  await check('the overview folds away', async () => { await t.press('[data-do="mini"]'); return t.ev('!__game.mini.open && document.querySelector(".mini").hidden'); });
  await t.press('[data-do="mini"]'); await home();
  const sky = async () => { const p = await joint(8, -4); return p; };
  await check('a tap on the barrel selects the gun', async () => {
    await home(); const p = await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera,p=e.rig.parts.find(p=>p.kind==="cannon"),a=p.facing*Math.PI/180;return [c.toScreenX(e.rig.x+((p.at&255)-128)*10+Math.cos(a)*21),c.toScreenY(e.rig.y+((p.at>>8)-128)*10-Math.sin(a)*21)]})()');
    await t.tap(...p); const s = await S(); return s.sel?.t === 'part' || s;
  });
  await check('the bar of a gun stays off the overview, also when the gun is out of view', async () => {
    await t.ev('(()=>{__game.pan(-innerWidth*3,0);__game.changed()})()'); await settled(); await sleep(300);
    const r = await t.ev('(()=>{const a=document.querySelector(".card")?.getBoundingClientRect(),b=document.querySelector(".mini").getBoundingClientRect(),d=document.querySelector(".dock").getBoundingClientRect();return a?{over:b.width>0&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top,gap:d.top-a.bottom}:null})()');
    await home(); return (r && !r.over && r.gap >= 0 && r.gap < 20) || r;
  });
  await check('drag beside the rig moves the view', async () => { const a = await S(), p = await sky(); await t.drag(p, [p[0] - 60, p[1] + 20]); const b = await S(); return !near(a.x, b.x, 1) || { a: a.x, b: b.x }; });
  if (touch) await check('two fingers zoom', async () => { const a = await S(); await t.pinch(await sky(), 40, 90); return (await S()).k > a.k * 1.2; });
  else await check('wheel zooms', async () => { const a = await S(); await t.wheel(...await sky(), -240); return (await S()).k > a.k * 1.1; });
  await home();

  // --- keys
  if (!touch) {
    await check('keys 1 to 6', async () => { for (const [k, m] of [['2', 'steel'], ['3', 'stone'], ['4', 'cable'], ['5', 'plate'], ['6', 'reactive'], ['1', 'timber']]) { await t.key(k); if ((await S()).tool !== m) return k; } return true; });
    await home();
    await t.drag(await joint(4, -1), await joint(7, -3));
    await check('Ctrl Z and Ctrl Y', async () => { const a = await S(); await t.key('z', { ctrl: true }); const b = await S(); await t.key('y', { ctrl: true }); const c = await S(); return b.beams === a.beams - 1 && c.beams === a.beams; });
    await check('Delete removes what is selected', async () => { await home(); await t.tap(...await mid([4, -1], [7, -3])); const a = await S(); await t.key('Delete'); return (await S()).beams === a.beams - 1; });
    await t.drag(await joint(4, -1), await joint(7, -3)); await home();
    await check('right click removes a beam', async () => { const a = await S(); await t.tap(...await mid([4, -1], [7, -3]), 'right'); return (await S()).beams === a.beams - 1; });
    await check('arrow keys move the view', async () => { const a = await S(); await t.key('ArrowRight'); await t.key('ArrowUp'); const b = await S(); return b.x > a.x && b.y < a.y; });
    await check('M switches the view', async () => { await home(); await t.key('m'); const b = await S(); await t.key('m'); return b.view === 'map' && (await S()).view === 'rig'; });
    await check('? shows the list of keys, Esc closes it', async () => { await t.key('?'); const a = await t.ev('!!document.querySelector("[data-sheet=help]")'); await t.key('Escape'); return a && await t.ev('!document.querySelector("[data-sheet=help]")'); });
    await check('Space plays the plan and pauses', async () => { await t.key(' '); await sleep(300); const a = await S(); await t.key(' '); const b = await S(); await t.ev('__game.ed.head.toStart()'); return (a.playing && !b.playing) || { a, b }; });
    await wipe();
  }

  // --- rehearsal
  await t.press('[data-do="move"]'); await t.until('(__game.ed.stops.reach.points?.length??0)>20', 15000); await sleep(200); await settled(); await t.tap(...(await spots())[0]); await found(); await home();
  await openLane(gunLane); await t.tap(...await lane(gunLane, 5)); await home(); await openLane(gunLane); await t.tap(...await lane(gunLane, 17));
  await home();
  await check('Play shows the plan, and its marker runs', async () => { await t.press('[data-do="play"]'); await t.until('__game.ed.head.at>40', 15000); return (await S()).playing && await t.ev('!document.querySelector(".tl-now").hidden'); });
  await check('Pause, and back to the start: the plan is as it was', async () => { const a = await S(); await t.press('[data-do="play"]'); const p = await S(); await t.ev('__game.ed.head.toStart();__game.changed()'); await sleep(300); const b = await S(); return (!p.playing && p.head > 0 && b.head === 0 && b.orders.length === a.orders.length && b.orders.length === 2 && b.stops.length === 1) || { p, b }; });

  // --- menu and help
  await check('menu opens and closes', async () => { await t.press('[data-do="menu"]'); const a = await t.ev('!!document.querySelector("[data-sheet=people]")'); await t.press('[data-do="close"]'); return a && await t.ev('!document.querySelector("[data-sheet]")'); });
  await check('sound: volume and mute', async () => {
    await t.press('[data-do="menu"]'); const kept = () => t.ev('({level:__app.settings.now.sound.all,muted:JSON.parse(localStorage.getItem("rrr.sound")||"{}").muted===true})');
    const r = await t.ev('(()=>{const r=document.querySelector("[data-do=volume]").getBoundingClientRect();return [r.x,r.y+r.height/2,r.width,r.height]})()');
    await t.drag([r[0] + r[2] * 0.7, r[1]], [r[0] + r[2] * 0.3, r[1]]); const a = await kept(); await t.press('[data-do="mute"]'); const b = await kept(); const off = await t.ev('document.querySelector("[data-do=mute]").getAttribute("aria-pressed")'); await t.press('[data-do="mute"]'); const c = await kept(); await t.press('[data-do="close"]');
    return (a.level > 0.2 && a.level < 0.4 && !a.muted && b.muted && off === 'false' && !c.muted && r[3] >= 44) || { a, b, off, c, r };
  });
  await check('the help panel', async () => { await t.press('[data-do="menu"]'); await t.press('[data-do="help"]'); const a = await t.ev('!!document.querySelector("[data-sheet=help]")'); await t.press('[data-do="close"]'); return a; });
  await check('Leave asks first', async () => { await t.press('[data-do="menu"]'); await t.press('[data-do="leave"]'); const a = await t.ev('!!document.querySelector(".confirm-veil")'); const q = await t.ev('(()=>{const b=[...document.querySelectorAll(".confirm-btns button")].find(b=>b.textContent!=="Leave").getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()'); await t.tap(...q); await t.press('[data-do="close"]'); return a && await t.ev('__app.screen') === 'game'; });
  await check('a tap on a player shows that rig', async () => { if (!await t.ev('!!document.querySelector("[data-person=\\"1\\"]")')) return true; await t.press('[data-person="1"]'); await settled(); const b = await S(); return b.view === 'free' || /dark/.test(b.say) || b; });
  await home();

  // --- battle, summary, next round
  await check('the draft is with the host', async () => t.until('__app.state.online.client.draftState==="kept" && __app.state.online.client.draft.stops?.length===1&&__app.state.online.client.draft.orders.some(o=>o.t==="drive"||o.t==="hop"||o.t==="burn")', 5000));
  await check('from the draft of the host the flags and their way come back', async () => { await t.ev('__game.planKey="";__game.update()'); await sleep(300); const a = await S(); await found(); const b = await S(); return (a.stops.length === 1 && a.moves > 0 && b.moves === a.moves && b.orders.length === 2) || { a: [a.stops, a.moves], b: [b.moves, b.orders.length] }; });
  await check('Ready starts the battle', async () => { await t.press('[data-do="ready"]'); return t.until('__app.room.phase==="battle" && !!__game.battle', 25000); });
  await t.until('__game.battle.tick>60', 15000);
  await check('battle: a tap on a player follows it', async () => { const seen = await t.ev('(()=>{const c=__game.battle,w=c.world;const h=__game.pic.r.rigs.hidden;for(let i=0;i<w.nr;i++)if(w.rigSeat[i]!==0&&w.rigAlive[i]&&!h[i])return w.rigSeat[i];return -1})()'); const who = seen < 0 ? 1 : seen; await t.press(`[data-person="${who}"]`); const b = await S(); return b.follow === who || /dark|sight/.test(b.say) || b; });
  await check('battle: dragging leaves the view alone', async () => { await t.drag([width / 2, height / 2], [width / 2 - 70, height / 2]); return (await S()).follow === 'free'; });
  await check('battle: the button The action', async () => { await t.press('[data-do="action"]'); return (await S()).follow === 'action'; });
  await check('battle: the button My rig', async () => { await t.press('[data-do="me"]'); return (await S()).follow === 'me'; });
  await check('battle: the menu', async () => { await t.press('[data-do="menu"]'); const a = await t.ev('!!document.querySelector("[data-sheet=people]")'); await t.press('[data-do="close"]'); return a; });
  await check('Skip goes to the end', async () => { await t.press('[data-do="skip"]'); return t.until('!!__game.summary', 25000); });
  await check('the summary names every player', async () => t.until('document.querySelectorAll(".sum tbody tr").length===6', 3000));
  await check('the summary has a line for every own shot', async () => { const r = await t.ev('[Number(document.querySelector(".shots")?.dataset.shots ?? 0),document.querySelectorAll(".shots li span").length,__game.summary.shots.every(s=>s.text.length>4)]'); return (r[0] > 0 && r[0] === r[1] && r[2]) || r; });
  await check('the summary closes', async () => { await t.press('[data-do="close-summary"]'); await sleep(400); await settled(); const s = await S(); return !s.summary && s.round === 2 && s.view === 'rig'; });
  await check('last round\'s shots can be shown', async () => { await t.press('[data-do="shots"]'); const on = await t.ev('__game.ed.allShots'); await t.press('[data-do="shots"]'); return on && !await t.ev('__game.ed.allShots'); });
  await check('copy last round\'s orders', async () => { await t.press('[data-do="copy"]'); const s = await S(); return s.orders.length === 2 || s.say; });

  // Mending needs a rig that has been hit: at most four more rounds of standing around.
  let s = await S();
  for (let i = 0; i < 4 && !(s.wear > 0 && (s.core < 0.97 || i >= 2)) && s.phase === 'planning' && await t.ev('!!__game.ed'); i++) {
    await t.press('[data-do="ready"]');
    await t.until('__app.room.phase==="battle"&&!!__game.battle', 25000);
    await t.press('[data-do="skip"]');
    if (!await t.until('!!__game.summary || __app.room.phase==="finished"', 25000) || await t.ev('__app.room.phase==="finished"')) break;
  // (The page knows the summary a frame before it is drawn.)
  await t.until('!!document.querySelector("[data-do=close-summary]")', 3000);
    await t.press('[data-do="close-summary"]'); await sleep(300); await settled(); s = await S();
  }
  if (await t.ev('!!__game.ed') && s.phase === 'planning') {
    if (s.wear > 0) {
      await check('mend one beam or part', async () => {
        const w = await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera,r=e.rig,X=k=>c.toScreenX(r.x+((k&255)-128)*10),Y=k=>c.toScreenY(r.y+((k>>8)-128)*10);const b=r.beams.find(b=>b.wear>0),p=r.parts.find(p=>p.wear>0);return p?[X(p.at),Y(p.at)]:[X(b.a)*.5+X(b.b)*.5,Y(b.a)*.5+Y(b.b)*.5]})()');
        const under = await t.ev(`(()=>{const e=document.elementFromPoint(${w[0]},${w[1]});return e?.closest('button')?.dataset.do??e?.className})()`); if (under !== 'world') return { at: w, under };
        const a = await S(); await t.tap(...w); /* (A gun brings its aim into the picture, and its bar goes along.) */ await settled(); await t.press('.card [data-do="mend"]'); const b = await S(); return (b.wear === a.wear - 1 && b.money < a.money) || b;
      });
      await home();
      if ((await S()).wear > 0) await check('Mend all', async () => { const a = await S(); await t.press('[data-do="mend-all"]'); const b = await S(); return (b.wear < a.wear && b.money < a.money) || b.say; });
      else console.log('      (Mend all: nothing else was worn this time)');
    } else console.log('      (mending: nothing was worn in five battles)');
    await home();
    await check('Rebuild puts back what the last battle cost, in one step', async () => {
      await t.ev('(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room])){const a=r.match.rigs[__app.mySeat];a.beams=a.beams.filter((b,i)=>i%2===0);a.parts=[];a.credits=3000}__game.planKey="";__game.update()})()'); await home();
      const a = await S(), label = await t.ev('document.querySelector("[data-do=mend-all]")?.textContent ?? ""'); await t.press('[data-do="mend-all"]'); const b = await S(); await t.press('[data-do="undo"]'); const c = await S();
      return (/ebuild/.test(label) && b.beams > a.beams && b.parts.length > 0 && b.money < a.money && c.beams === a.beams && c.parts.length === 0) || { label, a: a.beams, b: b.beams, parts: b.parts.length, c: c.beams, say: b.say };
    });
    s = await S();
    if (s.core < 0.995) await check('mend the Core', async () => { const a = await S(); await t.tap(...await joint(0, 0)); await t.press('[data-do="mend-core"]'); return (await S()).core > a.core; });
    else console.log('      (mending the Core: it was not hit)');
  } else console.log('      (mending: the rig was lost before it could be tried)');

  // --- hidden and resumed (a solo match with a time limit pauses)
  if (await t.ev('__app.room.phase==="planning"') && await t.ev('!!__game.ed')) {
    await check('every control in the planning screen is at least 44 px on a touch screen', async () => {
      if (!touch) return true;
      const bad = await t.ev(`[...document.querySelectorAll('.game-live button')].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&(r.width<43.5||r.height<43.5)}).map(b=>(b.dataset.do||b.dataset.tool||b.className)+' '+Math.round(b.getBoundingClientRect().width)+'x'+Math.round(b.getBoundingClientRect().height))`);
      return bad.length === 0 || bad;
    });
    await check('no text smaller than 12 px', async () => { const bad = await t.ev(`[...new Set([...document.querySelectorAll('.game-live *')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&e.getClientRects().length&&parseFloat(getComputedStyle(e).fontSize)<12).map(e=>e.className+' '+getComputedStyle(e).fontSize))]`); return bad.length === 0 || bad; });
  }

  // --- what a plan promises: aiming together, repeating, the far window, the warnings, and the end of a match
  if (await t.ev('__app.room.phase==="planning"') && await t.ev('!!__game.ed')) {
    const both = (body) => t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room])){const m=r.match,a=m.rigs[__app.mySeat];${body}}__game.planKey='';__game.update()})()`);
    const free = 'e.model.setStops([]);e.model.items.slice().forEach(i=>e.removeOrder(i.id));e.clear();';
    const ed = async (code) => { const r = await t.ev(`(()=>{const e=__game.ed;${code};__game.changed()})()`); await sleep(300); await settled(); return r; };
    await both('a.credits=3000;const b=m.rigs.find(r=>r.seat!==a.seat&&r.alive);const s=Math.sign(6000-a.x);b.x=a.x+s*600;b.y=a.y;for(const q of Object.keys(m.known[a.seat]??[]))m.known[a.seat][q]=null;m.known[a.seat][b.seat]={x:b.x,y:b.y,round:m.round};m.ruin.next.left=0;m.ruin.next.right=12000;'); await sleep(500); await home();
    await ed(`${free}e.model.build.length;const J=[...new Set(e.rig.beams.flatMap(b=>[b.a,b.b]))].filter(k=>!e.rig.parts.some(p=>p.at===k));let n=e.rig.parts.filter(p=>p.kind==='cannon').length;for(const k of J)if(n<3&&e.build({t:'part',at:k,kind:'cannon',facing:a0(e)}))n++;function a0(e){return e.targets()[0].x>e.rig.x?45:135}`);
    await ed(`${free}const g=e.rig.parts.find(p=>p.kind==='cannon');const i=e.addOrder('fire','p'+g.at,60);e.selectOrder(i);e.refresh()`); await sleep(1500);
    await check('one aim for all guns of a kind', async () => { await t.press('[data-do="together"]'); await sleep(300); const a = (await S()).orders.length; const h = await t.ev('[__game.ed.handle.x,__game.ed.handle.y]'); await t.drag(h, [h[0], h[1] + 14]); await settled(); const o = (await S()).orders; return (a === 3 && o.length === 3 && o.every(q => q.angle === o[0].angle && Math.abs(q.power - o[0].power) < 25) && o[0].angle % 90 !== 45) || { a, o }; });
    await check('undo takes back the aim of all of them', async () => { const a = (await S()).orders; await t.press('[data-do="undo"]'); const b = (await S()).orders; return (b.length === a.length && b.every((q, i) => q.angle !== a[i].angle)) || { a, b }; });
    await check('Repeat fills the time', async () => { await ed('const i=e.model.items[0];e.selectOrder(i.id)'); await t.press('[data-do="repeat"]'); const o = (await S()).orders; return (o.length >= 9 && Math.max(...o.map(q => q.at)) > 850) || o.map(q => q.at); });
    await check('the handle lies on nobody and under no panel', async () => { await settled(); const r = await t.ev(`(()=>{const e=__game.ed,h=e.handle,c=__game.pic.r.camera;const w=[...document.querySelectorAll('.side,.dock,.card,.mini,.hud-top > .panel')].filter(q=>getComputedStyle(q).opacity!=='0').map(q=>q.getBoundingClientRect()).filter(q=>q.width).some(q=>h.x>q.left-8&&h.x<q.right+8&&h.y>q.top-8&&h.y<q.bottom+8);const i=e.insetAt;return {panel:w,near:Math.min(...e.targets().map(q=>Math.hypot(c.toScreenX(q.x)-h.x,c.toScreenY(q.y)-h.y))),inset:i&&h.x>i.left&&h.x<i.right&&h.y>i.top&&h.y<i.bottom,window:!!i}})()`); return (!r.panel && r.near > 30 && !r.inset && (!small || r.window)) || r; });
    if (folder) await t.picture(`${folder}/aim-${touch ? 'touch' : 'mouse'}.png`);
    await check('the aim says when flak in sight covers the shot', async () => {
      await both('const b=m.rigs.find(r=>r.seat!==a.seat&&r.alive);if(!b.parts.some(p=>p.kind==="flak"))b.parts.push({at:b.beams[0].a,kind:"flak",facing:90,wear:0});'); await sleep(500);
      await ed(`${free}const g=e.rig.parts.find(p=>p.kind==='cannon');const id=e.addOrder('fire','p'+g.at,60);e.selectOrder(id);e.refresh()`); await sleep(1200);
      const aim = await t.ev(`(()=>{const e=__game.ed,i=e.item,o=i.o,m=__app.room.match,B=m.rigs.find(q=>q.seat!==__app.mySeat&&q.alive).seat;let ok=null;for(let a=5;a<=175&&!ok;a+=5)for(let p=20;p<=100;p+=5){i.o={...o,angle:a,power:p};e.pathKey='';e.computePath(e.aimTarget());if(e.miss?.hit&&e.miss.seat===B&&e.pathAngle===a){ok=[a,p];break}}i.o=o;e.pathKey='';if(ok)e.changeOrder({angle:ok[0],power:ok[1]});__game.changed();return ok})()`);
      if (!aim) { console.log('      (no aim strikes from here: flak not tried)'); return true; }
      await sleep(1500); const v = await t.ev('document.querySelector("[data-verdict]").textContent'); return /flak/.test(v) || { aim, v, carrier: await t.ev('__app.room.seats[__app.room.match.rigs.find(q=>q.seat!==__app.mySeat&&q.alive).seat].name') };
    });
    await check('a shot late in the battle promises less', async () => { const g = await t.ev('__game.ed.model.items[0].o.part'); await ed(`${free}e.showRoute();const i=e.addOrder('fire','p${g}',1080);e.selectOrder(i);e.refresh()`); await sleep(3500); const v = await t.ev('document.querySelector("[data-verdict]").textContent'); return (/would|give or take|too far|way/.test(v) && !/^Hits/.test(v)) || v; });
    if (!small) await check('the bar of an order covers no button and no panel', async () => { for (const k of ['fire', 'brace']) { await ed(`${free}const g=e.rig.parts.find(p=>p.kind==='cannon');const i=e.addOrder('${k}','${k}'==='fire'?'p'+g.at:'brace',60);e.selectOrder(i);e.refresh()`); await sleep(900); const r = await t.ev(`(()=>{const a=document.querySelector('.card').getBoundingClientRect();return [...document.querySelectorAll('.float-row > *,.side,.dock,.mini')].filter(q=>{const b=q.getBoundingClientRect();return b.width&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top}).map(q=>q.className+' '+(q.dataset.do??''))})()`); if (r.length) return { k, r }; } return true; });
    if (!small) await check('all parts and the text about them stay in view beside many weapons', async () => { await ed(`${free}e.pickTool('repair')`); const r = await t.ev(`(()=>{const s=document.querySelector('.side-left'),b=s.getBoundingClientRect(),d=document.querySelector('.dock').getBoundingClientRect(),q=s.querySelector('.tip').getBoundingClientRect();return {hidden:s.scrollHeight-s.clientHeight,over:b.bottom>d.top,tip:q.bottom<=b.bottom+1}})()`); await t.press('[data-tool="timber"]'); return (r.hidden < 9 && !r.over && r.tip) || r; });
    await check('a refused order leaves the selected one', async () => { await ed(`${free}const i=e.addOrder('overcharge','core',600);e.selectOrder(i)`); const r = await t.ev('(()=>{const e=__game.ed,o=e.order;return [o,e.addOrder("overcharge","core",900),e.order]})()'); return (r[0] !== null && r[1] === null && r[2] === r[0]) || r; });
    // The storm comes.
    await both('m.ruin.kind="storm";m.ruin.next.left=a.x+500;m.ruin.next.right=12000;'); await sleep(500); await ed(free);
    await check('the warning says what would help', async () => (await t.until('!!document.querySelector("[data-ways]")', 30000)) || await t.ev('document.querySelector("[data-panel=danger]")?.innerText ?? "no warning"'));
    await check('a way that does not get out says so in the warning', async () => {
      await ed(`e.model.setStops([e.model.stop({x:e.rig.x+150,y:e.rig.y+30,wait:0})]);e.refresh()`); await found();
      const ok = await t.until('/This plan/.test(document.querySelector("[data-panel=danger]")?.innerText??"")', 15000), w = await t.ev('document.querySelector("[data-panel=danger]")?.innerText ?? ""');
      return (ok && /This plan leaves you in the storm/.test(w)) || w;
    });
    if (folder) await t.picture(`${folder}/storm-${touch ? 'touch' : 'mouse'}.png`);
    // It takes the rig, and the rest of the match is watched.
    await both('a.core=0.001;a.beams=a.beams.slice(0,1);a.parts=[];m.ruin.left=a.x+400;m.ruin.next.left=a.x+500;'); await sleep(500);
    await t.press('[data-do="ready"]'); await t.until('__app.room.phase==="battle"&&!!__game.battle', 25000); if (await t.at('[data-do="skip"]')) await t.press('[data-do="skip"]');
    await t.until('!!document.querySelector(".summary")', 25000);
    if (await t.ev('!!document.querySelector("[data-fell]")')) {
      await check('knocked out: the summary says first what did it', async () => t.ev('document.querySelector(".summary .sheet-body").firstElementChild.dataset.fell.length>0'));
      if (folder) await t.picture(`${folder}/out-${touch ? 'touch' : 'mouse'}.png`);
      await t.ev('window.__was=[__game.battle,__game.battleBefore,__game.summary.after]');
      await t.press('[data-do="close-summary"]');
      await check('a closed summary stays closed, also when the next battle is just beginning', () => t.ev('(()=>{const g=__game,k=[g.battle,g.battleBefore];[g.battle,g.battleBefore]=[__was[0],__was[1]];const r=g.sumUp(__app.room,__was[2]),open=!!g.summary;[g.battle,g.battleBefore]=k;return (!r&&!open)||[r,open]})()'));
      if (await t.until('!!document.querySelector("[data-do=rush]")', 8000)) {
        // (The bots may finish the match at any moment: then there is nothing more to watch.)
        const ended = async (e) => { if (await t.ev('__app.room.phase==="finished"')) { console.log('      (the match ended just then)'); return true; } if (e instanceof Error) throw e; return e; };
        await check('out: watching twice as fast', async () => { await t.press('[data-do="double"]'); const a = await t.ev('__app.state.online.runner.rate'); await t.press('[data-do="double"]'); return (a === 2 && await t.ev('__app.state.online.runner.rate') === 1) || ended(a); });
        await check('out: to the result', async () => { const no = await t.press('[data-do="rush"]').then(() => null, (e) => e); if (no) return ended(no); return t.until('__app.room.phase==="finished"&&!!document.querySelector(".over-title")', 180000); });
      } else console.log('      (the match was over with it)');
    } else console.log('      (being knocked out: the rig lived)');
  }
  await check('the page itself never scrolled or zoomed', async () => t.ev('scrollX===0&&scrollY===0&&(visualViewport?.scale??1)===1'));
} catch (e) { failed++; console.log(`FAIL  the script stopped: ${e.stack}`); if (folder) await t.picture(`${folder}/fail-${touch ? 'touch' : 'mouse'}-stop.png`); }
await check('no page errors', async () => t.errors.length === 0 || t.errors.slice(0, 3));
await t.close();
console.log(`${touch ? 'touch' : 'mouse'} ${width}x${height}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
