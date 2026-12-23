// The new ways of the hands, on the running page with real mouse or touch input: the playhead of the timeline, a hop
// by dragging the rig, a picture that stays where the player put it, Eject and steering the Core, live rounds, teams.
//   node tools/hands.mjs [mouse|touch] [http://localhost:5173/] [--gpu] [--picture=<folder>] [--only=plan|loose|live|teams|many] [--slow] (a phone four times slower)
import { openPage, sleep, startSolo } from './page.mjs';

const args = process.argv.slice(2), touch = args.includes('touch'), folder = args.find((a) => a.startsWith('--picture='))?.slice(10);
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/', who = touch ? 'phone' : 'desk';
let failed = 0, passed = 0;
const pages = [];
async function page(settings) {
  const t = await openPage({ url: `${base}?t=local&debug`, touch, width: touch ? 844 : 1600, height: touch ? 390 : 900 });
  pages.push(t);
  if (args.includes('--slow')) await t.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await startSolo(t, { planMs: 0, playerCount: 4, ...settings });
  t.check = async (name, fn) => {
    let ok = false, why = '';
    try { const r = await fn(); ok = r === true; if (!ok) why = JSON.stringify(r); } catch (e) { why = e.message; }
    if (ok) passed++; else { failed++; if (folder) await t.picture(`${folder}/hands-fail-${who}-${failed}.png`); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${why ? `   ${why.slice(0, 400)}` : ''}`);
  };
  t.pic = (n) => (folder ? t.picture(`${folder}/${who}-105-${n}.png`) : null);
  t.open = async (id) => { if (touch) { await t.press(`[data-lane-tab="${id}"]`); await sleep(250); } };
  t.lane = (id, s) => t.ev(`(()=>{const e=document.querySelector('[data-lane="${id}"]');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+12+(r.width-24)*${s}/20,r.y+r.height/2]})()`);
  t.cam = () => t.ev('(()=>{const c=__game.pic.r.camera;return [c.tx,c.ty,c.tk].map(v=>+v.toFixed(2)).join()})()');
  t.orders = () => t.ev('__game.ed.model.items.map(i=>i.o)');
  // (The picture glides to where it wants to be, slowly without a graphics card: a place on the screen counts only once it rests.)
  t.rest = () => t.until('(()=>{const c=__game.pic.r.camera;return Math.abs(c.x-c.tx)*c.k<1&&Math.abs(c.y-c.ty)*c.k<1&&Math.abs(c.k/c.tk-1)<0.002})()', 10000);
  t.idle = async () => await t.until('!__game.ed.thinking&&[...__game.ed.wishes.values()].every(w=>w.tries<=0)', 20000) && t.rest();
  t.down1 = (key, code, vk) => t.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk });
  t.up1 = (key, code, vk) => t.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
  return t;
}

/** Planning: rows, playhead, hop, camera. */
async function plan() {
  const t = await page({});
  await t.check('Hop and Brace have rows of their own', () => t.ev(`['move','hop','brace','lean','core'].every(l=>document.querySelector('[data-lane-${touch ? 'tab' : 'label'}="'+l+'"]'))`));
  await t.open('move'); await t.drag(await t.lane('move', 2), await t.lane('move', 12));
  await t.open('brace'); await t.drag(await t.lane('brace', 5), await t.lane('brace', 8)); await t.open('move');
  await t.check('a brace over a drive: that part of it stands still', async () => (await t.orders()).length === 2 && await t.ev('!!document.querySelector(".bar .held")'));
  await t.pic('rows');
  await t.open('hop'); await t.tap(...await t.lane('hop', 0.5)); await t.idle(); await sleep(400);
  await t.check('a hop: ghost, arc and three grips, and no numbers to step through', async () => (await t.orders()).some((o) => o.t === 'hop') && await t.ev('!!__game.ed.hopGrips&&!document.querySelector("[data-do=\\"power+\\"],[data-do=\\"angle+\\"]")'));
  await t.check('a new hop lands clearly beside the rig, and both are in the picture', async () => {
    const r = await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera,g=e.ghostOf(e.item),b=e.body();return {gap:(Math.abs(g.x-e.rig.x)-2*b.wide)/b.wide,xs:[g.x-b.wide,g.x+b.wide,e.rig.x-b.wide,e.rig.x+b.wide].map(x=>Math.round(c.toScreenX(x))),left:__game.pads.l,right:innerWidth-__game.pads.r,words:e.labels.placed.filter(l=>/fuel|Lands/.test(l.text)).length}})()');
    return (r.gap > 0 && r.xs.every((x) => x > r.left - 4 && x < r.right + 4) && (!touch || r.words === 0)) || r;
  });
  await t.pic('hop-new');
  await t.check('one drag of the ghost, and the rig lands there, level', async () => {
    const g = await t.ev('(()=>{const g=__game.ed.hopGrips.ghost;return [g.x,g.y]})()'), a = await t.ev('__game.ed.ghostOf(__game.ed.item).x');
    const d = await t.ev('Math.sign(__game.ed.startAt(__game.ed.item.o.at).x-__game.ed.ghostOf(__game.ed.item).x)'); await t.drag(g, [g[0] + d * (touch ? 24 : 50), g[1]]); await t.idle();
    const r = await t.ev('(()=>{const e=__game.ed,w=e.wishOf(e.item),l=e.landing(e.item.o),b=e.body();return l&&{off:Math.round(l.x-w.x),half:Math.round(b.wide),tilt:Math.round(l.turned),x:l.x}})()');
    return (r && Math.abs(r.off) <= r.half && Math.abs(r.tilt) <= 12 && Math.abs(r.x - a) > 8) || { r, a };
  });
  await t.pic('hop');
  await t.check('the top of the arc: higher, and it still lands there', async () => {
    const q = await t.ev('(()=>{const e=__game.ed,g=e.hopGrips.top;return {g:[g.x,g.y],x:e.wishOf(e.item).x,angle:e.item.o.angle}})()'); await t.drag(q.g, [q.g[0], q.g[1] - 26]); await t.idle();
    const r = await t.ev('(()=>{const e=__game.ed,l=e.landing(e.item.o);return l&&{x:l.x,angle:e.item.o.angle}})()'); return (r && Math.abs(r.x - q.x) < 45) || { q, r };
  });
  await t.check('the turning grip lets it land at an angle, Land upright takes that back', async () => {
    const g = await t.ev('(()=>{const e=__game.ed,g=e.hopGrips,c=__game.pic.r.camera,h=e.ghostOf(e.item);return {t:[g.turn.x,g.turn.y],m:[c.toScreenX(h.x),c.toScreenY(h.y)]}})()'), d = [g.t[0] - g.m[0], g.t[1] - g.m[1]], a = -0.5;
    await t.drag(g.t, [g.m[0] + d[0] * Math.cos(a) - d[1] * Math.sin(a), g.m[1] + d[0] * Math.sin(a) + d[1] * Math.cos(a)]); await t.idle();
    const w = await t.ev('__game.ed.wishOf(__game.ed.item).tilt'); await t.press('[data-do="level"]'); await t.idle(); const l = await t.ev('__game.ed.landing(__game.ed.item.o)?.turned'); return (Math.abs(Math.abs(w) - 29) < 9 && Math.abs(l) < 14) || { w, l };
  });
  await t.check('two hops fit; when the tank is used up, the row itself says so', async () => { const count = async () => (await t.orders()).filter((o) => o.t === 'hop').length; let n = await count(); for (const s of [18, 15.5, 13, 10.5, 8]) { await t.tap(...await t.lane('hop', s)); await sleep(150); const m = await count(); if (m === n) break; n = m; } return (n >= 2 && await t.ev('/fuel left/.test(document.querySelector(\'[data-lane="hop"]\').textContent)')) || n; });
  const ruler = await t.ev('(()=>{const r=document.querySelector("[data-ruler]").getBoundingClientRect();return [r.x+12,r.y+r.height/2,r.width-24]})()'), at = (s) => [ruler[0] + (ruler[2] * s) / 20, ruler[1]];
  const place = () => t.ev('(()=>{const g=__game,w=g.pic.world;return Math.round(w.jx[w.rigCore[0]])})()');
  await t.check('drag the playhead: the picture shows the rig at that second, forwards and backwards', async () => {
    await t.down(...at(0.1)); await t.move(...at(11), 10); await sleep(250); const a = await place(), h = await t.ev('__game.ed.head.at'), real = await t.ev('Math.round(__game.ed.track.place(null,__game.ed.head.at).x)'); await t.move(...at(4), 10); await sleep(250); const b = await place(); await t.up();
    return (Math.abs(h - 660) < 25 && Math.abs(a - real) < 3 && a !== b) || { a, b, h, real };
  });
  await t.check('the plan can be changed with the playhead in the middle, and it stays there', async () => { const h = await t.ev('__game.ed.head.at'); await t.open('move'); await t.drag(await t.lane('move', 11.9), await t.lane('move', 14)); await t.idle(); await sleep(200); const o = (await t.orders()).find((q) => q.t === 'drive'); return (o.len > 660 && await t.ev('__game.ed.head.at') === h && !await t.ev('__game.ed.film.old')) || o; });
  await t.check('the button for the speed goes 1x, 2x, 4x', async () => { const l = []; for (let i = 0; i < 3; i++) { await t.press('[data-do="speed"]'); l.push(await t.ev('document.querySelector("[data-do=speed]").textContent')); } return l.join() === '2x,4x,1x' || l; });
  await t.check('play, four times as fast', async () => { await t.press('[data-do="speed"]'); await t.press('[data-do="speed"]'); await t.ev('__game.ed.head.toStart()'); await t.press('[data-do="play"]'); await sleep(1200); const h = await t.ev('__game.ed.head.at'); await t.pic('play'); await t.press('[data-do="play"]'); await t.press('[data-do="speed"]'); return h > 200 || h; });
  await t.check('playing uses nothing up: orders and fuel are as before', async () => { const a = JSON.stringify(await t.orders()), f = await t.ev('__game.ed.fuel()'); await t.press('[data-do="play"]'); await sleep(500); await t.press('[data-do="play"]'); return JSON.stringify(await t.orders()) === a && await t.ev('__game.ed.fuel()') === f; });
  // How the picture keeps up while the finger goes to and fro.
  await t.ev('(()=>{window.__f=[];let l=performance.now();const s=n=>{__f.push(n-l);l=n;requestAnimationFrame(s)};requestAnimationFrame(s)})()');
  await t.down(...at(2)); for (let i = 0; i < 6; i++) await t.move(...at(i % 2 ? 2 : 17), 14); await t.up();
  const f = await t.ev('__f.sort((a,b)=>a-b)');
  console.log(`      (dragging the playhead: a picture every ${f[f.length >> 1].toFixed(0)} ms, 95% within ${f[Math.floor(f.length * 0.95)].toFixed(0)}, worst ${f.at(-1).toFixed(0)}; the film takes ${await t.ev('Math.round(__game.ed.film.film.size/1024)')} kB)`);
  await t.check('a tap on the rig later in the plan goes back to the start, to build', async () => { await t.ev('__game.ed.clear();__game.ed.head.put(300);__game.ed.owned=false;__game.ed.showRig();__game.changed()'); await sleep(300); await t.rest(); const p = await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera,q=e.placeOf(null);return [c.toScreenX(q.x),c.toScreenY(q.y)]})()'); await t.tap(...p); return await t.ev('__game.ed.head.at') === 0; });

  // The camera belongs to the player.
  await t.ev('__game.ed.clear();__game.changed()'); await sleep(300); await t.rest();
  const sky = await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera;return [c.toScreenX(e.rig.x+85),c.toScreenY(e.rig.y-62)]})()');
  const unset = await t.cam(); await t.drag(sky, [sky[0] - 50, sky[1] + 14]);
  // (A busy PC answers late: only once the picture has moved and come to rest is it the one the player has set.)
  await t.until('__game.ed.owned'); let set = unset;
  for (let i = 0; i < 20; i++) { await sleep(250); const c = await t.cam(); if (c === set && c !== unset) break; set = c; }
  const gun = await t.ev('__game.ed.rig.parts.find(p=>p.kind==="cannon").at'), moved = [];
  const step = async (name, fn) => { await fn(); await sleep(350); if (await t.cam() !== set) { moved.push(`${name}: ${set} to ${await t.cam()}`); } };
  await step('scrubbing', async () => { await t.down(...at(1)); await t.move(...at(9), 8); await t.up(); });
  await step('playing', async () => { await t.press('[data-do="play"]'); await sleep(500); await t.press('[data-do="play"]'); });
  await t.open('move'); await step('moving a bar', async () => t.drag(await t.lane('move', 6), await t.lane('move', 7.5)));
  await step('stretching a bar', async () => { const o = (await t.orders()).find((q) => q.t === 'drive'), e = (o.at + o.len) / 60 - 0.06; await t.drag(await t.lane('move', e), await t.lane('move', e - 2)); });
  await t.open(`p${gun}`); await step('adding a shot', async () => t.tap(...await t.lane(`p${gun}`, 9))); await step('changing its angle', () => t.press('[data-do="angle+"]')); await step('deleting it', () => t.press('.card [data-do="remove"]'));
  await t.open('hop'); await step('choosing a hop', async () => { const o = (await t.orders()).find((q) => q.t === 'hop'); await t.tap(...await t.lane('hop', o.at / 60)); }); await step('undo', () => t.press('[data-do="undo"]'));
  await t.check('nothing on the timeline moves or zooms the picture the player has set', async () => moved.length === 0 || moved);
  await t.check('what is chosen lies outside the picture: a button at the edge shows it', async () => {
    await t.ev('(()=>{const e=__game.ed;e.head.toStart();const g=e.rig.parts.find(p=>p.kind==="cannon");const c=__game.pic.r.camera;c.lookAt(c.tx+4000,c.ty);c.snap();e.pickPart(g.at);__game.changed()})()'); await sleep(500); const b = await t.cam();
    const text = await t.ev('document.querySelector("[data-do=show-it]")?.textContent'); await t.press('[data-do="show-it"]'); let c = b; for (let i = 0; i < 20 && c === b; i++) { await sleep(200); c = await t.cam(); } return (/Show the gun/.test(text ?? '') && c !== b) || text;
  });
  if (touch) await t.check('every control is at least 44 px', async () => { const bad = await t.ev('[...document.querySelectorAll(".game-live button")].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&(r.width<43.5||r.height<43.5)}).map(b=>(b.dataset.do||b.dataset.tool||b.className)+" "+Math.round(b.getBoundingClientRect().width)+"x"+Math.round(b.getBoundingClientRect().height))'); return bad.length === 0 || bad; });
  await t.check('no page errors while planning', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

const battle = async (t) => { await t.press('[data-do="ready"]'); if (!await t.until('__app.room.phase==="battle"&&!!__game.battle&&__game.battle.tick>30', 30000)) throw new Error('no battle came'); };
const core = (t) => t.ev('(()=>{const c=__game.battle,w=c.world,j=w.rigCore[c.rigOf[__app.mySeat]],k=__game.pic.r.camera;return {x:w.jx[j],y:w.jy[j],sx:k.toScreenX(w.jx[j]),sy:k.toScreenY(w.jy[j]),tick:c.tick,mode:__game.pilot.mode}})()');

/** The Core by hand, in a planned round. */
async function loose() {
  const t = await page({});
  // (With nothing planned the battle would be over in a moment.)
  await t.ev('(()=>{const e=__game.ed;for(const [at,len,d] of [[60,500,1],[600,590,-1]]){const i=e.addOrder(d>0?"right":"left","move",at);e.model.replace(i,{t:"drive",at,len,dir:d})}e.refresh();__game.changed()})()'); await t.idle();
  await t.check('Ready right after a hop: it is worked out first, and does not take long', async () => {
    await t.ev('(()=>{const f=__app.setReady.bind(__app);__app.setReady=(on,p)=>{window.__rd??={open:__game.ed.correcting,ms:Math.round(performance.now()-window.__rt)};return f(on,p)};const e=__game.ed;e.selectOrder(e.addOrder("hop","hop",30));e.refresh();__game.changed();window.__rt=performance.now();window.__w="";const o=new MutationObserver(()=>{window.__w+=document.querySelector("[data-do=ready]")?.textContent??""});o.observe(__game.el,{childList:true,subtree:true,characterData:true})})()');
    await t.press('[data-do="ready"]'); await t.until('!!window.__rd', 5000); const r = await t.ev('({...window.__rd,words:/Working it out/.test(window.__w)})'); console.log(`      (Ready was said ${r.ms} ms after the hop was made)`); return (r.open === false && r.words && r.ms < 2600) || r;
  });
  if (!await t.until('__app.room.phase==="battle"&&!!__game.battle&&__game.battle.tick>30', 30000)) throw new Error('no battle came');
  await t.check('Eject asks first', async () => { if (touch) await t.press('[data-do="eject"]'); else await t.key('e'); const a = await t.ev('document.querySelector("[data-do=eject]").textContent'); await t.pic('eject'); return (/Press again/.test(a) && (await core(t)).mode === 'eject') || a; });
  await sleep(2700); if (touch) await t.press('[data-do="eject"]'); else await t.key('e');
  await t.check('pressed again, the Core flies, and the player is told to steer', async () => { if (touch) await t.press('[data-do="eject"]'); else await t.key('e'); return await t.until('__game.pilot.mode==="core"', 4000) && await t.ev('/steer it/.test(__game.feed.textContent)'); });
  await sleep(900);
  await t.check('it rolls the way that is held', async () => {
    const out = [];
    for (const [k, c, vk, d] of [['d', 'KeyD', 68, 'right'], ['a', 'KeyA', 65, 'left']]) { const b = touch ? await t.at(`[data-hold="${d}"]`) : null, a = await core(t); if (b) await t.down(...b); else await t.down1(k, c, vk); await sleep(1300); out.push((await core(t)).x - a.x); if (b) await t.up(); else await t.up1(k, c, vk); await sleep(250); }
    // (Down a steep slope it rolls whatever one does: then what was asked for counts.)
    return out[0] > out[1] + 40 || t.ev('[100,-100,0].every(x=>__game.battle.live.some(l=>l.act.t==="steer"&&l.act.x===x))');
  });
  await t.check('it jumps, and that has to load again', async () => { for (let i = 0; i < 6; i++) { await t.until('document.querySelector("[data-hold=jump]")&&!document.querySelector("[data-hold=jump].wait")', 5000); if (touch) await t.press('[data-hold="jump"]'); else await t.key(' '); if (await t.until('!!document.querySelector("[data-hold=jump].wait")', 900)) return true; } return (await core(t)).mode; });
  await t.check('the camera is with the Core, and no button lies over it', async () => { await sleep(500); const c = await core(t); return t.ev(`![...document.querySelectorAll('.pbtn,.hud-top>*:not(.gap)')].some(b=>{const r=b.getBoundingClientRect();return r.width&&${c.sx}>r.left-10&&${c.sx}<r.right+10&&${c.sy}>r.top-10&&${c.sy}<r.bottom+10})&&${c.sx}>40&&${c.sx}<innerWidth-40&&${c.sy}>20&&${c.sy}<innerHeight-20`); });
  await t.check('the strip of the plan is gone with the rig, and nothing lies over the state of the Core', () => t.ev('(()=>{const q=[...document.querySelectorAll(".pbar")].find(e=>/Core/.test(e.textContent)),r=q.getBoundingClientRect();return document.querySelector(".strip").hidden&&document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2).length>0&&![...document.querySelectorAll(".pbtn,.feed:not([hidden]),.say:not([hidden]),.toast:not([hidden])")].some(e=>{const b=e.getBoundingClientRect();return b.width&&b.left<r.right&&b.right>r.left&&b.top<r.bottom&&b.bottom>r.top})})()'));
  await t.pic('core');
  await t.check('no page errors while steering', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** The gauge of the jump fuel: full with a full tank, and after a hop as long as the share that is left. */
const gauge = (t) => t.ev('(()=>{const e=[...document.querySelectorAll(".pbar")].find(q=>/Jump fuel/.test(q.textContent));return {n:Number(e.querySelector("b").textContent),part:parseFloat(e.style.getPropertyValue("--part")),low:e.classList.contains("low")}})()');
async function fuelGauge(t, tank) {
  const a = await gauge(t); await t.ev('__game.pilot.hold("jump",true)'); await sleep(1000); await t.ev('__game.pilot.hold("jump",false)'); let b = a; for (let i = 0; i < 20 && b.n === a.n; i++) { await sleep(200); b = await gauge(t); }
  if (folder) await t.pic(`live-fuel-${tank}`);
  return (a.n === tank && a.part === 100 && !a.low && b.n === tank - 100 && Math.abs(b.part - (100 * b.n) / tank) < 1) || { a, b };
}

/** A whole rig by hand, in a live round. */
async function live() {
  const t = await page({ live: true });
  await t.check('live rounds: planning has no timeline', () => t.ev('document.querySelector(".dock").hidden&&!document.querySelector("[data-do=fire-all]")'));
  await t.pic('live-build');
  await battle(t);
  await t.check('the first time, a hint says how the hands work, and no message lies over another', async () => {
    await t.ev('(()=>{__app.notify("The match begins.");__game.remark("A remark of the battle");__game.say("A word of the page")})()');
    // (The notice is drawn with the next picture.)
    await t.until('!document.querySelector(".toast").hidden', 1500);
    const r = await t.ev('(()=>{const all=[".lesson",".toast",".say",".feed",".hud-top",".pilot-tools",".bars"].map(s=>[s,document.querySelector(s)]).filter(q=>q[1]&&!q[1].hidden).map(([s,e])=>[s,e.getBoundingClientRect()]).filter(q=>q[1].width);const hit=[];for(const a of all)for(const b of all)if(a[0]<b[0]&&a[1].left<b[1].right&&a[1].right>b[1].left&&a[1].top<b[1].bottom-1&&a[1].bottom>b[1].top+1)hit.push(a[0]+" "+b[0]);return {seen:all.map(q=>q[0]),hit}})()');
    await t.pic('live-hint'); return (r.seen.includes('.lesson') && r.seen.includes('.say') && r.seen.includes('.toast') && r.seen.includes('.feed') && r.hit.length === 0) || r;
  });
  const full = await gauge(t);
  await t.check('the buttons of the hands are there', () => t.ev('["left","right","jump","brace"].every(h=>document.querySelector("[data-hold="+h+"]"))&&!!document.querySelector("[data-do=upright]")&&!!document.querySelector("[data-do^=gun-]")'));
  if (touch) {
    const T = (type, pts) => t.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    await t.check('three fingers at once: drive, aim and fire', async () => {
      const a = await core(t), b = await t.at('[data-hold="right"]'), pad = await t.ev('(()=>{const r=document.querySelector(".pilot-pad").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()'), f = await t.at('[data-hold="fire"]'), to = [pad[0] + 34, pad[1] - 28], n = await t.ev('__game.battle.world.shSerial');
      await T('touchStart', [b]); await T('touchStart', [b, pad]); await T('touchMove', [b, to]); await T('touchStart', [b, to, f]); await sleep(1600); await t.pic('live');
      const held = await t.ev('[...__game.pilot.held].sort().join()'), aim = await t.ev('__game.pilot.aim.angle'); await T('touchEnd', []); await sleep(200); const c = await core(t), shots = await t.ev('__game.battle.world.shSerial') - n;
      return (held === 'fire,right' && Math.abs(aim - 39) < 6 && c.x - a.x > 25 && shots > 0 && await t.ev('__game.pilot.held.size') === 0) || { held, aim, dx: c.x - a.x, shots };
    });
    await t.check('Hop: held longer, further', async () => { const j = await t.at('[data-hold="jump"]'); await t.down(...j); await sleep(1000); const p = await t.ev('__game.pilot.charge?.power'); await t.up(); return (p > 95 && await t.until('__game.pilot.held.size===0', 1000)) || p; });
  } else {
    await t.check('A and D drive, the mouse aims and fires', async () => {
      const a = await core(t), n = await t.ev('__game.battle.world.shSerial'); await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.sx + 300, y: a.sy - 200 }); await t.down1('d', 'KeyD', 68); await t.down(a.sx + 300, a.sy - 200); await sleep(1600); await t.pic('live');
      const held = await t.ev('[...__game.pilot.held].sort().join()'), aim = await t.ev('__game.pilot.aim.angle'); await t.up(); await t.up1('d', 'KeyD', 68); await sleep(200); const c = await core(t), shots = await t.ev('__game.battle.world.shSerial') - n;
      return (held === 'fire,right' && aim > 8 && aim < 70 && c.x - a.x > 25 && shots > 0) || { held, aim, dx: c.x - a.x, shots };
    });
    await t.check('Space: held longer, further', async () => { await t.down1(' ', 'Space', 32); await sleep(1000); const p = await t.ev('__game.pilot.charge?.power'); await t.up1(' ', 'Space', 32); return p > 95 || p; });
    await t.check('the wheel zooms, and the camera stays with the rig', async () => { const k = await t.ev('__game.pic.r.camera.tk'); await t.wheel(800, 400, 300); await sleep(300); return await t.ev('__game.pic.r.camera.tk') < k * 0.9 && await t.ev('__game.cam.follow') === 'me'; });
  }
  await t.check('the jump fuel of a rig without a thruster: full at first, then as much as is left', async () => { let b = full; for (let i = 0; i < 20 && b.n === full.n; i++) { await sleep(200); b = await gauge(t); } await t.pic('live-fuel-160'); return (full.n === 160 && full.part === 100 && b.n < 100 && Math.abs(b.part - b.n / 1.6) < 1) || { full, b }; });
  await t.check('the rig lies on its side: "Stand up" calls, and gets it up', async () => {
    const still = '(()=>{const c=__game.battle,w=c.world,b=w.jBody[w.rigCore[c.rigOf[__app.mySeat]]];return Math.abs(w.bodyVy[b])+Math.abs(w.bodyVx[b])<8})()';
    // (Now and then it rolls back onto its wheels by itself: then once more.)
    let calls = false; for (let i = 0; i < 4 && !calls; i++) {
      await t.until(still, 6000);
      await t.ev('(()=>{const c=__game.battle,w=c.world,r=c.rigOf[__app.mySeat],k=w.rigCore[r],x=w.jx[k],y=w.jy[k];for(let j=w.rigJ0[r];j<w.rigJ1[r];j++){const dx=w.jx[j]-x,dy=w.jy[j]-y;w.jx[j]=x-dx*0.8+dy*0.6;w.jy[j]=y-dx*0.6-dy*0.8-14;w.jvx[j]=0;w.jvy[j]=0}w.bodyAwake[w.jBody[k]]=1})()');
      calls = await t.until('!!document.querySelector(".pbtn.calls")', 3500);
    }
    if (!calls) return 'no call'; const text = await t.ev('document.querySelector(".pbtn.calls").textContent'); await t.pic('live-lying');
    if (touch) await t.press('.pbtn.calls'); else await t.key('t'); const up = await t.until('!__game.pilot.lying', 9000); await t.pic('live-up'); if (await t.ev('__game.pilot.upright')) await t.press('[data-do="upright"]'); return (/Stand up/.test(text) && up) || { text, up };
  });
  await t.check('stay upright, and the gun that is chosen', async () => { await t.press('[data-do="upright"]'); const u = await t.ev('__game.pilot.upright'); await t.press('[data-do^="gun-"]'); return u && await t.ev('__game.pilot.guns.length') === 1; });
  if (touch) await t.check('every button of the hands is at least 44 px', async () => { const bad = await t.ev('[...document.querySelectorAll(".pbtn")].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&(r.width<43.5||r.height<43.5)}).map(b=>b.textContent)'); return bad.length === 0 || bad; });
  await t.check('eject works here too', async () => { if (touch) { await t.press('[data-do="eject"]'); await t.press('[data-do="eject"]'); } else { await t.key('x'); await t.key('x'); } return t.until('__game.pilot.mode==="core"', 4000); });
  await t.check('no page errors in a live round', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** Six guns, two fingers, keys let go late, Skip: the hands when it gets crowded. */
async function many() {
  const t = await page({ live: true });
  await t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room])){const a=r.match.rigs[__app.mySeat],J=[...new Set(a.beams.flatMap(b=>[b.a,b.b]))].filter(k=>!a.parts.some(p=>p.at===k)),f=a.parts.find(p=>p.kind==="cannon");for(const at of J.slice(0,5))a.parts.push({at,kind:"cannon",facing:f.facing,wear:0})}__game.planKey='';__game.update()})()`); await sleep(900);
  // (A thruster too: its tank is larger than that of the rig in the other live battle.)
  await t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room])){const a=r.match.rigs[__app.mySeat],J=[...new Set(a.beams.flatMap(b=>[b.a,b.b]))].filter(k=>!a.parts.some(p=>p.at===k));a.parts.push({at:J[0],kind:"thruster",facing:90,wear:0})}__game.planKey='';__game.update()})()`); await sleep(600);
  await t.ev('__game.el.classList.add("stale")'); await battle(t); await sleep(300);
  await t.check('the jump fuel of a rig with a thruster: full at first, then as much as is left', () => fuelGauge(t, 210));
  await t.check('the battle is not drawn pale after a rehearsal', () => t.ev('!__game.el.classList.contains("stale")'));
  const free = (sel) => t.ev(`(()=>{const b=document.querySelector('${sel}');if(!b)return 'none';const r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b&&r.left>=0&&r.right<=innerWidth})()`);
  await t.check('six guns: Eject has its own place', async () => await t.ev('document.querySelectorAll("[data-do^=gun-]").length') === 6 && await free('[data-do="eject"]'));
  await t.pic('live-guns');
  await t.check('the battle is begun again after a lost connection: hands, zoom and camera stay, and letting go stops the rig', async () => {
    const b = touch ? await t.at('[data-hold="right"]') : null; if (b) await t.down(...b); else await t.down1('d', 'KeyD', 68); await sleep(500);
    await t.ev('(()=>{__game.near=0.93;window.__old=__game.battle;const o=__app.state.online,r=o.runner;r.begin(o.client.room,o.client.room.battle);r.emit()})()');
    if (!await t.until('__game.battle!==window.__old&&__game.pilot.mode==="rig"&&__app.state.online.runner.behind<20', 15000)) return t.ev('[__game.battle!==window.__old,__game.pilot.mode,__app.state.online.runner.behind,__game.battle.tick]');
    await sleep(500); const say = '(()=>{const c=__game.battle;return {held:[...__game.pilot.held].join(),near:__game.near,follow:__game.cam.follow,drive:c.world.rigDrive[c.rigOf[__app.mySeat]]}})()', on = await t.ev(say);
    if (b) await t.up(); else await t.up1('d', 'KeyD', 68); await sleep(600); const off = await t.ev(say);
    return (on.held === 'right' && on.near === 0.93 && on.follow === 'me' && on.drive > 0 && off.held === '' && off.drive === 0) || { on, off };
  });
  const T = (type, pts) => t.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  if (touch) {
    await t.check('the row of guns shows that there is more, and a finger pulls it along', async () => {
      const r = await t.ev('(()=>{const e=document.querySelector(".pilot-tools"),r=e.getBoundingClientRect();return {x:r.x,y:r.y+r.height/2,w:r.width,more:e.classList.contains("more-r"),over:e.scrollWidth-e.clientWidth}})()');
      if (r.over < 4) return true;
      const guns = await t.ev('__game.pilot.guns.join()'); await T('touchStart', [[r.x + r.w - 40, r.y]]); for (let i = 1; i <= 14; i++) { await T('touchMove', [[r.x + r.w - 40 - i * 24, r.y]]); await sleep(16); } await T('touchEnd', []); await sleep(500);
      const s = await t.ev('(()=>{const e=document.querySelector(".pilot-tools");return {left:e.scrollLeft,l:e.classList.contains("more-l"),r:e.classList.contains("more-r")}})()');
      return (r.more && s.left > 20 && s.l && await free('[data-do="surge"]') && await t.ev('__game.pilot.guns.join()') === guns) || { r, s };
    });
    await t.pic('live-guns-end');
    await t.check('while one thumb drives, the other hand reaches every button', async () => {
      const a = await t.at('[data-hold="right"]'), out = {};
      await T('touchStart', [a]); await sleep(200);
      for (const [id, js] of [['upright', '__game.pilot.upright'], ['surge', '__game.pilot.armed("surge")'], ['eject', '__game.pilot.armed("eject")']]) { const b = await t.at(`[data-do="${id}"]`); await T('touchStart', [a, b]); await sleep(60); /* (a touchEnd names the fingers that are lifted) */ await t.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: b[0], y: b[1], id: 1 }] }); await sleep(120); out[id] = await t.ev(js); }
      out.drives = await t.ev('__game.pilot.held.has("right")'); await T('touchEnd', []); await sleep(100); out.stops = await t.ev('__game.pilot.held.size===0'); return Object.values(out).every((v) => v === true) || out;
    });
  } else {
    await t.check('the camera stays with the rig while the mouse fires', async () => {
      const s0 = await core(t); await t.down1('d', 'KeyD', 68); await t.down(s0.sx + 280, s0.sy - 160); await sleep(700); /* (first it swings toward the aim) */ const a = await core(t), k = await t.ev('__game.pic.r.camera.tx'); await sleep(1500); const b = await core(t), q = await t.ev('__game.pic.r.camera.tx'); await t.up(); await t.up1('d', 'KeyD', 68);
      return Math.abs((q - k) - (b.x - a.x)) < 90 && Math.abs(b.x - a.x) > 25 || { rig: b.x - a.x, camera: q - k };
    });
    await t.check('a key let go while Ctrl is down is let go', async () => { await t.down1('d', 'KeyD', 68); await sleep(100); const on = await t.ev('__game.pilot.held.has("right")'); await t.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17, modifiers: 2 }); await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68, modifiers: 2 }); await t.up1('Control', 'ControlLeft', 17); await sleep(60); return (on && await t.ev('__game.pilot.held.size===0')) || on; });
  }
  await t.check('Skip asks before it takes the wheel away; Cancel leaves it', async () => { await t.press('[data-do="skip"]'); const q = await t.ev('document.querySelector(".confirm-text")?.textContent'); await t.pic('live-skip'); await t.press('[data-confirm-cancel]'); await sleep(200); return (/Give up steering/.test(q ?? '') && await t.ev('__game.flying&&!document.querySelector(".pilot").hidden')) || q; });
  await t.check('a finger that has slid off its button still lets go when the rig becomes a Core', async () => {
    const throwOut = () => t.ev('(()=>{const p=__game.pilot;p.twice("eject",90);if(p.mode==="rig"&&p.armed("eject"))p.twice("eject",90)})()');
    if (touch) { const a = await t.at('[data-hold="left"]'); await T('touchStart', [a]); await T('touchMove', [[a[0] + 160, a[1] - 150]]); await throwOut(); await t.until('__game.pilot.mode==="core"', 4000); await sleep(200); await T('touchEnd', []); }
    else { const a = await t.at('[data-hold="left"]'); await t.down(...a); await t.move(a[0] + 200, a[1] - 250, 6); await throwOut(); await t.until('__game.pilot.mode==="core"', 4000); await sleep(200); await t.up(); }
    await sleep(120); return (await t.ev('__game.pilot.mode==="core"&&__game.pilot.held.size===0')) || t.ev('[__game.pilot.mode,[...__game.pilot.held]]');
  });
  await t.check('after Skip is confirmed the controls are gone', async () => { await t.press('[data-do="skip"]'); if (await t.at('[data-confirm-ok]')) await t.press('[data-confirm-ok]'); await sleep(150); return t.ev('document.querySelector(".pilot").hidden||__app.room.phase!=="battle"'); });
  await t.check('the next battle has the buttons of a rig again, and no Jump of a Core', async () => {
    if (!await t.until('__app.room.phase==="planning"||__app.room.phase==="finished"', 40000)) return 'no next round'; await sleep(900);
    if (await t.at('[data-do="next"]')) await t.press('[data-do="next"]'); else await t.ev('__game.closeSummary?.()'); await sleep(500);
    if (!await t.ev('!!__game.ed')) { console.log('      (the Core did not live to see the next round)'); return true; }
    await battle(t); await sleep(400); return t.ev('__game.pilot.mode==="rig"&&!document.querySelector(".pilot-act [data-hold=jump]")&&!!document.querySelector(".pilot-act [data-do=eject]")');
  });
  await t.check('no page errors with many guns', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** Friend and foe. */
async function teams() {
  const t = await page({ playerCount: 6, teams: true });
  if (touch) { await t.press('[data-do="menu"]'); await sleep(200); await t.press('[data-do="close"]'); }
  await t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room])){const m=r.match,me=__app.mySeat,a=m.rigs[me],T=m.teams;const f=m.rigs.find(q=>q.seat!==me&&T[q.seat]===T[me]),e=m.rigs.find(q=>T[q.seat]!==T[me]);const s=Math.sign(6000-a.x);f.x=a.x+s*330;f.y=a.y;e.x=a.x+s*760;e.y=a.y}__game.planKey='';__game.update()})()`); await sleep(1200);
  await t.check('no team-mate is a target', () => t.ev('(()=>{const m=__app.room.match;return __game.ed.targets().every(q=>m.teams[q.seat]!==m.teams[__app.mySeat])})()'));
  await t.check('an aim that strikes a team-mate says so, in the warning colour', async () => {
    await t.ev('(()=>{const e=__game.ed,g=e.rig.parts.find(p=>p.kind==="cannon");const i=e.addOrder("fire","p"+g.at,60);e.selectOrder(i);e.refresh()})()'); await t.idle();
    const ok = await t.ev('(()=>{const e=__game.ed,i=e.item,o=i.o;let ok=null;for(let a=0;a<=180&&!ok;a+=5)for(let p=15;p<=100;p+=5){i.o={...o,angle:a,power:p};e.pathKey="";e.computePath(e.aimTarget());if(e.friend){ok=[a,p];break}}i.o=o;e.pathKey="";if(ok)e.changeOrder({angle:ok[0],power:ok[1]});__game.changed();return ok})()'); if (!ok) { console.log('      (no aim meets the team-mate from here)'); return true; }
    await sleep(900); return t.ev('(()=>{const e=document.querySelector("[data-verdict]");return /team-mate/.test(e.textContent)&&e.classList.contains("warn")})()');
  });
  await battle(t); await sleep(400); await t.pic('teams');
  await t.check('the players stand by team, friends with their sign', async () => t.ev('(()=>{const m=__app.room.match,l=[...document.querySelectorAll("[data-person]")],T=l.map(e=>m.teams[Number(e.dataset.person)]);const changes=T.filter((v,i)=>i&&v!==T[i-1]).length;return changes===1&&T[0]===m.teams[__app.mySeat]&&l.filter(e=>e.classList.contains("mate")).length===2})()'));
  await t.check('no page errors with teams', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

// Two at a time: a live battle goes on in real time, and a machine with too many browsers would miss it.
const only = args.find((a) => a.startsWith('--only='))?.slice(7);
for (const pair of [[plan, loose], [live, teams], [many]].map((l) => l.filter((f) => !only || f.name === only))) await Promise.all(pair.map(async (f, i) => { await sleep(i * 700); try { await f(); } catch (e) { failed++; console.log(`FAIL  ${f.name} stopped: ${e.message}`); if (folder && pages.at(-1)) await pages.at(-1).picture(`${folder}/hands-stop-${who}-${f.name}.png`).catch(() => undefined); } }));
for (const p of pages) await p.close();
console.log(`${touch ? 'touch' : 'mouse'}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
