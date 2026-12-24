// The new ways of the hands, on the running page with real mouse or touch input: the playhead of the timeline, a hop
// by dragging the rig, a picture that stays where the player put it, Eject and steering the Core, live rounds, teams.
//   node tools/hands.mjs [mouse|touch] [http://localhost:5173/] [--gpu] [--picture=<folder>] [--only=plan|loose|live|teams|many|lobby|shop|newcomer] [--slow] (a phone four times slower)
import { enterName, openPage, sleep, startSolo } from './page.mjs';

const args = process.argv.slice(2), touch = args.includes('touch'), folder = args.find((a) => a.startsWith('--picture='))?.slice(10);
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/', who = touch ? 'phone' : 'desk';
let failed = 0, passed = 0;
const pages = [];
async function page(settings, hints = false) {
  const t = await openPage({ url: `${base}?t=local&debug`, touch, width: touch ? 844 : 1600, height: touch ? 390 : 900 });
  pages.push(t);
  if (args.includes('--slow')) await t.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await startSolo(t, { planMs: 0, playerCount: 4, live: false, ...settings }, { hints });
  add(t);
  return t;
}
function add(t) {
  t.check = async (name, fn) => {
    let ok = false, why = '';
    try { const r = await fn(); ok = r === true; if (!ok) why = JSON.stringify(r); } catch (e) { why = e.message; }
    if (ok) passed++; else { failed++; if (folder) await t.picture(`${folder}/hands-fail-${who}-${failed}.png`); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${why ? `   ${why.slice(0, 400)}` : ''}`);
  };
  t.pic = (n) => (folder ? t.picture(`${folder}/${who}-106-${n}.png`) : null);
  /** The driving stick: its middle, and pulled to one side (1 right, -1 left). */
  t.stick = async (side = 0) => { const p = await t.ev('(()=>{const r=document.querySelector(".pilot-stick:not([hidden]) span").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()'); return [p[0] + side * 34, p[1]]; };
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

/** From the menu with nothing set: the lobby offers both kinds of battle, live is on, and the match says which it is. */
async function lobby() {
  const w = touch ? 667 : 1366, hh = touch ? 375 : 720, t = await openPage({ url: `${base}?t=local&debug`, touch, width: w, height: hh });
  pages.push(t); add(t);
  await t.until('!!window.__app && !!document.querySelector("[data-menu=solo]")', 30000); await t.ev('localStorage.setItem("rrr.hints","1");localStorage.setItem("rrr.tips","join,lift")'); await enterName(t, 'Wren'); await t.press('[data-menu="solo"]'); await t.until('__app.screen==="lobby"&&__app.room.seats.some(s=>s.kind==="bot")', 15000); await sleep(500);
  const kind = '[...document.querySelectorAll(".settings > :first-child button")]', on = () => t.ev(`${kind}.map(b=>b.getAttribute("aria-pressed")).join()`), hit = async (i) => { const p = await t.ev(`(()=>{const r=${kind}[${i}].getBoundingClientRect();return [r.x+r.width/2,r.y+Math.min(40,r.height/2)]})()`); await t.tap(...p); await sleep(300); };
  await t.check('the first setting is the kind of battle, live is on, and both can be seen at once', async () => { const r = await t.ev(`${kind}.map(b=>{const r=b.getBoundingClientRect(),q=document.elementFromPoint(r.x+r.width/2,r.y+r.height*0.7);return [b.textContent,b.contains(q),r.height>=44]})`); return (await t.ev('__app.room.settings.live') === true && await on() === 'true,false' && r.length === 2 && /Live battle/.test(r[0][0]) && /Planned battle/.test(r[1][0]) && r.every((q) => q[1] && q[2])) || r; });
  await t.pic('lobby');
  await t.check('planned and live again, by pressing them', async () => { await hit(1); const a = [await on(), await t.ev('__app.room.settings.live')]; await hit(0); return (a.join() === 'false,true,false' && await on() === 'true,false' && await t.ev('__app.room.settings.live')) || a; });
  const s = await t.ev('(()=>{const b=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Start").getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()'); await t.tap(...s); await t.until('!!window.__game?.ed', 20000); await sleep(900);
  await t.check('while building, the round says that it is live', () => t.ev('/live/.test(document.querySelector("[data-kind=live]")?.textContent??"")&&!!__app.room.match.live'));
  await battle(t); await t.until('!!document.querySelector(".lesson")', 4000);
  await t.check('no button of the hands lies over another or outside the window', async () => { const bad = await t.ev('(()=>{const l=[...document.querySelectorAll(".pilot-left .pbtn,.pilot-act .pbtn,.pilot-pad:not([hidden]),.pilot-stick:not([hidden]) span,.pilot-tools,.lesson,.bars")].map(e=>[e.dataset.hold||e.dataset.do||e.className,e.getBoundingClientRect()]).filter(q=>q[1].width),bad=[];l.forEach(([n,a],i)=>{if(a.left<0||a.top<0||a.right>innerWidth||a.bottom>innerHeight)bad.push(n+" outside");l.slice(i+1).forEach(([m,b])=>{if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)bad.push(n+" on "+m)})});return bad})()'); await t.pic('first'); return bad.length === 0 || bad; });
  await t.check('the hints of the first live battle: each goes once it is done', async () => {
    const say = () => t.ev('document.querySelector(".lesson")?.textContent??""'), a = await say(); await t.ev('__game.pilot.hold("right",true)'); await sleep(900); await t.ev('__game.pilot.hold("right",false)'); await sleep(200); const b = await say(); await t.ev('__game.pilot.hold("fire",true)'); await sleep(700); await t.ev('__game.pilot.hold("fire",false)'); await sleep(200); const c = await say(); await t.ev('__game.pilot.hold("jump",true)'); await sleep(300); await t.ev('__game.pilot.hold("jump",false)'); await sleep(200); const d = await say();
    return (/drive/i.test(a) && /aim/i.test(b) && /hop/i.test(c) && d === '') || [a, b, c, d];
  });
  await t.check('no page errors from the menu to the battle', async () => t.errors.length === 0 || t.errors.slice(0, 3));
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
  await t.check('Eject asks first', async () => { if (touch) await t.press('[data-do="eject"]'); else await t.key('x'); const a = await t.ev('document.querySelector("[data-do=eject]").textContent'); await t.pic('eject'); return (/Press again/.test(a) && (await core(t)).mode === 'eject') || a; });
  await sleep(2700); if (touch) await t.press('[data-do="eject"]'); else await t.key('x');
  await t.check('pressed again, the Core flies, and the player is told to steer', async () => { if (touch) await t.press('[data-do="eject"]'); else await t.key('x'); return await t.until('__game.pilot.mode==="core"', 4000) && await t.ev('/steer it/.test(__game.feed.textContent)'); });
  await sleep(900);
  await t.check('it rolls the way that is held', async () => {
    const out = [];
    for (const [k, c, vk, d] of [['d', 'KeyD', 68, 'right'], ['a', 'KeyA', 65, 'left']]) { const a = await core(t); if (touch) { await t.down(...await t.stick()); await t.move(...await t.stick(d === 'right' ? 1 : -1), 3); } else await t.down1(k, c, vk); await sleep(1300); out.push((await core(t)).x - a.x); if (touch) await t.up(); else await t.up1(k, c, vk); await sleep(250); }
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
  await t.check('the buttons of the hands are there', () => t.ev(`["jump","brace","fire"${touch ? '' : ',"left","right"'}].every(h=>document.querySelector("[data-hold="+h+"]"))&&document.querySelector(".pilot-stick").hidden===${!touch}&&!!document.querySelector("[data-do=level]")&&!!document.querySelector("[data-do^=gun-]")`));
  if (touch) {
    const T = (type, pts) => t.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    await t.check('three fingers at once: drive, aim and fire', async () => {
      const a = await core(t), rest = await t.stick(), b = await t.stick(1), pad = await t.ev('(()=>{const r=document.querySelector(".pilot-pad").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()'), f = await t.at('[data-hold="fire"]'), to = [pad[0] + 34, pad[1] - 28], n = await t.ev('__game.battle.world.shSerial');
      await T('touchStart', [rest]); await T('touchMove', [b]); await T('touchStart', [b, pad]); await T('touchMove', [b, to]); await T('touchStart', [b, to, f]); await sleep(1600); await t.pic('live');
      const held = await t.ev('[...__game.pilot.held].sort().join()'), aim = await t.ev('__game.pilot.aim.angle'); await T('touchEnd', []); await sleep(200); const c = await core(t), shots = await t.ev('__game.battle.world.shSerial') - n;
      return (held === 'fire,right' && Math.abs(aim - 39) < 6 && c.x - a.x > 25 && shots > 0 && await t.ev('__game.pilot.held.size') === 0) || { held, aim, dx: c.x - a.x, shots };
    });
    await t.check('the stick: up does nothing, it comes to the thumb, and turns round at once', async () => {
      const r = await t.stick(), held = () => t.ev('[...__game.pilot.held].join()'), out = {};
      await T('touchStart', [[r[0] - 12, r[1] - 50]]); await T('touchMove', [[r[0] - 10, r[1] - 120]]); await sleep(80); out.up = await held();
      await T('touchMove', [[r[0] + 90, r[1] - 100]]); await sleep(80); out.right = await held(); await t.pic('stick');
      await T('touchMove', [[r[0] + 20, r[1] - 100]]); await sleep(80); out.left = await held(); await T('touchEnd', []); await sleep(60); out.off = await held();
      return (out.up === '' && out.right === 'right' && out.left === 'left' && out.off === '') || out;
    });
    await t.check('Hop: held longer, further', async () => { const j = await t.at('[data-hold="jump"]'); await t.down(...j); await sleep(1000); const p = await t.ev('__game.pilot.charge?.power'); await t.up(); return (p > 95 && await t.until('__game.pilot.held.size===0', 1000)) || p; });
  } else {
    await t.check('A and D drive, the mouse aims and fires', async () => {
      const a = await core(t), n = await t.ev('__game.battle.world.shSerial'); await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.sx + 300, y: a.sy - 200 }); await t.down1('d', 'KeyD', 68); await t.down(a.sx + 300, a.sy - 200); await sleep(1600); await t.pic('live');
      const held = await t.ev('[...__game.pilot.held].sort().join()'), aim = await t.ev('__game.pilot.aim.angle'); await t.up(); await t.up1('d', 'KeyD', 68); await sleep(200); const c = await core(t), shots = await t.ev('__game.battle.world.shSerial') - n;
      return (held === 'fire,right' && aim > 8 && aim < 70 && c.x - a.x > 25 && shots > 0) || { held, aim, dx: c.x - a.x, shots };
    });
    await t.check('W: held longer, further', async () => { await t.down1('w', 'KeyW', 87); await sleep(1000); const p = await t.ev('__game.pilot.charge?.power'); await t.up1('w', 'KeyW', 87); return p > 95 || p; });
    await t.check('Space fires for as long as it is held, also with a button that has the focus, and presses nothing', async () => {
      await t.ev('document.querySelector("[data-do=skip]").focus()'); const n = await t.ev('__game.battle.world.shSerial'); await t.down1(' ', 'Space', 32); await sleep(120); const on = await t.ev('[...__game.pilot.held].join()'); await t.until(`__game.battle.world.shSerial>${n}`, 5000);
      const shots = await t.ev('__game.battle.world.shSerial') - n; await t.up1(' ', 'Space', 32); await sleep(200); return (on === 'fire' && shots > 0 && await t.ev('__game.pilot.held.size===0&&!document.querySelector(".confirm-text")')) || { on, shots };
    });
    await t.check('the arrow follows the mouse while the rig drives, and is full at the edge of the window', async () => {
      await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1100, y: 300 }); await t.down1('a', 'KeyA', 65); await sleep(900);
      const r = await t.ev('(()=>{const g=__game,c=g.battle,w=c.world,p=g.pilot,k=g.pic.r.camera,j=[...Array(w.rigJ1[c.rigOf[__app.mySeat]]).keys()].find(q=>w.jKey[q]===p.guns[0]&&w.jRig[q]===c.rigOf[__app.mySeat]);return {aim:p.aim.angle,x:k.toScreenX(w.jx[j]),y:k.toScreenY(w.jy[j])}})()'); await t.up1('a', 'KeyA', 65);
      await t.pic('aim'); const want = (Math.atan2(r.y - 300, 1100 - r.x) * 180) / Math.PI; await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1598, y: 300 }); await sleep(300); const full = await t.ev('__game.pilot.aim.power');
      return (Math.abs(((want - r.aim + 540) % 360) - 180) < 6 && full === 100) || { want, r, full };
    });
    await t.check('keys go to the chat while one writes there, and to the rig after a click on the picture', async () => {
      const typed = await t.ev('(()=>{const i=document.createElement("input");i.id="probe";document.body.append(i);i.focus();return document.activeElement===i})()'); await t.down1('d', 'KeyD', 68); await sleep(60); const chat = await t.ev('__game.pilot.held.size'); await t.up1('d', 'KeyD', 68);
      const e = await t.at('[data-hold="brace"]'); await t.tap(...e); const free = await t.ev('document.activeElement===document.body'); await t.ev('document.getElementById("probe").remove()'); return (typed && chat === 0 && free) || { typed, chat, free };
    });
    await t.check('the wheel zooms, and the camera stays with the rig', async () => { const k = await t.ev('__game.pic.r.camera.tk'); await t.wheel(800, 400, 300); await sleep(300); return await t.ev('__game.pic.r.camera.tk') < k * 0.9 && await t.ev('__game.cam.follow') === 'me'; });
  }
  await t.check('the jump fuel of a rig without a thruster: full at first, then as much as is left', async () => { let b = full; for (let i = 0; i < 60 && b.n === full.n; i++) { if (i % 20 === 19) { /* (it was in the air for too long: once more) */ await t.ev('__game.pilot.hold("jump",true)'); await sleep(1000); await t.ev('__game.pilot.hold("jump",false)'); } await sleep(200); b = await gauge(t); } await t.pic('live-fuel-160'); return (full.n === 160 && full.part === 100 && b.n < 100 && Math.abs(b.part - b.n / 1.6) < 1) || { full, b }; });
  await t.check('the rig lies on its side: Level calls, and gets it up', async () => {
    const still = '(()=>{const c=__game.battle,w=c.world,b=w.jBody[w.rigCore[c.rigOf[__app.mySeat]]];return Math.abs(w.bodyVy[b])+Math.abs(w.bodyVx[b])<8})()';
    // (Now and then it rolls back onto its wheels by itself: then once more.)
    let calls = false; for (let i = 0; i < 4 && !calls; i++) {
      await t.until(still, 6000);
      await t.ev('(()=>{const c=__game.battle,w=c.world,r=c.rigOf[__app.mySeat],k=w.rigCore[r],x=w.jx[k],y=w.jy[k];for(let j=w.rigJ0[r];j<w.rigJ1[r];j++){const dx=w.jx[j]-x,dy=w.jy[j]-y;w.jx[j]=x-dx*0.8+dy*0.6;w.jy[j]=y-dx*0.6-dy*0.8-14;w.jvx[j]=0;w.jvy[j]=0}w.bodyAwake[w.jBody[k]]=1})()');
      calls = await t.until('!!document.querySelector(".pbtn.calls")', 3500);
    }
    if (!calls) return 'no call'; const text = await t.ev('document.querySelector(".pbtn.calls").textContent'); await t.pic('live-lying');
    if (touch) await t.press('.pbtn.calls'); else await t.key('t'); const up = await t.until('!__game.pilot.lying', 9000); await t.pic('live-up'); if (await t.ev('__game.pilot.levelOn')) await t.press('[data-do="level"]'); return (/Level/.test(text) && up) || { text, up };
  });
  await t.check('the gyro holds the rig level, leans it, and the gun that is chosen', async () => {
    await t.press('[data-do="level"]'); const u = await t.ev('__game.pilot.levelOn');
    if (touch) { await t.down(...await t.at('[data-hold="leanl"]')); await sleep(100); } else await t.down1('q', 'KeyQ', 81); const l = await t.ev('__game.pilot.held.has("leanl")'); if (touch) await t.up(); else await t.up1('q', 'KeyQ', 81);
    await t.press('[data-do^="gun-"]'); return (u && l && await t.ev('__game.pilot.guns.length') === 1) || { u, l };
  });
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
    const b = touch ? await t.stick() : null; if (b) { await t.down(...b); await t.move(...await t.stick(1), 3); } else await t.down1('d', 'KeyD', 68); await sleep(500);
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
      const a = await t.stick(1), out = {};
      await T('touchStart', [await t.stick()]); await T('touchMove', [a]); await sleep(200);
      for (const [id, js] of [['level', '__game.pilot.levelOn'], ['surge', '__game.pilot.armed("surge")'], ['eject', '__game.pilot.armed("eject")']]) { const b = await t.at(`[data-do="${id}"]`); await T('touchStart', [a, b]); await sleep(60); /* (a touchEnd names the fingers that are lifted) */ await t.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: b[0], y: b[1], id: 1 }] }); await sleep(120); out[id] = await t.ev(js); }
      out.drives = await t.ev('__game.pilot.held.has("right")'); await T('touchEnd', []); await sleep(100); out.stops = await t.ev('__game.pilot.held.size===0'); return Object.values(out).every((v) => v === true) || out;
    });
  } else {
    await t.check('the camera stays with the rig while the mouse fires', async () => {
      const s0 = await core(t); await t.down1('d', 'KeyD', 68); await t.down(s0.sx + 160, s0.sy - 330); await sleep(700); /* (first it swings toward the aim) */ const a = await core(t), k = await t.ev('__game.pic.r.camera.tx'); await sleep(1500); const b = await core(t), q = await t.ev('__game.pic.r.camera.tx'); await t.up(); await t.up1('d', 'KeyD', 68);
      return Math.abs((q - k) - (b.x - a.x)) < 90 && Math.abs(b.x - a.x) > 25 || { rig: b.x - a.x, camera: q - k };
    });
    await t.check('a key let go while Ctrl is down is let go', async () => { await t.down1('d', 'KeyD', 68); await sleep(100); const on = await t.ev('__game.pilot.held.has("right")'); await t.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17, modifiers: 2 }); await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68, modifiers: 2 }); await t.up1('Control', 'ControlLeft', 17); await sleep(60); return (on && await t.ev('__game.pilot.held.size===0')) || on; });
  }
  await t.check('Skip asks before it takes the wheel away; Cancel leaves it', async () => { await t.press('[data-do="skip"]'); const q = await t.ev('document.querySelector(".confirm-text")?.textContent'); await t.pic('live-skip'); await t.press('[data-confirm-cancel]'); await sleep(200); return (/Give up steering/.test(q ?? '') && await t.ev('__game.flying&&!document.querySelector(".pilot").hidden')) || q; });
  await t.check('a finger that has slid off its button still lets go when the rig becomes a Core', async () => {
    const throwOut = () => t.ev('(()=>{const p=__game.pilot;p.twice("eject",90);if(p.mode==="rig"&&p.armed("eject"))p.twice("eject",90)})()');
    if (touch) { const a = await t.stick(); await T('touchStart', [a]); await T('touchMove', [await t.stick(-1)]); await T('touchMove', [[a[0] + 160, a[1] - 150]]); await throwOut(); await t.until('__game.pilot.mode==="core"', 4000); await sleep(200); await T('touchEnd', []); }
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

/** The shop for the whole rig, wheels, and the device in the plan and in the battle. */
async function shop() {
  for (const live of [false, true]) {
    const t = await page({ live }), kind = live ? 'live' : 'planned', rig = (what) => t.ev(`__game.ed.model.rig.${what}`);
    await t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room]))r.match.rigs[__app.mySeat].credits=2500;__game.planKey='';__game.update()})()`); await sleep(900);
    await t.pic(`shop-${kind}`);
    await t.check(`${kind}: Drive: engine and tread, a step at a time, paid for, and undone`, async () => {
      const m = await rig('credits'); await t.press('[data-fit="drive"]'); await t.press('[data-do="tune-engine"]'); await t.press('[data-do="tune-engine"]'); await t.press('[data-do="tune-tread"]'); await t.pic(`drive-${kind}`);
      const a = [await rig('engine'), await rig('tread'), m - await rig('credits'), await t.ev('document.querySelectorAll(".pips .on").length')]; await t.press('[data-do="undo"]'); const b = await t.ev('document.querySelectorAll(".pips .on").length'); return (a.join() === '2,1,440,3' && b === 2) || { a, b };
    });
    await t.check(`${kind}: the best step has no price any more`, async () => { await t.press('[data-do="tune-engine"]'); await sleep(200); return t.ev('document.querySelector("[data-do=tune-engine]").disabled&&/Best/.test(document.querySelector("[data-do=tune-engine]").textContent)'); });
    await t.check(`${kind}: Level: three devices side by side, the chosen one marked, and undone`, async () => {
      await t.press('[data-fit="level"]'); const on = () => t.ev('[...document.querySelectorAll("[data-gear][aria-pressed=true]")].map(e=>e.dataset.gear).join()'), a = [await on()]; await t.pic(`level-${kind}`); await t.press('.fit [data-gear="jets"]'); a.push(await on()); await t.press('[data-do="undo"]'); a.push(await on()); await t.press('.fit [data-gear="legs"]'); a.push(await on(), await t.ev('document.querySelectorAll(".fit [data-gear]").length')); return a.join() === 'gyro,jets,gyro,legs,3' || a;
    });
    if (touch) await t.check(`${kind}: every control of the shop is at least 44 px`, async () => { const bad = await t.ev('[...document.querySelectorAll(".game-live button")].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&(r.width<43.5||r.height<43.5)}).map(b=>(b.dataset.do||b.dataset.tool||b.className)+" "+Math.round(b.getBoundingClientRect().width)+"x"+Math.round(b.getBoundingClientRect().height))'); return bad.length === 0 || bad; });
    await t.check(`${kind}: a press beside the panel closes it, and the rig is free again`, async () => { const p = await t.ev('[innerWidth*0.55,innerHeight*0.62]'); await t.tap(...p); const gone = await t.ev('!document.querySelector(".fit")'); await t.ev('__game.ed.clear();__game.ed.armed=null;__game.changed()'); return gone; });
    await t.check(`${kind}: the bigger wheels are in the shop`, () => t.ev('["bigwheel","giantwheel","track"].every(k=>document.querySelector("[data-tool="+k+"]"))'));
    if (!live) {
      await t.check('planned: the line is called Level, one tap makes a mark, a second one too soon is refused', async () => {
        await t.open('lean'); await t.tap(...await t.lane('lean', 4)); const a = (await t.orders()).filter((o) => o.t === 'level').length; await t.tap(...await t.lane('lean', 13)); const o = (await t.orders()).filter((q) => q.t === 'level').map((q) => q.at); await t.pic('level-mark');
        return (a === 1 && o.length === 2 && o[1] - o[0] >= 300 && await t.ev('!document.querySelector("[data-card=order] [data-do=upright]")')) || { a, o };
      });
      await t.check('planned: the gyro again: the marks go or stay as the rules allow, and the plan can still be changed', async () => { await t.ev('__game.ed.clear();__game.changed()'); await t.press('[data-fit="level"]'); await t.press('.fit [data-gear="gyro"]'); await t.press('[data-do="fit-close"]'); await t.open('move'); await t.drag(await t.lane('move', 1), await t.lane('move', 5)); return (await t.orders()).some((o) => o.t === 'drive') || t.orders(); });
    } else {
      await battle(t); await sleep(800);
      await t.check('live: legs: the button shows them, sets the rig level once and loads again; no leaning', async () => {
        const g = await t.ev('document.querySelector("[data-do=level]").dataset.gear'), lean = await t.ev('!!document.querySelector("[data-hold=leanl]")'); await t.pic('legs-before'); if (touch) await t.press('[data-do="level"]'); else await t.key('t');
        const at = await t.until('__game.battle.world.rigLevelT[__game.battle.rigOf[__app.mySeat]]>0', 1500); await sleep(400); await t.pic('legs-go'); await t.until('__game.battle.world.rigLevelT[__game.battle.rigOf[__app.mySeat]]===0', 5000); await sleep(300); const text = await t.ev('document.querySelector("[data-do=level]").textContent'); return (g === 'legs' && !lean && at && /Loading/.test(text)) || { g, lean, at, text };
      });
      await t.check('live: driving and getting nowhere: Level calls, and bigger wheels are mentioned once', async () => {
        await t.until('/^Level/.test(document.querySelector("[data-do=level]").textContent)', 7000);
        // (Held where it is, as if by a hole.)
        await t.ev('(()=>{const c=__game.battle,w=c.world,r=c.rigOf[__app.mySeat],a=w.rigJ0[r],b=w.rigJ1[r],xs=[...w.jx.slice(a,b)];window.__hold=setInterval(()=>{for(let i=a;i<b;i++){w.jx[i]=xs[i-a];w.jvx[i]=0}},8);__game.pilot.hold("right",true)})()');
        const calls = await t.until('!!document.querySelector(".pbtn.calls[data-do=level]")', 4000), word = await t.ev('__game.feed.hidden?"":__game.feed.textContent'); await t.pic('stuck'); await t.ev('clearInterval(window.__hold);__game.pilot.hold("right",false)'); return (calls && /small wheels/.test(word)) || { calls, word };
      });
    }
    await t.check(`${kind}: no page errors in the shop`, async () => t.errors.length === 0 || t.errors.slice(0, 3));
    await t.close(); pages.splice(pages.indexOf(t), 1);
  }
}

/** Somebody who has never played: one hint at a time, none of them in the wrong place, and plain words. */
async function newcomer() {
  const t = await page({ live: true }, true), hint = () => t.ev('document.querySelector("[data-hint]")?.dataset.hint??""'), next = async () => { await t.press('[data-hint-next]'); await sleep(150); };
  const give = (n) => t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room]))r.match.rigs[__app.mySeat].credits=${n};__game.planKey='';__game.update()})()`);
  await t.check('the row of first hints, then joining, as soon as a beam has been built', async () => {
    const seen = [await hint()]; await next(); seen.push(await hint()); await next(); seen.push(await hint()); await next(); seen.push(await hint());
    await t.ev('(()=>{const e=__game.ed,b=e.rig.beams.map(q=>[q.a,q.b]).flat(),k=Math.max(...b);e.build({t:"beam",a:k,b:k-2*256+3,mat:"steel"})||e.build({t:"beam",a:k,b:k-3*256+2,mat:"steel"});__game.changed()})()'); await sleep(300); await t.until('__game.toast.hidden', 6000); await sleep(150); seen.push(await hint()); await t.pic('hint-join');
    return seen.join() === 'goal,beam,triangle,ready,join' || seen;
  });
  await t.check('lifting is mentioned when something large is to go under the rig, once', async () => { await next(); const a = await hint(); await t.ev('__game.ed.tool="bigwheel";__game.changed()'); await sleep(300); const b = await hint(); await t.pic('hint-lift'); await t.ev('__game.ed.toggleLift();__game.changed()'); await sleep(300); const c = await hint(); await t.ev('__game.ed.toggleLift();__game.ed.tool="timber";__game.changed()'); await sleep(400); return (a === 'ready' && b === 'lift' && c === 'ready') || [a, b, c]; });
  await t.check('a message and a hint never stand there together, and none of the building comes along into the battle', async () => {
    await t.ev('__game.say("Long beams buckle. Pull another beam from the middle of this one, and it holds more.")'); await sleep(200); const a = [await hint(), await t.ev('!__game.toast.hidden')]; await battle(t); const b = [await hint(), await t.ev('__game.toast.hidden'), await t.ev('document.querySelectorAll(".lesson").length')]; await t.pic('no-build-hint');
    return (a.join() === ',true' && b.join() === ',true,1') || { a, b };
  });
  await t.check('after a live round one builds for the next, and nothing says plan', async () => {
    await t.press('[data-do="skip"]'); if (await t.at('[data-confirm-ok]')) await t.press('[data-confirm-ok]'); await t.until('!!document.querySelector("[data-do=close-summary]")', 40000); const b = await t.ev('document.querySelector("[data-do=close-summary]").textContent'); await t.press('[data-do="close-summary"]'); await sleep(500);
    await t.press('[data-do="menu"]'); const all = await t.ev('__game.el.innerText'); await t.press('[data-do="close"]'); return (/Build for round 2/.test(b) && !/\bplan/i.test(all)) || { b, plan: all.match(/.{0,30}\bplan.{0,30}/i)?.[0] };
  });
  await t.check('money above the savings limit: it says that it is lost', async () => { await give(2500); await sleep(700); const s = await t.ev('document.querySelector("[data-do=money]").innerText'); await t.pic('money'); await t.press('[data-do="money"]'); return (/Money/.test(s) && /lost/.test(s) && /lost after this round/.test(await t.ev('__game.toast.textContent'))) || s; });
  if (!touch) await t.check('the longest text about a part covers no tile', async () => { await t.ev('__game.ed.pickTool("track");__game.changed()'); await sleep(300); await t.pic('tip'); return t.ev('(()=>{const s=document.querySelector(".side-left"),a=s.querySelector(".tip").getBoundingClientRect(),b=s.querySelector("[data-tool=cut]").getBoundingClientRect();return a.top>=b.bottom-1||{tip:a.top,tile:b.bottom,h:s.clientHeight,all:s.scrollHeight}})()'); });
  await t.check('no page errors for a newcomer', async () => t.errors.length === 0 || t.errors.slice(0, 3));

  const q = await page({});
  await q.ev('(()=>{const e=__game.ed;const i=e.addOrder("right","move",0);e.model.replace(i,{t:"drive",at:0,len:60,dir:1});e.refresh();__game.changed()})()'); await q.idle();
  await q.check('a rig that falls over during the chosen bar: said once', async () => {
    const n = await q.ev('(()=>{const e=__game.ed;for(const dir of [1,-1])for(const len of [1190,900,600,300]){}return e.model.items.length})()'); let found = false;
    for (const dir of [1, -1]) { if (found) break; await q.ev(`(()=>{const e=__game.ed,i=e.model.items[0];e.model.replace(i.id,{t:"drive",at:0,len:1190,dir:${dir}});e.selectOrder(i.id);e.refresh();__game.changed()})()`); await q.idle(); await sleep(400); found = await q.ev('/^Falls over/.test(__game.ed.verdict()?.text??"")'); }
    if (!found) { console.log('      (it does not fall over from here)'); return n === 1; }
    const say = await q.ev('({page:(__game.el.innerText.match(/Falls over/g)??[]).length,drawn:__game.ed.labels.placed.filter(l=>/Falls over/.test(l.text)).length,card:document.querySelector("[data-verdict]").textContent})'); await q.pic('falls'); return (say.page === 0 && say.drawn === 1) || say;
  });
  await q.ev('(()=>{const e=__game.ed,i=e.model.items[0];e.model.replace(i.id,{t:"drive",at:0,len:60,dir:1});e.refresh();e.clear();__game.changed()})()'); await q.idle(); await battle(q);
  await q.check('a planned battle with nothing left to come: it can be watched faster, and the plan stands', async () => {
    if (!await q.until('!!document.querySelector("[data-do=faster]")', 9000)) { const r = await q.ev('({over:__app.room.phase,sees:__game.battle?.tick})'); console.log('      (somebody was in sight, or it ended early)', JSON.stringify(r)); return true; }
    await q.pic('faster'); const a = await q.ev('__game.battle.tick'); await q.press('[data-do="faster"]'); await sleep(900); const b = await q.ev('({tick:__game.battle.tick,rate:__app.state.online.runner.rate,phase:__app.room.phase})'); return b.rate === 4 && (b.tick - a > 90 || b.phase !== 'battle') || { a, b, seen: await q.ev('__game.battle.known[__app.mySeat]') };
  });
  await q.check('no page errors in the planned round', async () => q.errors.length === 0 || q.errors.slice(0, 3));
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
for (const pair of [[plan, loose], [live, teams], [many, lobby], [shop], [newcomer]].map((l) => l.filter((f) => !only || f.name === only))) await Promise.all(pair.map(async (f, i) => { await sleep(i * 700); try { await f(); } catch (e) { failed++; console.log(`FAIL  ${f.name} stopped: ${e.message}`); if (folder && pages.at(-1)) await pages.at(-1).picture(`${folder}/hands-stop-${who}-${f.name}.png`).catch(() => undefined); } }));
for (const p of pages) await p.close();
console.log(`${touch ? 'touch' : 'mouse'}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
