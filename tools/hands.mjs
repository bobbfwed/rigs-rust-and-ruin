// The new ways of the hands, on the running page with real mouse or touch input: the playhead of the timeline, a picture
// that stays where the player put it, Eject and steering the Core, live rounds, flying, teams.
//   node tools/hands.mjs [mouse|touch] [http://localhost:5173/] [--gpu] [--picture=<folder>] [--size=844x390] [--only=plan|loose|live|ring|firing|teams|many|lobby|shop|fly|newcomer] [--slow] (a phone four times slower)
import { enterName, fingers, openPage, sleep, startSolo } from './page.mjs';

const args = process.argv.slice(2), touch = args.includes('touch'), folder = args.find((a) => a.startsWith('--picture='))?.slice(10);
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/', who = touch ? 'phone' : 'desk';
const [WIDE, HIGH] = (args.find((a) => a.startsWith('--size='))?.slice(7) ?? (touch ? '844x390' : '1600x900')).split('x').map(Number);
let failed = 0, passed = 0;
const pages = [];
async function page(settings, hints = false) {
  const t = await openPage({ url: `${base}?t=local&debug`, touch, width: WIDE, height: HIGH });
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
  t.pic = (n) => (folder ? t.picture(`${folder}/${who}-109-${n}.png`) : null);
  /** The driving stick: its middle, and pulled to one side (1 right, -1 left). */
  t.stick = async (side = 0) => { const p = await t.ev('(()=>{const r=document.querySelector(".pilot-stick:not([hidden]) span").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()'); return [p[0] + side * 34, p[1]]; };
  t.open = async (id) => { if (touch) { await t.press(`[data-lane-tab="${id}"]`); await sleep(250); } };
  t.lane = (id, s) => t.ev(`(()=>{const e=document.querySelector('[data-lane="${id}"]');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+12+(r.width-24)*${s}/20,r.y+r.height/2]})()`);
  t.cam = () => t.ev('(()=>{const c=__game.pic.r.camera;return [c.tx,c.ty,c.tk].map(v=>+v.toFixed(2)).join()})()');
  t.orders = () => t.ev('__game.ed.model.items.map(i=>i.o)');
  // (The picture glides to where it wants to be, slowly without a graphics card: a place on the screen counts only once it rests.)
  t.rest = () => t.until('(()=>{const c=__game.pic.r.camera;return Math.abs(c.x-c.tx)*c.k<1&&Math.abs(c.y-c.ty)*c.k<1&&Math.abs(c.k/c.tk-1)<0.002})()', 10000);
  t.idle = async () => await t.until('!__game.ed.thinking&&!__game.ed.finding', 20000) && t.rest();
  t.down1 = (key, code, vk) => t.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk });
  t.up1 = (key, code, vk) => t.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
  return t;
}

/** From the menu with nothing set: the lobby offers both kinds of battle, live is on, and the match says which it is. */
async function lobby() {
  const w = touch ? 667 : 1366, hh = touch ? 375 : 720, t = await openPage({ url: `${base}?t=local&debug`, touch, width: w, height: hh });
  pages.push(t); add(t);
  await t.until('!!window.__app && !!document.querySelector("[data-menu=solo]")', 30000); await t.ev('localStorage.setItem("rrr.hints","1");localStorage.setItem("rrr.tips","flag,join,lift")'); await enterName(t, 'Wren'); await t.press('[data-menu="solo"]'); await t.until('__app.screen==="lobby"&&__app.room.seats.some(s=>s.kind==="bot")', 15000); await sleep(500);
  const kind = '[...document.querySelectorAll(".settings > :first-child button")]', on = () => t.ev(`${kind}.map(b=>b.getAttribute("aria-pressed")).join()`), hit = async (i) => { const p = await t.ev(`(()=>{const r=${kind}[${i}].getBoundingClientRect();return [r.x+r.width/2,r.y+Math.min(40,r.height/2)]})()`); await t.tap(...p); await sleep(300); };
  await t.check('the first setting is the kind of battle, live is on, and both can be seen at once', async () => { const r = await t.ev(`${kind}.map(b=>{const r=b.getBoundingClientRect(),q=document.elementFromPoint(r.x+r.width/2,r.y+r.height*0.7);return [b.textContent,b.contains(q),r.height>=44]})`); return (await t.ev('__app.room.settings.live') === true && await on() === 'true,false' && r.length === 2 && /Live battle/.test(r[0][0]) && /Planned battle/.test(r[1][0]) && r.every((q) => q[1] && q[2])) || r; });
  await t.pic('lobby');
  await t.check('planned and live again, by pressing them', async () => { await hit(1); const a = [await on(), await t.ev('__app.room.settings.live')]; await hit(0); return (a.join() === 'false,true,false' && await on() === 'true,false' && await t.ev('__app.room.settings.live')) || a; });
  const s = await t.ev('(()=>{const b=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Start").getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()'); await t.tap(...s); await t.until('!!window.__game?.ed', 20000); await sleep(900);
  await t.check('while building, the round says that it is live', () => t.ev('/live/.test(document.querySelector("[data-kind=live]")?.textContent??"")&&!!__app.room.match.live'));
  await battle(t); await t.until('!!document.querySelector(".lesson")', 4000);
  await t.check('no button of the hands lies over another or outside the window', async () => { const bad = await t.ev('(()=>{const l=[...document.querySelectorAll(".pilot-left .pbtn,.pilot-act .pbtn,.pilot-rim,.pilot-pad:not([hidden]),.pilot-stick:not([hidden]) span,.pilot-tools,.lesson,.bars")].map(e=>[e.dataset.hold||e.dataset.do||e.className,e.getBoundingClientRect()]).filter(q=>q[1].width),bad=[];l.forEach(([n,a],i)=>{if(a.left<0||a.top<0||a.right>innerWidth||a.bottom>innerHeight)bad.push(n+" outside");l.slice(i+1).forEach(([m,b])=>{if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)bad.push(n+" on "+m)})});return bad})()'); await t.pic('first'); return bad.length === 0 || bad; });
  await t.check('the hints of the first live battle: each goes once it is done', async () => {
    const say = () => t.ev('document.querySelector(".lesson")?.textContent??""'), a = await say(); await t.ev('__game.pilot.hold("right",true)'); await sleep(900); await t.ev('__game.pilot.hold("right",false)'); await sleep(200); const b = await say(); await t.ev('__game.pilot.hold("fire",true)'); await sleep(700); await t.ev('__game.pilot.hold("fire",false)'); await sleep(200); const c = await say(); await t.ev('__game.pilot.hold("jump",true)'); await sleep(300); await t.ev('__game.pilot.hold("jump",false)'); await sleep(200); const d = await say();
    return (/drive/i.test(a) && /aim/i.test(b) && /hop/i.test(c) && d === '') || [a, b, c, d];
  });
  await t.check('no page errors from the menu to the battle', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** A planned round with a place to go to, and a bar of Brace; both as the page itself makes them. */
const planned = async (t, brace) => {
  // (From some starts there is no way to the one side: then to the other.)
  for (const far of [260, -260, 140, -140]) { await t.ev(`(()=>{const e=__game.ed,m=e.model;m.setStops([m.stop({x:e.rig.x+${far},y:e.rig.y,wait:0})]);e.refresh();__game.changed()})()`); await t.idle(); if (await t.ev('__game.ed.model.moves.length>0&&!__game.ed.stops.way.missed')) break; }
  await t.ev(`(()=>{const e=__game.ed,m=e.model;const i=e.addOrder("brace","brace",${brace[0]});m.replace(i,{t:"brace",at:${brace[0]},len:${brace[1]}});e.refresh();e.clear();__game.changed()})()`);
  await t.idle();
};

/** Planning: rows, playhead, camera. (Clicking where to go: controls.mjs.) */
async function plan() {
  const t = await page({});
  await t.check('Route and Brace have rows of their own, and nothing else is set for moving', () => t.ev(`['route','brace','core'].every(l=>document.querySelector('[data-lane-${touch ? 'tab' : 'label'}="'+l+'"]'))&&!['move','hop','lean'].some(l=>document.querySelector('[data-lane="'+l+'"],[data-lane-tab="'+l+'"]'))`));
  await planned(t, [720, 120]); await t.pic('rows');
  const ruler = await t.ev('(()=>{const r=document.querySelector("[data-ruler]").getBoundingClientRect();return [r.x+12,r.y+r.height/2,r.width-24]})()'), at = (s) => [ruler[0] + (ruler[2] * s) / 20, ruler[1]];
  const place = () => t.ev('(()=>{const g=__game,w=g.pic.world;return Math.round(w.jx[w.rigCore[0]])})()');
  await t.check('drag the playhead: the picture shows the rig at that second, forwards and backwards', async () => {
    await t.down(...at(0.1)); await t.move(...at(11), 10); await sleep(250); const a = await place(), h = await t.ev('__game.ed.head.at'), real = await t.ev('Math.round(__game.ed.track.place(null,__game.ed.head.at).x)'); await t.move(...at(0.8), 10); await sleep(250); const b = await place(); await t.up();
    return (Math.abs(h - 660) < 25 && Math.abs(a - real) < 3 && (a !== b || !await t.ev('__game.ed.model.moves.length'))) || { a, b, h, real };
  });
  await t.check('the plan can be changed with the playhead in the middle, and it stays there', async () => { const h = await t.ev('__game.ed.head.at'); await t.open('brace'); await t.drag(await t.lane('brace', 13.9), await t.lane('brace', 17)); await t.idle(); await sleep(200); const o = (await t.orders()).find((q) => q.t === 'brace'); return (o.len > 260 && await t.ev('__game.ed.head.at') === h && !await t.ev('__game.ed.film.old')) || o; });
  await t.check('the button for the speed goes 1x, 2x, 4x', async () => { const l = []; for (let i = 0; i < 3; i++) { await t.press('[data-do="speed"]'); l.push(await t.ev('document.querySelector("[data-do=speed]").textContent')); } return l.join() === '2x,4x,1x' || l; });
  await t.check('play, four times as fast', async () => { await t.press('[data-do="speed"]'); await t.press('[data-do="speed"]'); await t.ev('__game.ed.head.toStart()'); await t.press('[data-do="play"]'); await sleep(1200); const h = await t.ev('__game.ed.head.at'); await t.pic('play'); await t.press('[data-do="play"]'); await t.press('[data-do="speed"]'); return h > 200 || h; });
  await t.check('playing changes nothing: the plan is as before', async () => { const all = () => t.ev('JSON.stringify(__game.ed.model.plan())'), a = await all(); await t.press('[data-do="play"]'); await sleep(500); await t.press('[data-do="play"]'); return await all() === a; });
  // How the picture keeps up while the finger goes to and fro.
  await t.ev('(()=>{window.__f=[];let l=performance.now();const s=n=>{__f.push(n-l);l=n;requestAnimationFrame(s)};requestAnimationFrame(s)})()');
  await t.down(...at(2)); for (let i = 0; i < 6; i++) await t.move(...at(i % 2 ? 2 : 17), 14); await t.up();
  const f = await t.ev('__f.sort((a,b)=>a-b)');
  console.log(`      (dragging the playhead: a picture every ${f[f.length >> 1].toFixed(0)} ms, 95% within ${f[Math.floor(f.length * 0.95)].toFixed(0)}, worst ${f.at(-1).toFixed(0)}; the film takes ${await t.ev('Math.round(__game.ed.film.film.size/1024)')} kB)`);
  await t.check('a tap on the rig later in the plan goes back to the start, to build', async () => { await t.ev('__game.ed.clear();__game.ed.head.put(300);__game.ed.owned=false;__game.ed.showRig();__game.changed()'); await sleep(300); await t.rest(); const p = await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera,q=e.placeOf(null);return [c.toScreenX(q.x-e.body().wide*0.7),c.toScreenY(q.y-e.body().wide*0.4)]})()'); /* (Beside its middle: there may stand the flag it has come to.) */ await t.tap(...p); return await t.ev('__game.ed.head.at') === 0; });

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
  await t.open('brace'); await step('moving a bar', async () => t.drag(await t.lane('brace', 14), await t.lane('brace', 12.5)));
  await step('stretching a bar', async () => { const o = (await t.orders()).find((q) => q.t === 'brace'), e = (o.at + o.len) / 60 - 0.06; await t.drag(await t.lane('brace', e), await t.lane('brace', e - 2)); });
  await t.open(`p${gun}`); await step('adding a shot', async () => t.tap(...await t.lane(`p${gun}`, 9))); await step('changing its angle', () => t.press('[data-do="angle+"]')); await step('deleting it', () => t.press('.card [data-do="remove"]'));
  await step('undo', () => t.press('[data-do="undo"]'));
  await t.check('nothing on the timeline moves or zooms the picture the player has set', async () => moved.length === 0 || moved);
  await t.check('what is chosen lies outside the picture: a button at the edge shows it', async () => {
    await t.ev('(()=>{const e=__game.ed;e.head.toStart();const g=e.rig.parts.find(p=>p.kind==="cannon");const c=__game.pic.r.camera;c.lookAt(c.tx+4000,c.ty);c.snap();e.pickPart(g.at);__game.changed()})()'); await sleep(500); const b = await t.cam();
    const text = await t.ev('document.querySelector("[data-do=show-it]")?.textContent'); await t.press('[data-do="show-it"]'); let c = b; for (let i = 0; i < 20 && c === b; i++) { await sleep(200); c = await t.cam(); } return (/Show the gun/.test(text ?? '') && c !== b) || text;
  });
  await t.check('a plan that plays out of the picture: the picture stays, until Follow the rig is pressed, and then until it is moved', async () => {
    const out = {}, seen = () => t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera,p=e.placeOf(null),x=c.toScreenX(p.x),y=c.toScreenY(p.y);return x>__game.pads.l&&x<innerWidth-__game.pads.r&&y>0&&y<innerHeight-__game.pads.b})()');
    await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera;e.clear();e.head.toStart();e.panned();c.lookAt(e.rig.x+4000,e.rig.y,1.5);c.snap();__game.changed()})()'); await sleep(200); const a = await t.cam();
    await t.press('[data-do="play"]'); await sleep(700); out.stays = await t.cam() === a; out.text = await t.ev('document.querySelector("[data-do=show-it]")?.textContent'); await t.pic('follow-button');
    await t.press('[data-do="show-it"]'); await sleep(2200); out.sees = await seen(); out.plays = await t.ev('__game.ed.head.playing'); await t.pic('follow');
    const [x, y] = await t.ev('(()=>{for(let y=90;y<innerHeight-__game.pads.b-60;y+=20)for(let x=__game.pads.l+60;x<innerWidth-__game.pads.r-160;x+=30)if([[0,0],[80,0]].every(([a,b])=>document.elementFromPoint(x+a,y+b)?.classList.contains("world")))return [x,y];return [innerWidth/2,120]})()'); await t.drag([x, y], [x + 70, y + 6]); const b = await t.cam(); await sleep(900); out.free = await t.cam() === b;
    if (await t.ev('__game.ed.head.playing')) await t.press('[data-do="play"]'); await t.ev('__game.ed.head.toStart();__game.changed()');
    return (out.stays && /Follow the rig/.test(out.text ?? '') && out.sees && out.plays && out.free) || out;
  });
  await t.check('the cross where a shot comes down can be pulled, and the picture stays', async () => {
    await t.ev('(()=>{const e=__game.ed,g=e.rig.parts.find(p=>p.kind==="cannon");e.model.setItems([]);const i=e.addOrder("fire","p"+g.at,60);e.selectOrder(i);e.changeOrder({angle:g.facing>90?125:55,power:45});e.refresh();e.owned=false;e.showAim();__game.changed()})()'); await t.idle(); await sleep(400); await t.rest();
    const cross = () => t.ev('(()=>{const e=__game.ed,t=e.aimTarget(),c=t&&e.crossAt(t);return c&&[c.x,c.y]})()');
    // (Where neither a panel nor the card of the shot lies over it, as a player would move the picture.)
    await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera,q=e.crossAt(e.aimTarget()),v=e.host.view();e.owned=true;if(q)c.lookAt(c.tx+(q.x-(v.l+innerWidth-v.r)/2)/c.k,c.ty+(q.y-innerHeight*(innerHeight<520?0.35:0.4))/c.k);c.snap();__game.changed()})()'); await sleep(300);
    const a = await cross(), o = await t.ev('({...__game.ed.item.o})'); if (!a) return 'no cross'; const free = await t.ev(`document.elementFromPoint(${a[0]},${a[1]})?.className`); const cam = await t.cam(), d = (await t.ev('Math.sign(__game.pic.r.camera.toScreenX(__game.ed.rig.x)-(__game.ed.crossAt(__game.ed.aimTarget())?.x??0))')) * 60;
    await t.down(...a); await t.move(a[0] + d, a[1], 10); await sleep(80); const b = await cross(); await t.pic('cross'); await t.up(); const n = await t.ev('({...__game.ed.item.o})');
    return ((n.angle !== o.angle || n.power !== o.power) && b && Math.abs(b[0] - a[0] - d) < 35 && await t.cam() === cam) || { a, b, d, o, n, free };
  });
  await t.check('right after the first flag it says that the rig can wait there, once', async () => {
    await t.ev('(()=>{const e=__game.ed;__game.hints.told.delete("flag");e.clear();e.model.setItems([]);e.model.setStops([]);e.refresh();e.owned=false;e.showRoute();__game.toast.hidden=true;__game.changed()})()'); await sleep(500); await t.rest(); const hint = () => t.ev('document.querySelector("[data-hint]")?.dataset.hint??""'), out = [await hint()];
    // (A flag that is not reached has something else to say.)
    for (const far of [260, -260, 140, -140]) { await t.ev(`(()=>{const e=__game.ed,m=e.model;m.setStops([m.stop({x:e.rig.x+${far},y:e.rig.y,wait:0})]);e.refresh();__game.changed()})()`); await t.idle(); if (await t.ev('!__game.ed.stops.way.missed')) break; } await sleep(300); out.push(await hint()); await t.pic('flag-hint');
    const f = await t.ev('(()=>{const e=__game.ed,q=e.stops.spot(e.model.stops[0]);return [q.x,q.y]})()'); await t.tap(...f); out.push(await t.ev('document.querySelector(".card")?.dataset.card??""')); await t.ev('__game.ed.clear();__game.changed()'); await sleep(300); out.push(await hint());
    return out.join() === ',flag,stop,' || out;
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
  await planned(t, [0, 1190]); await t.press('[data-do="ready"]');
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
  await t.check('it jumps, held it jumps again as soon as it is down, and its button stays where it is and never says wait', async () => {
    const jumps = () => t.ev('(()=>{const c=__game.battle;return 0-c.world.rigFuel[c.rigOf[__app.mySeat]]})()'), where = () => t.ev('(()=>{const b=document.querySelector("[data-hold=jump]"),r=b.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join()+" "+b.querySelector("small").textContent})()');
    const n = await jumps(), a = await where(), seen = new Set([a]); if (touch) await t.down(...await t.at('[data-hold="jump"]')); else await t.down1(' ', 'Space', 32);
    let dim = false, more = 0; for (let k = 0; k < 60 && more < 3; k++) { await sleep(120); seen.add(await where()); dim ||= await t.ev('!!document.querySelector("[data-hold=jump].wait")'); more = await jumps() - n; if (k === 5) await t.pic('jump'); }
    if (touch) await t.up(); else await t.up1(' ', 'Space', 32); await sleep(700); const then = await jumps(); await sleep(2600);
    return (more >= 3 && dim && seen.size === 1 && /Jump/.test(a) && await jumps() === then && await t.ev('__game.pilot.held.size===0')) || { more, dim, seen: [...seen], then, now: await jumps(), mode: (await core(t)).mode };
  });
  await t.check('the camera is with the Core, and no button lies over it', async () => { await sleep(500); const c = await core(t); return t.ev(`![...document.querySelectorAll('.pbtn,.hud-top>*:not(.gap)')].some(b=>{const r=b.getBoundingClientRect();return r.width&&${c.sx}>r.left-10&&${c.sx}<r.right+10&&${c.sy}>r.top-10&&${c.sy}<r.bottom+10})&&${c.sx}>40&&${c.sx}<innerWidth-40&&${c.sy}>20&&${c.sy}<innerHeight-20`); });
  await t.check('the strip of the plan is gone with the rig, and nothing lies over the state of the Core', () => t.ev('(()=>{const q=[...document.querySelectorAll(".pbar")].find(e=>/Core/.test(e.textContent)),r=q.getBoundingClientRect();return document.querySelector(".strip").hidden&&document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2).length>0&&![...document.querySelectorAll(".pbtn,.feed:not([hidden]),.say:not([hidden]),.toast:not([hidden])")].some(e=>{const b=e.getBoundingClientRect();return b.width&&b.left<r.right&&b.right>r.left&&b.top<r.bottom&&b.bottom>r.top})})()'));
  await t.pic('core');
  await t.check('no page errors while steering', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** The gauge of the jump fuel: full with a full tank, and after a hop as long as the share that is left. */
const gauge = (t) => t.ev('(()=>{const e=document.querySelector(".pbar.fuel");return {n:Number(e.dataset.fuel),part:parseFloat(e.style.getPropertyValue("--part")),low:e.classList.contains("low")}})()');
async function fuelGauge(t, tank) {
  const a = await gauge(t); await t.ev('__game.pilot.hold("jump",true)'); await sleep(1000); await t.ev('__game.pilot.hold("jump",false)'); let b = a; for (let i = 0; i < 20 && b.n === a.n; i++) { await sleep(200); b = await gauge(t); }
  if (folder) await t.pic(`live-fuel-${tank}`);
  return (a.n === tank && a.part === 100 && !a.low && b.n >= tank - 100 && b.n < tank - 80 && Math.abs(b.part - (100 * b.n) / tank) < 1) || { a, b };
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
    const r = await t.ev('(()=>{const all=[".lesson",".toast",".say",".feed",".hud-top > :not(.gap)",".pilot-tools",".bars"].flatMap(s=>[...document.querySelectorAll(s)].map(e=>[s,e])).filter(q=>!q[1].hidden&&getComputedStyle(q[1]).visibility!=="hidden").map(([s,e])=>[s,e.getBoundingClientRect()]).filter(q=>q[1].width);const hit=[];for(const a of all)for(const b of all)if(a[0]<b[0]&&a[1].left<b[1].right&&a[1].right>b[1].left&&a[1].top<b[1].bottom-1&&a[1].bottom>b[1].top+1)hit.push(a[0]+" "+b[0]);return {seen:all.map(q=>q[0]),hit}})()');
    await t.pic('live-hint'); return (r.seen.includes('.lesson') && r.seen.includes('.say') && r.seen.includes('.toast') && r.seen.includes('.feed') && r.hit.length === 0) || r;
  });
  const full = await gauge(t);
  await t.check('the buttons of the hands are there', () => t.ev(`["jump","brace","fire"${touch ? '' : ',"left","right"'}].every(h=>document.querySelector("[data-hold="+h+"]"))&&document.querySelector(".pilot-stick").hidden===${!touch}&&!!document.querySelector("[data-do=level]")&&document.querySelector("[data-do=auto]").getAttribute("aria-pressed")==="true"&&!document.querySelector("[data-do=all-guns]")`));
  if (touch) {
    const T = (type, pts) => t.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    await t.check('three fingers at once: drive, aim and fire', async () => {
      const a = await core(t), rest = await t.stick(), b = await t.stick(1), pad = await t.ev('(()=>{const r=document.querySelector(".pilot-pad").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()'), f = await t.at('[data-hold="fire"]'), to = [pad[0] + 34, pad[1] - 28], n = await t.ev('__game.battle.world.shSerial');
      await T('touchStart', [rest]); await T('touchMove', [b]); await T('touchStart', [b, pad]); await T('touchMove', [b, to]); await T('touchStart', [b, to, f]); await sleep(1600); await t.pic('live');
      const held = await t.ev('[...__game.pilot.held].sort().join()'), aim = await t.ev('__game.pilot.aim.angle'); await T('touchEnd', []); await sleep(200); const c = await core(t), shots = await t.ev('__game.battle.world.shSerial') - n;
      return (held === 'fire,right' && Math.abs(aim - 39) < 6 && c.x - a.x > 25 && shots > 0 && await t.ev('__game.pilot.held.size') === 0) || { held, aim, dx: c.x - a.x, shots };
    });
    await t.check('the stick: up does nothing, it stays where it is, and turns round over its middle', async () => {
      const r = await t.stick(), held = () => t.ev('[...__game.pilot.held].join()'), out = {};
      await T('touchStart', [[r[0] - 12, r[1] - 50]]); await T('touchMove', [[r[0] - 10, r[1] - 120]]); await sleep(80); out.up = await held();
      await T('touchMove', [[r[0] + 90, r[1] - 100]]); await sleep(80); out.right = await held(); out.still = (await t.stick()).join() === r.join(); await t.pic('stick');
      await T('touchMove', [[r[0] - 30, r[1] - 100]]); await sleep(80); out.left = await held(); await T('touchEnd', []); await sleep(60); out.off = await held();
      return (out.up === '' && out.right === 'right' && out.left === 'left' && out.off === '' && out.still) || out;
    });
    await t.check('no control moves, whatever its words say and wherever the thumb goes', async () => {
      const where = () => t.ev('Object.fromEntries([...document.querySelectorAll(".pilot-stick span,.pilot-pad,.pilot-rim,.pilot [data-hold],.pilot [data-do]:not(.pilot-stick):not(.pilot-pad)")].map(e=>{const r=e.getBoundingClientRect();return [e.dataset.hold??e.dataset.do??e.parentElement.dataset.do??e.className,[r.x,r.y,r.width,r.height].map(Math.round).join(" ")]}))');
      const first = await where(), moved = {}, r = await t.stick(), look = async (when) => { const now = await where(); for (const k of Object.keys(first)) if (now[k] !== first[k]) moved[`${k}, ${when}`] = `${first[k]} -> ${now[k]}`; };
      await T('touchStart', [[r[0] + 20, r[1] - 25]]); await T('touchMove', [[r[0] + 120, r[1] - 110]]); await sleep(120); await look('stick pulled'); await T('touchEnd', []);
      for (const id of ['eject', 'surge', 'level', 'level', 'auto', 'auto']) { await t.press(`[data-do="${id}"]`); await sleep(120); await look(`${id} pressed`); }
      await sleep(1600); return (Object.keys(first).length > 8 && !Object.keys(moved).length) || { first, moved };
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
  await t.check('the jump fuel of a rig without a tank: full at first, then as much as is left', async () => { let b = full; for (let i = 0; i < 60 && b.n === full.n; i++) { if (i % 20 === 19) { /* (it was in the air for too long: once more) */ await t.ev('__game.pilot.hold("jump",true)'); await sleep(1000); await t.ev('__game.pilot.hold("jump",false)'); } await sleep(200); b = await gauge(t); } await t.pic('live-fuel-160'); return (full.n === 160 && full.part === 100 && b.n < 160 && Math.abs(b.part - b.n / 1.6) < 1) || { full, b }; });
  // (With auto-upright it would not lie there for long: see "firing".)
  await t.press('[data-do="auto"]');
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
  await t.check('the gyro holds the rig level, and leans it', async () => {
    await t.press('[data-do="level"]'); const u = await t.ev('__game.pilot.levelOn');
    if (touch) { await t.down(...await t.at('[data-hold="leanl"]')); await sleep(100); } else await t.down1('q', 'KeyQ', 81); const l = await t.ev('__game.pilot.held.has("leanl")'); if (touch) await t.up(); else await t.up1('q', 'KeyQ', 81);
    return (u && l) || { u, l };
  });
  if (touch) await t.check('every button of the hands is at least 44 px', async () => { const bad = await t.ev('[...document.querySelectorAll(".pbtn")].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&(r.width<43.5||r.height<43.5)}).map(b=>b.textContent)'); return bad.length === 0 || bad; });
  await t.check('eject works here too', async () => { if (touch) { await t.press('[data-do="eject"]'); await t.press('[data-do="eject"]'); } else { await t.key('x'); await t.key('x'); } return t.until('__game.pilot.mode==="core"', 4000); });
  await t.check('no page errors in a live round', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** On a phone: the aiming ring fires at its rim, and the switch for that. */
async function ring() {
  if (!touch) return;
  const t = await page({ live: true }); await battle(t); await watchShots(t);
  const f = fingers(t), mid = await t.ev('(()=>{const r=document.querySelector(".pilot-pad").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()'), at = (deg, d) => [mid[0] + Math.cos((deg * Math.PI) / 180) * d, mid[1] - Math.sin((deg * Math.PI) / 180) * d];
  const now = () => t.ev('(()=>{const p=__game.pilot,q=document.querySelector(".pilot-pad");return {held:[...p.held].sort().join(),angle:Math.round(p.aim.angle),power:Math.round(p.aim.power),lit:q.classList.contains("fires"),armed:q.classList.contains("armed"),mark:!q.querySelector("u").hidden,sw:document.querySelector("[data-do=rim]").getAttribute("aria-pressed"),kept:localStorage.getItem("rrr.ring")}})()');
  const hit = async (id) => { const s = await t.at('[data-do="rim"]'); await f.down(id, ...s); await sleep(60); await f.up(id); await sleep(120); }, turn = async (id, from, to) => { for (let i = 1; i <= 12; i++) await f.slide(id, ...at(from + ((to - from) * i) / 12, 68), 3); };
  await t.check('the switch for the rim is there, on, large enough, and covers nothing', async () => { const r = await t.ev('(()=>{const s=document.querySelector("[data-do=rim]"),a=s.getBoundingClientRect(),bad=[...document.querySelectorAll(".game-live button,.pilot-pad,.pilot-stick span,.bars,.pilot-tools,.pill,.people,.mini")].filter(e=>e!==s&&e.offsetWidth).filter(e=>{const b=e.getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top}).map(e=>e.className);return {w:a.width,h:a.height,bad,inside:a.right<=innerWidth&&a.top>=0}})()'), s = await now(); return (r.w >= 44 && r.h >= 44 && r.bad.length === 0 && r.inside && s.sw === 'true' && s.armed) || { r, s }; });
  await t.pic('ring-on');
  await t.check('a thumb that lands and flicks across the ring fires nothing', async () => {
    // (Made inside the page: sent from here every step of the finger waits for a picture, and that is no flick any more. Only a quick one counts.)
    let a = null; for (let i = 0; i < 12; i++) {
      await shotsOf(t); const ms = await t.ev(`(async()=>{const q=document.querySelector('.pilot-pad'),go=(type,[x,y])=>q.dispatchEvent(new PointerEvent(type,{pointerId:77,pointerType:'touch',clientX:x,clientY:y,bubbles:true,cancelable:true})),S=ms=>new Promise(r=>setTimeout(r,ms));go('pointerdown',${JSON.stringify(mid)});await S(20);go('pointermove',${JSON.stringify(at(60, 45))});await S(16);const from=performance.now();go('pointermove',${JSON.stringify(at(60, 74))});await S(50);go('pointermove',${JSON.stringify(at(60, 40))});return Math.round(performance.now()-from)})()`);
      await sleep(300); a = { ...await now(), ms, n: (await shotsOf(t)).length }; await t.ev('window.dispatchEvent(new PointerEvent("pointerup",{pointerId:77}))'); if (ms < 100) break;
    }
    return (a.ms < 100 && a.held === '' && a.n === 0) || a;
  });
  await t.check('resting on the way and then pulled to the rim: it fires with that power', async () => {
    await shotsOf(t); await f.down(1, ...mid); await f.slide(1, ...at(50, 34), 8); await f.tremble(400, 1.5); const a = await now(); await t.pic('ring-rest'); await f.slide(1, ...at(50, 70), 6); await f.tremble(1500, 1.5); const b = await now(); await t.pic('ring-fires'); const n = (await shotsOf(t)).length;
    return (a.held === '' && a.mark && b.held === 'fire' && b.lit && Math.abs(a.power - b.power) < 12 && b.power < 75 && n > 0) || { a, b, n };
  });
  await t.check('turned along the rim it goes on firing, and the aim follows', async () => { const a = await now(); await turn(1, 50, 110); const b = await now(); await f.tremble(3500, 1.5); const n = (await shotsOf(t)).length; return (b.held === 'fire' && Math.abs(b.angle - 110) < 6 && b.power === a.power && n > 0) || { a, b, n }; });
  await t.check('let back it stops; straight out it fires at full power; lifted it stops', async () => {
    await f.slide(1, ...at(110, 48), 5); await sleep(60); const a = await now(); await f.slide(1, ...at(110, 4), 5); await f.slide(1, ...at(70, 70), 5); await sleep(250); const b = await now(); await f.up(1); const c = await now(); await sleep(200); await shotsOf(t); await sleep(3500); const n = (await shotsOf(t)).length;
    return (a.held === '' && b.held === 'fire' && b.power === 100 && c.held === '' && !c.lit && n === 0) || { a, b, c, n };
  });
  await t.check('the switch in the middle of it, without letting go of the driving thumb nor of the ring', async () => {
    const s = await t.stick(), e = await t.stick(-1); await f.down(2, ...s); await f.slide(2, ...e, 5); await f.down(1, ...mid); await f.slide(1, ...at(70, 70), 5); await sleep(250); const a = await now(); await hit(3); const b = await now(); await sleep(400); await t.pic('ring-off'); await hit(3); await sleep(200); const c = await now(); await f.up(1); const d = await now(); await hit(3); const g = await now(); await f.up(2);
    return (a.held === 'fire,left' && b.held === 'left' && b.sw === 'false' && b.kept === 'off' && !b.armed && c.held === 'fire,left' && c.kept === 'on' && d.held === 'left' && g.held === 'left' && g.sw === 'false') || { a, b, c, d, g };
  });
  await t.check('switched off, the rim only aims, and Fire still fires, with both thumbs also at once', async () => {
    await shotsOf(t); await f.down(1, ...mid); await f.slide(1, ...at(60, 72), 5); await sleep(600); const a = await now(), n = (await shotsOf(t)).length; await f.down(2, ...await t.at('[data-hold="fire"]')); await f.tremble(3500, 1.5); const b = await now(), m = (await shotsOf(t)).length; await f.up(1); const c = await now(); await f.up(2); const d = await now();
    return (a.held === '' && a.power === 100 && n === 0 && b.held === 'fire' && m > 0 && c.held === 'fire' && d.held === '') || { a, n, b, m, c, d };
  });
  await t.check('the choice is still there after the page has been loaded anew', async () => { await t.send('Page.reload'); await sleep(1500); await startSolo(t, { planMs: 0, playerCount: 4, live: true }); await battle(t); await sleep(200); const a = await now(); await t.pic('ring-off-rest'); return (a.sw === 'false' && !a.armed) || a; });
  await t.check('no page errors with the ring', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** Shots of the own rig since the battle began, by gun: when each was fired, in ticks. */
const watchShots = (t) => t.ev(`(()=>{window.__shots=[];const p=__game.pilot,b=__game.battle,R=b.runs.find(q=>q.seat===__app.mySeat);const last=new Map();clearInterval(window.__watch);window.__watch=setInterval(()=>{const c=__game.battle,r=c?.runs.find(q=>q.seat===__app.mySeat);if(!r)return;for(const [g,at] of r.readyAt)if(last.get(g)!==at){last.set(g,at);__shots.push([c.rigs[__app.mySeat].parts.find(q=>q.at===g)?.kind,c.tick])}},5)})()`);
const shotsOf = (t) => t.ev('__shots.splice(0)');

/** Firing with every gun, held by a finger as fingers are, by mouse and key; the choice of guns; auto-upright; the Core's bar. */
const threeGuns = async () => {
  const t = await page({ live: true });
  await t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room])){const a=r.match.rigs[__app.mySeat],J=[...new Set(a.beams.flatMap(b=>[b.a,b.b]))].filter(k=>!a.parts.some(p=>p.at===k)),f=a.parts.find(p=>p.kind==="cannon");["scatter","mortar"].forEach((kind,i)=>a.parts.push({at:J[i],kind,facing:f.facing,wear:0}))}__game.planKey='';__game.update()})()`); await sleep(900);
  await battle(t); await watchShots(t); return t;
};
async function firing() {
  let t = await threeGuns();
  const loaded = () => t.until('!document.querySelector("[data-do^=gun-].wait")', 8000);
  const guns = () => t.ev('__game.pilot.guns.length'), held = () => t.ev('[...__game.pilot.held].sort().join()');
  await t.check('every gun is chosen at first, and All stands first and is lit', async () => (await guns() === 3 && await t.ev('(()=>{const b=document.querySelector(".pilot-tools").children[0];return b.dataset.do==="all-guns"&&b.getAttribute("aria-pressed")==="true"&&document.querySelectorAll("[data-do^=gun-][aria-pressed=true]").length===3})()')) || guns());
  /** Each kind once at once, and again as soon as it has loaded: 2.5, 4 and 4.5 seconds. */
  const often = (l, s) => { const n = (k) => l.filter((q) => q[0] === k).length; return n('scatter') >= Math.floor(s / 2.9) + 1 && n('cannon') >= Math.floor(s / 4.4) + 1 && n('mortar') >= Math.floor(s / 4.9) + 1; };
  const look = () => t.ev('(()=>{const b=document.querySelector("[data-hold=fire]");return {same:b===window.__fire,down:b.classList.contains("down"),ring:parseFloat(b.style.getPropertyValue("--ring")),text:b.querySelector("small").textContent}})()');
  await t.ev('window.__fire=document.querySelector("[data-hold=fire]")');
  if (touch) {
    const f = fingers(t), b = await t.at('[data-hold="fire"]');
    await t.check('one finger that trembles on Fire for 6 s: every gun again and again, and the button says so', async () => {
      await f.down(1, ...b); await f.tremble(1000); const a = await look(); await t.pic('hold'); await f.tremble(700); const c = await look(); await f.tremble(4500); const l = await shotsOf(t), h = await held(); await f.up(1);
      return (often(l, 6) && h === 'fire' && a.same && a.down && c.same && c.down && a.ring > 5 && a.ring < 80 && c.ring > a.ring && /^\d\.\d s$/.test(a.text) && await held() === '') || { l, h, a, c };
    });
    await t.check('two fingers, stick and Fire, 6 s; the stick is let go first, and Fire goes on', async () => {
      await loaded(); await shotsOf(t); const s = await t.stick(), e = await t.stick(1);
      await f.down(0, ...s); await f.slide(0, ...e); await f.down(1, ...b); await f.tremble(4600); const h = await held(); await f.up(0); await f.tremble(1600); const l = await shotsOf(t), after = await held(); await f.up(1);
      return (often(l, 6) && h === 'fire,right' && after === 'fire' && await held() === '') || { l, h, after };
    });
    await t.check('a finger that slides off Fire goes on firing until it is lifted, and another one on the row does not end it', async () => {
      await loaded(); await shotsOf(t); await f.down(1, ...b); await f.slide(1, b[0] - 90, b[1] - 130); const g = await t.at('[data-do="level"]'); await f.down(2, ...g); await f.slide(2, g[0] + 70, g[1]); await f.tremble(2700); const h = await held(); await f.up(2); await f.tremble(300); const l = await shotsOf(t), h2 = await held(); await f.up(1);
      return (h === 'fire' && h2 === 'fire' && l.filter((q) => q[0] === 'scatter').length >= 2 && await held() === '') || { l, h, h2 };
    });
    await t.check('the page loses the focus for a moment and changes its size: the finger is still there, and goes on firing', async () => {
      await f.down(1, ...b); await f.tremble(300); await t.ev('window.dispatchEvent(new Event("blur"))'); const off = await held(); await f.tremble(200); const on = await held(), size = (width, height) => t.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
      let after = 'fire'; if (!t.phone) { await size(WIDE - 40, HIGH - 30); await f.tremble(400); await size(WIDE, HIGH); await f.tremble(400); after = await held(); } await f.up(1);
      return (off === '' && on === 'fire' && after === 'fire' && await held() === '') || { off, on, after };
    });
    await t.check('Lean is held, too, when the finger slides along the row; other buttons still pull it', async () => { const q = await t.at('[data-hold="leanl"]'); await f.down(1, ...q); await f.slide(1, q[0] - 60, q[1]); await f.tremble(300); const h = await held(); await f.up(1); return (h === 'leanl' && await held() === '') || h; });
  } else {
    await t.check('the left button held for 6 s: every gun again and again', async () => {
      const a = await core(t); await t.down(a.sx + 300, a.sy - 200); await sleep(1000); const s = await look(); await t.pic('hold'); for (let i = 0; i < 60; i++) { await t.move(a.sx + 300 + Math.sin(i) * 5, a.sy - 200, 1); await sleep(70); } await sleep(700); const l = await shotsOf(t); await t.up();
      return (often(l, 5.6) && s.down && s.ring > 5 && s.ring < 80 && await held() === '') || { l, s };
    });
    await t.check('Space held for 6 s: the same', async () => { await loaded(); await shotsOf(t); await t.down1(' ', 'Space', 32); await sleep(6000); const l = await shotsOf(t); await t.up1(' ', 'Space', 32); await sleep(60); return (often(l, 6) && await held() === '') || l; });
    await t.check('the button Fire itself, held by the mouse, also when that slides off', async () => { await loaded(); await shotsOf(t); const b = await t.at('[data-hold="fire"]'); await t.down(...b); await t.move(b[0] - 200, b[1] - 200, 6); await sleep(3000); const l = await shotsOf(t); await t.up(); return (l.filter((q) => q[0] === 'scatter').length >= 2 && await held() === '') || l; });
  }
  await t.check('no page errors while firing', async () => t.errors.length === 0 || t.errors.slice(0, 3));
  // (A battle lasts 40 seconds: the rest in one of its own.)
  await t.close(); pages.splice(pages.indexOf(t), 1); t = await threeGuns();
  await t.check('a gun chosen fires alone, once more: all again (it is the only one of its kind), and so does All', async () => {
    const press = async (id, key) => { if (touch) await t.press(id); else await t.key(key); await sleep(80); return t.ev('[__game.pilot.guns.length,document.querySelector("[data-do=all-guns]").getAttribute("aria-pressed")].join()'); }, one = '[data-do^="gun-"]';
    const r = [await press(one, '1'), await press(one, '1'), await press(one, '1'), await press('[data-do="all-guns"]', '0')]; return r.join(' ') === '1,false 3,true 1,false 3,true' || r;
  });
  const tip = () => t.ev('(()=>{const c=__game.battle,w=c.world,r=c.rigOf[__app.mySeat],k=w.rigCore[r],x=w.jx[k],y=w.jy[k];for(let j=w.rigJ0[r];j<w.rigJ1[r];j++){const dx=w.jx[j]-x,dy=w.jy[j]-y;w.jx[j]=x-dx*0.2+dy*0.98;w.jy[j]=y-dx*0.98-dy*0.2-14;w.jvx[j]=0;w.jvy[j]=0}w.bodyAwake[w.jBody[k]]=1})()');
  await t.check('Auto is on: a rig on its side sets itself up, and the button shows it', async () => { await tip(); const works = await t.until('document.querySelector("[data-do=auto]").classList.contains("works")', 5000); await t.pic('auto'); const up = await t.until('!document.querySelector("[data-do=auto]").classList.contains("works")&&!__game.pilot.lying', 9000); return (works && up) || { works, up }; });
  await t.check('Auto off, by its button or by G: the battle knows it, and so does this device', async () => { if (touch) await t.press('[data-do="auto"]'); else await t.key('g'); const ok = await t.until('__game.battle.runs.find(q=>q.seat===__app.mySeat).auto===false', 2000), s = await t.ev('[document.querySelector("[data-do=auto]").textContent,document.querySelector("[data-do=auto]").getAttribute("aria-pressed"),localStorage.getItem("rrr.auto")]'); return (ok && /Auto off/.test(s[0]) && s[1] === 'false' && s[2] === 'off') || { ok, s }; });
  await t.check('switched off by an EMP: Fire says Off instead of a countdown that stands still, and then fires again', async () => {
    const word = () => t.ev('document.querySelector("[data-hold=fire] small").textContent'); await t.ev('(()=>{const c=__game.battle;c.offUntil.fill(c.tick+50)})()'); await sleep(250); const off = await word(); await sleep(1100); const on = await word(); return (off === 'Off' && on !== 'Off') || { off, on };
  });
  await t.check('a small loss of the Core can be seen: number, bar and a flash, also of the others', async () => {
    const r = await t.ev(`(async()=>{const c=__game.battle,w=c.world,me=c.rigOf[__app.mySeat],o=c.rigOf.findIndex((r,s)=>s!==__app.mySeat&&w.rigAlive[r]&&w.rigHp[r]>0.3);const say=()=>({part:parseFloat(document.querySelector('.ownbar').style.getPropertyValue('--part')),n:parseInt(document.querySelector('.ownbar b').textContent),flash:/hit-/.test(document.querySelector('.ownbar').className),ring:document.querySelector('[data-person="'+o+'"]')?.className});const a=say();w.rigHp[me]-=0.012;w.rigHp[c.rigOf[o]]-=0.012;await new Promise(q=>setTimeout(q,250));return [a,say()]})()`);
    await t.pic('core-hit'); return (r[1].n < r[0].n && r[1].part < r[0].part - 0.9 && r[1].flash && (!r[1].ring || /hit-/.test(r[1].ring))) || r;
  });
  if (touch) await t.check('every button with several guns is at least 44 px', async () => { const bad = await t.ev('[...document.querySelectorAll(".pbtn")].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&(r.width<43.5||r.height<43.5)}).map(b=>b.textContent)'); return bad.length === 0 || bad; });
  await t.check('in the next round Auto is still off, and the plan says so', async () => {
    await t.press('[data-do="skip"]'); if (await t.at('[data-confirm-ok]')) await t.press('[data-confirm-ok]'); if (!await t.until('__app.room.phase==="planning"||__app.room.phase==="finished"', 40000)) return 'no next round'; await sleep(900);
    if (!await t.ev('!!__game.ed')) { console.log('      (the Core did not live to see the next round)'); return true; }
    return t.ev('__game.ed.model.auto===false&&__game.ed.model.plan().auto===false');
  });
  await t.check('no page errors with the choice of guns and Auto', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** Six guns, two fingers, keys let go late, Skip: the hands when it gets crowded. */
async function many() {
  const t = await page({ live: true });
  await t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room])){const a=r.match.rigs[__app.mySeat],J=[...new Set(a.beams.flatMap(b=>[b.a,b.b]))].filter(k=>!a.parts.some(p=>p.at===k)),f=a.parts.find(p=>p.kind==="cannon");for(const at of J.slice(0,5))a.parts.push({at,kind:"cannon",facing:f.facing,wear:0})}__game.planKey='';__game.update()})()`); await sleep(900);
  // (A tank too: there is more room for fuel than on the rig in the other live battle.)
  await t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room])){const a=r.match.rigs[__app.mySeat],J=[...new Set(a.beams.flatMap(b=>[b.a,b.b]))].filter(k=>!a.parts.some(p=>p.at===k));a.parts.push({at:J[0],kind:"tank",facing:90,wear:0})}__game.planKey='';__game.update()})()`); await sleep(600);
  await t.ev('__game.el.classList.add("stale")'); await battle(t); await sleep(300);
  await t.check('the jump fuel of a rig with a tank: full at first, then as much as is left', () => fuelGauge(t, 280));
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
      const guns = await t.ev('__game.pilot.guns.join()'); const far = Math.min(24, (r.w - 60) / 14); for (let n = 0; n < 3; n++) { await T('touchStart', [[r.x + r.w - 40, r.y]]); for (let i = 1; i <= 14; i++) { await T('touchMove', [[r.x + r.w - 40 - i * far, r.y]]); await sleep(16); } await T('touchEnd', []); await sleep(500); }
      const s = await t.ev('(()=>{const e=document.querySelector(".pilot-tools");return {left:e.scrollLeft,l:e.classList.contains("more-l"),r:e.classList.contains("more-r")}})()');
      return (r.more && s.left > 20 && s.l && await free('[data-hold="leanr"]') && await t.ev('__game.pilot.guns.join()') === guns) || { r, s };
    });
    await t.check('Overcharge and Eject are there however many guns there are, also while a thumb lies on the aiming ring', async () => {
      const ring = await t.at('.pilot-pad'), b = await t.at('[data-do="surge"]'), near = await free('[data-do="surge"]') && await free('[data-do="eject"]');
      await T('touchStart', [ring]); await sleep(60); await T('touchStart', [ring, b]); await sleep(60);
      await t.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: b[0], y: b[1], id: 1 }] }); await sleep(120);
      const armed = await t.ev('__game.pilot.armed("surge")'); await T('touchEnd', []); /* (Or the next press would be the second.) */ await t.until('!__game.pilot.armed("surge")', 4000);
      return (near && armed) || { near, armed };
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
    await t.check(`${kind}: auto-upright is switched in the panel Level, and goes along with the plan`, async () => {
      if (!await t.ev('!!document.querySelector("[data-do=fit-auto]")')) await t.press('[data-fit="level"]'); const say = () => t.ev('[document.querySelector("[data-do=fit-auto]").getAttribute("aria-checked"),__game.ed.model.plan().auto??"on",localStorage.getItem("rrr.auto")].join()'), a = await say(); await t.press('[data-do="fit-auto"]'); const b = await say(); await t.press('[data-do="fit-auto"]'); const c = await say();
      return (a.startsWith('true,on') && b === 'false,false,off' && c === 'true,on,on') || [a, b, c];
    });
    if (touch) await t.check(`${kind}: every control of the shop is at least 44 px`, async () => { const bad = await t.ev('[...document.querySelectorAll(".game-live button")].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&(r.width<43.5||r.height<43.5)}).map(b=>(b.dataset.do||b.dataset.tool||b.className)+" "+Math.round(b.getBoundingClientRect().width)+"x"+Math.round(b.getBoundingClientRect().height))'); return bad.length === 0 || bad; });
    await t.check(`${kind}: a press beside the panel closes it, and the rig is free again`, async () => { const p = await t.ev('(()=>{const r=document.querySelector(".fit").getBoundingClientRect();for(let y=r.bottom+6;y<innerHeight-10;y+=4)for(const x of [0.5,0.6,0.4])if(document.elementFromPoint(innerWidth*x,y)?.classList.contains("world"))return [innerWidth*x,y];return null})()'); /* (On a phone the panel and the timeline leave nothing free.) */ if (p) await t.tap(...p); else await t.press('[data-do="fit-close"]'); const gone = await t.ev('!document.querySelector(".fit")'); await t.ev('__game.ed.clear();__game.ed.armed=null;__game.changed()'); return gone; });
    await t.check(`${kind}: the bigger wheels are in the shop`, () => t.ev('["bigwheel","giantwheel","track"].every(k=>document.querySelector("[data-tool="+k+"]"))'));
    if (!live) {
      await t.check('planned: another device, and there is still no row for it', async () => { await t.press('[data-fit="level"]'); await t.press('.fit [data-gear="gyro"]'); await t.press('[data-do="fit-close"]'); await planned(t, [60, 120]); return (await t.orders()).length === 1 && await t.ev('!document.querySelector("[data-lane=lean]")'); });
    } else {
      await battle(t); await sleep(800);
      await t.check('live: legs: the button shows them, sets the rig level once and loads again', async () => {
        const g = await t.ev('document.querySelector("[data-do=level]").dataset.gear'), lean = await t.ev('!!document.querySelector("[data-hold=leanl]")'); await t.pic('legs-before'); /* (for the air) */ if (touch) await t.press('[data-do="level"]'); else await t.key('t');
        const at = await t.until('__game.battle.world.rigLevelT[__game.battle.rigOf[__app.mySeat]]>0', 1500); await sleep(400); await t.pic('legs-go'); await t.until('__game.battle.world.rigLevelT[__game.battle.rigOf[__app.mySeat]]===0', 5000); await sleep(300); const text = await t.ev('document.querySelector("[data-do=level]").textContent'); return (g === 'legs' && lean && at && /Loading/.test(text)) || { g, lean, at, text };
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
  await planned(q, [0, 60]); await battle(q);
  await q.check('a planned battle with nothing left to come: it can be watched faster, and the plan stands', async () => {
    if (!await q.until('!!document.querySelector("[data-do=faster]")', 9000)) { const r = await q.ev('({over:__app.room.phase,sees:__game.battle?.tick})'); console.log('      (somebody was in sight, or it ended early)', JSON.stringify(r)); return true; }
    await q.pic('faster'); const a = await q.ev('__game.battle.tick'); await q.press('[data-do="faster"]'); await sleep(900); const b = await q.ev('({tick:__game.battle.tick,rate:__app.state.online.runner.rate,phase:__app.room.phase})'); return b.rate === 4 && (b.tick - a > 90 || b.phase !== 'battle') || { a, b, seen: await q.ev('__game.battle.known[__app.mySeat]') };
  });
  await q.check('no page errors in the planned round', async () => q.errors.length === 0 || q.errors.slice(0, 3));
}

/** Parts on the own rig, as if built in an earlier round: [kind, steps right of the Core, steps down]. */
const fit = async (t, list) => { await t.ev(`(()=>{for(const r of new Set([__app.room,__app.state.online.hostSession.room]))for(const [kind,x,y] of ${JSON.stringify(list)}){const p=r.match.rigs[__app.mySeat].parts,at=(y+128)*256+x+128,i=p.findIndex(q=>q.at===at);if(i>=0)p.splice(i,1);p.push({at,kind,facing:90,wear:0})}__game.planKey='';__game.update()})()`); await sleep(900); };
const CORNERS = [['thruster', -2, -2], ['thruster', 2, -2], ['thruster', -2, 2], ['thruster', 2, 2]];
/** Where the own rig is and how it lies, what is held, what burns, and the gauge. */
const air = (t) => t.ev(`(()=>{const g=__game,c=g.battle,w=c.world,r=c.rigOf[__app.mySeat],j=w.rigCore[r],p=g.pilot,f=document.querySelector('.pbar.fuel'),k=g.pic.r.camera,L=w.rigJ0[r];let l=0,q=0;for(let i=w.rigJ0[r];i<w.rigJ1[r];i++){if(w.jKey[i]===(0+128)*256-2+128)l=i;if(w.jKey[i]===(0+128)*256+2+128)q=i}
  return {tick:c.tick,x:w.jx[j],y:w.jy[j],vx:w.jvx[j],vy:w.jvy[j],lean:Math.round(Math.atan2(w.jy[q]-w.jy[l],w.jx[q]-w.jx[l])*180/Math.PI),flies:p.flies,air:p.air,held:[...p.held].sort().join(),burns:w.rigBurn[r],to:p.leaning,fuel:Number(f?.dataset.fuel),most:Number(f?.dataset.most),text:f?.querySelector('b').textContent,cls:f?.className,button:document.querySelector('[data-hold=jump]')?.textContent,sx:k.toScreenX(w.jx[j]),sy:k.toScreenY(w.jy[j])}})()`);

/** Full tanks, and up into the open: every map has ledges, and a rig that hangs under one proves nothing. */
const aloft = (t) => t.ev(`(()=>{const c=__game.battle,w=c.world,r=c.rigOf[__app.mySeat],k=w.rigCore[r],g=w.terrain,run=c.runs.find(q=>q.seat===__app.mySeat);run.fuel=(160+120*run.tanks)*60;run.dry=false;
  const free=(x,y)=>{for(let q=-260;q<=260;q+=20)for(let z=-400;z<=120;z+=20){const cx=Math.floor((x+q)/2),cy=Math.floor((y+z)/2);if(cx<0||cx>=g.w||g.mat[cy*g.w+cx]!==0)return false}return true};
  for(let d=0;d<9000;d+=40)for(const s of [1,-1])for(let y=2400;y>640;y-=60)if(free(w.jx[k]+s*d,y)){const dx=s*d,dy=y-w.jy[k];for(let j=w.rigJ0[r];j<w.rigJ1[r];j++){w.jx[j]+=dx;w.jy[j]+=dy;w.jvx[j]=0;w.jvy[j]=0}w.bodyAwake[w.jBody[k]]=1;return true}return false})()`);

/** Flying: the button burns the thrusters for as long as it is held, in the air the rig leans, and nothing sticks. */
async function fly() {
  const t = await page({ live: true, map: 'longgorge' }, true), T = (type, pts) => t.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  // (Whoever has driven and fired before: only flying is new.)
  await t.ev('for(const s of ["drive","fire","hop"])__game.handHints.done.add(s)');
  const word = () => t.ev('document.querySelector("[data-fly]")?.innerText.replace(/\\s+/g," ")??""');
  await t.check('building: nothing is said about flying without a thruster or a tank', async () => await word() === '' || word());
  await fit(t, [['tank', -2, 0]]); await t.check('a tank: how many hops it makes', async () => /full hops/.test(await word()) || word());
  await fit(t, [['thruster', 2, -2]]); await t.pic('fly-heavy'); await t.check('one thruster: too heavy, with both numbers', async () => /Too heavy to fly: lifts \d+ of \d+ One more thruster/.test(await word()) || word());
  await fit(t, [['thruster', 2, 2], ['thruster', 2, 0]]); await t.pic('fly-lopsided'); await t.check('thrusters on one side only: it says which', async () => /Thrusters (too far|a bit) right/.test(await word()) || word());
  await fit(t, [...CORNERS, ['tank', 2, 0]]); await t.pic('fly-build'); await t.check('it flies: for how many seconds', async () => /^Flies: \d+ s on a full tank$/.test(await word()) || word());
  await t.ev('document.querySelector("[data-hint]")&&[...document.querySelectorAll("[data-hint] button")].find(b=>/Skip/.test(b.textContent))?.click()');
  await battle(t); await sleep(500);
  /** The hands: W, Q and E, or the stick (so far to the right and up, in shares of its reach); null lets go. */
  let mid = null; const keys = { w: ['w', 'KeyW', 87], q: ['q', 'KeyQ', 81], e: ['e', 'KeyE', 69] }, down = new Set();
  const steer = async (x, up) => {
    if (touch) { if (x === 0 && !up) { if (mid) await T('touchEnd', []); mid = null; return; } if (!mid) { mid = await t.stick(); await T('touchStart', [mid]); } await T('touchMove', [[mid[0] + x * 40, mid[1] - (up ? 34 : 0)]]); return; }
    for (const [k, on] of [['w', up], ['q', x < 0], ['e', x > 0]]) if (on !== down.has(k)) { if (on) { down.add(k); await t.down1(...keys[k]); } else { down.delete(k); await t.up1(...keys[k]); } }
  };
  await t.check('the button says Thrust, the gauge the seconds, and the hint speaks of flying', async () => { const a = await air(t), l = await t.ev('document.querySelector(".lesson")?.textContent??""'); await t.pic('fly-start'); return (/Thrust/.test(a.button) && / s$/.test(a.text) && a.flies && /thrust/i.test(l)) || { a, l }; });
  await t.check('held it climbs, without charging; let go the thrusters go out', async () => {
    const a = await air(t); await steer(0, true); await sleep(700); const b = await air(t); await t.pic('fly-up'); await steer(0, false); await sleep(200); const c = await air(t);
    return (a.y - b.y > 25 && b.burns === 1 && b.air && await t.ev('__game.pilot.charge===null') && c.burns === 0 && c.held === '') || { a, b, c };
  });
  await t.check('it leans to the right and flies there, then to the left, and comes upright when let go', async () => {
    if (!await aloft(t)) return 'no open sky'; await steer(0, true); await sleep(300); await steer(1, true); await sleep(650); const a = await air(t); await t.pic('fly-right'); const m = await air(t); await steer(-1, true); let b = m; for (let i = 0; i < 40 && !(b.lean < -15 && b.vx < m.vx - 60); i++) { await sleep(60); b = await air(t); } await steer(0, false); /* (Let go in the middle of a swing it first swings on.) */ let c = await air(t); for (let i = 0; i < 40 && Math.abs(c.lean) >= 12; i++) { await sleep(60); c = await air(t); }
    return (a.lean > 15 && a.vx > 30 && b.lean < -15 && b.vx < m.vx - 60 && Math.abs(c.lean) < 12) || [a, m, b, c].map((q) => [q.x, q.y, q.vx, q.vy, q.lean, q.air].join(' '));
  });
  if (!touch) await t.check('W, Q and E that were down already count from their next repeat on', async () => {
    await t.down1(...keys.w); await t.down1(...keys.e); await sleep(150); await t.ev('window.dispatchEvent(new Event("blur"))'); await sleep(150); const a = await air(t);
    for (const k of ['w', 'e']) await t.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: keys[k][0], code: keys[k][1], windowsVirtualKeyCode: keys[k][2], autoRepeat: true }); await sleep(150); const b = await air(t); await t.up1(...keys.w); await t.up1(...keys.e); await sleep(150); const c = await air(t);
    return (a.held === '' && b.held === 'jump,leanr' && c.held === '') || [a.held, b.held, c.held];
  });
  await t.check('the hint of the battle does not lie on the arrow of the aim', async () => {
    await t.ev('__game.handHints.again()'); await sleep(200); const over = []; for (const a of [30, 150, 200, 340]) { if (touch) await t.ev(`__game.pilot.aim={angle:${a},power:90}`); else await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 800 + 300 * Math.cos((a * Math.PI) / 180), y: 420 - 300 * Math.sin((a * Math.PI) / 180) }); await sleep(250);
      const r = await t.ev('(()=>{const e=document.querySelector(".lesson");if(!e)return "none";const r=e.getBoundingClientRect(),p=__game.pilot,c=__game.battle,w=c.world,i=c.rigOf[__app.mySeat],j=[...Array(w.rigJ1[i]).keys()].find(q=>q>=w.rigJ0[i]&&w.jKey[q]===p.guns[0]),k=__game.pic.r.camera,x=k.toScreenX(w.jx[j]),y=k.toScreenY(w.jy[j]),b=p.aim.angle*Math.PI/180;for(let d=20;d<=(innerHeight<520?115:165);d+=5){const u=x+Math.cos(b)*d,v=y-Math.sin(b)*d;if(u>r.left&&u<r.right&&v>r.top&&v<r.bottom)return "covered"}return ""})()'); if (r) over.push([a, r]); }
    await t.pic('fly-hint'); await t.ev('for(const s of ["drive","fire","hop","fly"])__game.handHints.done.add(s)'); return over.length === 0 || over;
  });
  await t.check('a menu, or another window: everything is let go', async () => {
    const out = [];
    for (const js of ['document.querySelector("[data-do=menu]").click()', 'window.dispatchEvent(new Event("blur"))']) { await steer(1, true); await sleep(250); const a = await t.ev('__game.pilot.burning'); await t.ev(js); await sleep(250); out.push(a, await t.ev('__game.pilot.held.size===0&&__game.pilot.pull===0')); await steer(0, false); if (await t.at('[data-do="close"]')) await t.press('[data-do="close"]'); await sleep(200); }
    return out.every((v) => v === true) || out;
  });
  if (touch) await t.check('the Thrust button does the same as the stick pulled up', async () => { await aloft(t); const b = await t.at('[data-hold="jump"]'); await t.down(...b); await sleep(300); const a = await air(t); await t.up(); await sleep(150); return (a.burns === 1 && a.held === 'jump' && (await air(t)).held === '') || a; });
  await t.check('it runs dry: the gauge and the button say so in good time, the thrusters go out, and it comes back', async () => {
    const seen = new Set(), went = []; await aloft(t); await steer(0, true); let a = await air(t);
    for (let i = 0; i < 200 && !/empty/.test(a.text); i++) { a = await air(t); went.push(`${a.text} ${a.cls}`); for (const c of ['short', 'low']) if (a.cls?.split(' ').includes(c) && !seen.has(c)) { seen.add(c); await t.pic(`fly-${c}`); } await sleep(60); }
    await sleep(120); const said = (await air(t)).button; await steer(0, false); await sleep(700); await t.pic('fly-falls'); const back = await t.until('!!document.querySelector(".pbar.fuel.coming")', 6000), b = await air(t); await t.pic('fly-coming');
    return (seen.has('short') && seen.has('low') && /No fuel/.test(said) && back && b.burns === 0) || { seen: [...seen], said, back, b, went };
  });
  await t.check('thrusters are shot off while they burn: it is let go, the button is that of the hop again, and no hop comes of it', async () => {
    await t.until('__game.pilot.mode==="rig"&&Number(document.querySelector(".pbar.fuel")?.dataset.fuel)>60&&!__game.battle.world.rigDry[__game.battle.rigOf[__app.mySeat]]', 15000); const n = await t.ev('__app.room.battle?.live.filter(l=>l.act.t==="hop"&&l.seat===__app.mySeat).length'); await steer(0, true); await t.until('__game.battle.world.rigBurn[__game.battle.rigOf[__app.mySeat]]===1', 2500); const a = await air(t);
    await t.ev('(()=>{const c=__game.battle,w=c.world,r=c.rigOf[__app.mySeat];let n=0;for(let j=w.rigJ0[r];j<w.rigJ1[r];j++)if(w.jPart[j]===1&&n++<3)w.jPart[j]=-1})()'); await sleep(400); const b = await air(t); await t.pic('fly-lost'); await steer(0, false); await sleep(300);
    return (a.burns === 1 && !b.flies && b.burns === 0 && /Hop/.test(b.button) && n === await t.ev('__app.room.battle?.live.filter(l=>l.act.t==="hop"&&l.seat===__app.mySeat).length')) || { a, b, n };
  });
  await t.check('no page errors while flying', async () => t.errors.length === 0 || t.errors.slice(0, 3));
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
// (The phone has one page: there they come one after the other.)
const parts = [[plan, loose], [live, teams], [firing], [many, lobby], [shop, fly], [newcomer, ring]];
for (const pair of (args.includes('--phone') ? parts.flat().map((f) => [f]) : parts).map((l) => l.filter((f) => !only || f.name === only))) await Promise.all(pair.map(async (f, i) => { await sleep(i * 700); try { await f(); } catch (e) { failed++; console.log(`FAIL  ${f.name} stopped: ${e.message}`); if (folder && pages.at(-1)) await pages.at(-1).picture(`${folder}/hands-stop-${who}-${f.name}.png`).catch(() => undefined); } }));
for (const p of pages) await p.close();
console.log(`${touch ? 'touch' : 'mouse'}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
