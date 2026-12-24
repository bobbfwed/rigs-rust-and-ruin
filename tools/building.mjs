// Builds a rig on the running page with real mouse or touch input: long beams with their price at the hand, joints in
// the middle of beams, parts on beams, wheels in the place of others, both sides at once, the rig on its crane.
// Prints PASS or FAIL for each. Needs the dev server (or a build, opened with ?debug).
//   node tools/building.mjs [mouse|touch] [http://localhost:5173/] [--size=1600x900] [--picture=<folder>] [--planned]
// Both kinds of input at once: run it twice, side by side.
import { openPage, sleep, startSolo } from './page.mjs';

const args = process.argv.slice(2);
const touch = args.includes('touch'), planned = args.includes('--planned');
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const [width, height] = (opt('size') ?? (touch ? '844x390' : '1600x900')).split('x').map(Number);
const folder = opt('picture'), small = height < 520;

const t = await openPage({ url: `${base}?t=local&debug`, touch, width, height });
let failed = 0, passed = 0;
async function check(name, fn) {
  let ok = false, why = '';
  try { const r = await fn(); ok = r === true; if (!ok) why = JSON.stringify(r); } catch (e) { why = e.message; }
  if (ok) passed++; else { failed++; if (folder) await t.picture(`${folder}/fail-build-${touch ? 'touch' : 'mouse'}-${failed}.png`); }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${why ? `   ${why}` : ''}`);
}
const picture = async (name) => { if (folder) await t.picture(`${folder}/${small ? 'phone' : 'desk'}-106-build-${name}.png`); };

/** What the screen knows. */
const S = () => t.ev(`(()=>{const g=__game,e=g.ed,m=e.model,c=g.pic.r.camera;return {money:m.rig.credits,beams:m.rig.beams.length,parts:m.rig.parts.map(p=>p.kind+'@'+p.at),steps:m.past.length,ops:m.build.length,tag:e.tag?.tag??null,at:e.tag?.at??null,ok:e.ghost?.ok??null,high:e.high,highTo:e.highTo,
  y:e.rig.y,armed:e.armed,sel:e.sel,x:c.tx,k:c.k,say:g.toast.hidden?'':g.toast.textContent,mirror:e.mirror,card:document.querySelector('.card')?.dataset.card??null}})()`);
/** The picture has come to rest, and the rig hangs or stands still. */
const rest = () => t.until('(()=>{const e=__game.ed,c=__game.pic.r.camera;return Math.abs(c.tk/c.k-1)<.002&&Math.hypot(c.tx-c.x,c.ty-c.y)*c.k<.6&&!__game.dirty&&(!e||e.high===e.highTo)})()', 9000);
/** Screen place of the grid point so many steps from the Core. */
const joint = (dx, dy) => t.ev(`(()=>{const c=__game.pic.r.camera,r=__game.ed.rig;return [c.toScreenX(r.x+${dx}*10),c.toScreenY(r.y+${dy}*10)]})()`);
const key = (dx, dy) => (dy + 128) * 256 + dx + 128;
const has = (a, b) => t.ev(`__game.ed.model.rig.beams.some(q=>(q.a===${key(...a)}&&q.b===${key(...b)})||(q.a===${key(...b)}&&q.b===${key(...a)}))`);
/** A dragged thing floats above a finger. */
const lift = ([x, y]) => [x, y + (touch ? 58 : 0)];
/** This grid point in the middle of what the panels leave free. */
const look = async (dx, dy, k) => { await t.ev(`(()=>{const e=__game.ed,c=__game.pic.r.camera,v=e.host.view();e.owned=true;c.lookAt(e.rig.x+${dx}*10+(v.r-v.l)/2/${k},e.rig.y+${dy}*10+(v.b-v.t)/2/${k},${k});__game.changed()})()`); await sleep(80); await rest(); };
const home = async () => { await t.ev('__game.ed.owned=false;__game.ed.clear();__game.ed.armed=null;__game.ed.showRig();__game.toast.hidden=true;__game.changed()'); await sleep(80); await rest(); };
const wipe = async () => { await t.ev('(()=>{const m=__game.ed.model;__game.ed.lift(-999);__game.ed.mirror=__game.mirrored=false;m.set([],[],null);__game.ed.refresh()})()'); await home(); };
/** From one grid point to another; `held` is asked while the hand is still down. */
const pull = async (a, b, held) => { const p = await joint(...a), q = lift(await joint(...b)); await t.down(...p); await t.move(...q, 12); await sleep(120); const got = held ? await held() : null; await t.up(); await sleep(260); return got; };

try {
  await startSolo(t, { planMs: 0, playerCount: 3, live: !planned });
  await t.ev('(()=>{const s=__game.ed.model.state.rigs[__game.ed.seat];s.credits=4000;const m=__game.ed.model;m.set([],[],null);__game.ed.refresh();__game.changed()})()');
  await t.press('[data-tool="timber"]');
  await home();

  // --- long beams
  await look(4, -8, small ? 1.3 : planned ? 2.2 : 3);
  await check('the price stands at the hand, with length and strength', async () => {
    const s = await pull([4, -1], [10, -3], S), after = await S();
    return (s.tag?.main === '19' && s.tag.sub === '6.3 m, full strength' && s.ok && after.beams === s.beams + 1) || { tag: s.tag, say: after.say };
  });
  await check('a beam twice as long as is good for it: dear, and it says how weak it is', async () => {
    const s = await pull([2, -4], [14, -12], async () => { await picture('long'); return S(); }), after = await S();
    return (Number(s.tag?.main) > 80 && /^14\.4 m, holds 31%/.test(s.tag.sub) && s.tag.tone === 'dear' && after.money === s.money - Number(s.tag.main) && /buckle/.test(after.say)) || { tag: s.tag, say: after.say };
  });
  await check('too long: red, with the reason, and nothing is built', async () => {
    await t.press('[data-tool="plate"]'); await look(6, -4, small ? 1.6 : planned ? 2.2 : 3);
    const s = await pull([4, -1], [18, -1], async () => { await picture('refused'); return S(); }), after = await S();
    await t.press('[data-tool="timber"]');
    return (s.tag?.main === 'Too long' && s.tag.tone === 'no' && s.ok === false && after.beams === s.beams) || { tag: s.tag, say: after.say };
  });
  await check('at the edge the picture goes along', async () => {
    await wipe(); await look(0, -5, 3);
    const a = await S(), p = await joint(4, -1), edge = await t.ev('(()=>{const e=__game.ed.host;return e.size().w-e.view().r-12})()');
    await t.down(...p); await t.move(edge, p[1] + (touch ? 40 : -20), 12);
    await t.until(`__game.pic.r.camera.x>${a.x}+25`, 4000);
    const b = await S(); await picture('edge'); await t.ev('__game.ptr.cancel()'); await t.up(); await sleep(100);
    return (b.x > a.x + 20 && b.tag !== null) || { a: a.x, b: b.x, tag: b.tag };
  });

  // --- joints on beams
  await wipe();
  await check('a beam pulled out of the middle of another: a joint, one step', async () => {
    const a = await S(); const s = await pull([4, 1], [9, 1], async () => { await picture('split'); return S(); }), b = await S();
    return (/new joint/.test(s.tag?.sub ?? '') && b.beams === a.beams + 2 && b.steps === a.steps + 1 && await has([4, 1], [9, 1]) && await has([4, -1], [4, 1])) || { tag: s.tag, a, b };
  });
  await check('Undo takes both back in one step', async () => { const a = await S(); await t.press('[data-do="undo"]'); const b = await S(); return (b.beams === a.beams - 2 && await has([4, -1], [4, 3])) || { a: a.beams, b: b.beams }; });
  await check('a beam that ends on another gives it a joint, too', async () => { await rest(); const a = await S(); await pull([2, -4], [4, 1]); const b = await S(); return (b.beams === a.beams + 2 && await has([2, -4], [4, 1])) || { a: a.beams, b: b.beams, say: b.say }; });
  await wipe();
  await check('a part tapped onto a beam', async () => { await t.press('[data-tool="scatter"]'); await sleep(120); await rest(); const a = await S(); await t.tap(...await joint(-4, 1)); const b = await S(); return (b.parts.includes(`scatter@${key(-4, 1)}`) && b.beams === a.beams + 1 && b.steps === a.steps + 1) || b; });
  await wipe();
  await check('a part pulled from the side onto a beam', async () => {
    const p = await t.at('[data-tool="scatter"]'), to = lift(await joint(4, 1)), a = await S();
    await t.down(...p); await t.move(p[0] + (small ? -40 : 40), p[1]); await t.move(...to, 12); await sleep(120); const s = await S(); await t.up(); await sleep(250); const b = await S();
    return (/new joint/.test(s.tag?.sub ?? '') && b.parts.includes(`scatter@${key(4, 1)}`) && b.beams === a.beams + 1) || { tag: s.tag, parts: b.parts, say: b.say };
  });
  await wipe();
  await check('a bigger wheel in the place of the old one: one step', async () => {
    const tool = await t.at('[data-tool="bigwheel"]'); if (!tool) return 'no such tile';
    await t.press('[data-tool="bigwheel"]'); await sleep(120); await rest(); const a = await S(); await t.tap(...await joint(4, 3)); const b = await S();
    return (b.parts.includes(`bigwheel@${key(4, 3)}`) && b.parts.length === a.parts.length && b.steps === a.steps + 1) || b;
  });
  await wipe();
  await t.press('[data-tool="timber"]'); await rest();
  await check('taps go on from the end of the last beam', async () => { const a = await S(); for (const q of [[4, -1], [7, -3], [7, -6], [2, -4]]) await t.tap(...await joint(...q)); const b = await S(); return (b.beams === a.beams + 3 && await has([7, -6], [2, -4])) || { a: a.beams, b: b.beams, say: b.say }; });
  await check('and end with a tap on a beam, which opens its bar', async () => { const a = await S(), p = await joint(4, -1), q = await joint(7, -3); await t.tap((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); const b = await S(); return (b.beams === a.beams && b.card === 'beam') || b; });
  await wipe();
  await check('Mirror: one pull, both sides', async () => {
    await t.press('[data-do="mirror"]'); const a = await S(); await pull([4, -1], [8, -4], async () => { await picture('mirror'); return S(); }); const b = await S();
    return (await has([4, -1], [8, -4]) && await has([-4, -1], [-8, -4]) && b.steps === a.steps + 1) || b;
  });

  await check('Mirror: another material costs what the card says, on both sides', async () => {
    await wipe(); await t.press('[data-do="mirror"]'); const p = await joint(4, 1); await t.tap(...p); const a = await S();
    const said = Number((await t.ev('document.querySelector(\'[data-swap="reactive"] .pr\').textContent'))); await t.press('[data-swap="reactive"]'); const b = await S();
    return (said > 0 && a.money - b.money === said && b.steps === a.steps + 1 && await t.ev('__game.ed.model.rig.beams.filter(q=>q.mat==="reactive").length') === 2) || { said, paid: a.money - b.money, card: a.card };
  });

  // --- anywhere on a beam, and only there
  for (const [name, to] of [['10 m', [14, -3]], ['6.7 m', [10, -4]]]) {
    const mid = [(4 + to[0]) / 2, (-1 + to[1]) / 2], zoom = small ? 1.6 : planned ? 2.2 : 3;
    await check(`the exact middle of a beam of ${name}: a pull from there makes a joint, and does not move the picture`, async () => {
      await wipe(); await look(6, -5, zoom); await pull([4, -1], to); const a = await S(); const s = await pull(mid, [mid[0] + 1, mid[1] - 6], async () => { await picture('middle'); return S(); }), b = await S();
      return (/new joint/.test(s.tag?.sub ?? '') && b.beams === a.beams + 2 && Math.abs(b.x - a.x) < 1) || { tag: s.tag, a: [a.beams, a.x], b: [b.beams, b.x], say: b.say };
    });
    await check(`a beam from a joint onto that middle is joined there (${name})`, async () => {
      await wipe(); await look(6, -5, zoom); await pull([4, -1], to); const a = await S(); const s = await pull([0, -5], mid, S), b = await S();
      return (/new joint/.test(s.tag?.sub ?? '') && b.beams === a.beams + 2) || { tag: s.tag, a: a.beams, b: b.beams, say: b.say };
    });
    await check(`the same by two taps (${name})`, async () => {
      await wipe(); await look(6, -5, zoom); await pull([4, -1], to); const a = await S(); await t.tap(...await joint(2, -4)); await t.tap(...await joint(...mid)); const b = await S();
      return b.beams === a.beams + 2 || { a: a.beams, b: b.beams, say: b.say };
    });
  }
  const labels = () => t.ev('__game.ed.labels.placed.map(l=>l.text).join("|")');
  await check('an end that nothing holds says so, at its place; the scale of the loads keeps its name', async () => { await wipe(); await look(6, -5, small ? 1.6 : 2.2); await pull([4, -1], [12, -3]); await sleep(400); const w = await labels(); return (/This end will swing/.test(w) && !await t.ev('/stand still/.test(document.body.innerText)')) || w; });

  // --- what the hand holds, what the tag says, what is paid
  const over = () => t.ev('(()=>{const b=__game.ed.tagAt;if(!b)return "no tag";for(const e of document.querySelectorAll(".btn,.pill")){const r=e.getBoundingClientRect(),s=getComputedStyle(e);if(!r.width||s.visibility==="hidden"||+getComputedStyle(e.parentElement).opacity<.1)continue;if(b.left<r.right&&r.left<b.right&&b.top<r.bottom&&r.top<b.bottom)return e.textContent.trim()||e.className}return ""})()');
  await check('held at the edge: the tag never lies under a button, what it shows is what is paid, and the picture comes back', async () => {
    // (What the tag said in the very moment of letting go: the picture may move between looking and letting go.)
    await t.ev('window.__shown||=(addEventListener("pointerup",()=>{window.__last=__game.ed.tag?.tag??null},true),true)');
    await wipe(); await look(0, -4, small ? 2 : 3); const out = [];
    const { l, r, w } = await t.ev('(()=>{const h=__game.ed.host,v=h.view();return {l:v.l,r:v.r,w:h.size().w}})()');
    for (const hold of [80, 700, 1500]) for (const [px, py] of [[w - r - 8, small ? 130 : 240], [w - r - 150, small ? 112 : 92], [l + 8, small ? 150 : 260]]) {
      const a = await S(), p = await joint(px < w / 2 ? -4 : 4, -1);
      await t.down(...p); await t.move(px, py + (touch ? 58 : 0), 10); await sleep(hold);
      const under = await over(); if (hold === 1500 && !out.length && px > w - r - 20) await picture('edge');
      await t.up(); await sleep(150); const b = await S(), tag = await t.ev('window.__last');
      const paid = a.money - b.money, shown = !tag || tag.tone === 'no' ? 0 : Number(tag.main);
      if (under || paid !== shown) out.push({ hold, px, under, shown, paid });
      await rest(); if (b.beams > a.beams) await t.press('[data-do="undo"]'); await rest();
    }
    return out.length === 0 || out;
  });
  await check('and the picture is where it was, if the new beam can be seen from there', async () => {
    await wipe(); await look(0, -4, small ? 1.6 : 3); const a = await S(), p = await joint(4, -1), q = lift(await joint(9, -5)), e = await t.ev('(()=>{const h=__game.ed.host;return h.size().w-h.view().r-8})()');
    await t.down(...p); await t.move(e, p[1] - 20, 10); await t.until(`Math.abs(__game.pic.r.camera.x-${a.x})>25`, 5000); const m = await S();
    const o = lift(await joint(9, -5)); await t.move(...o, 10); await sleep(500); await t.up(); await sleep(200); await rest(); const b = await S(); void q;
    return (Math.abs(m.x - a.x) > 20 && Math.abs(b.x - a.x) < 2 && b.beams === a.beams + 1) || { a: a.x, m: m.x, b: b.x, beams: b.beams - a.beams };
  });
  await check('the buttons go out of the way while a beam is pulled', async () => { await wipe(); const s = await pull([2, 2], [5, 6], async () => t.ev('getComputedStyle(document.querySelector("[data-do=lift]")).visibility')); return (s === 'hidden' && await t.ev('getComputedStyle(document.querySelector("[data-do=lift]")).visibility') === 'visible') || s; });

  // --- by taps
  await wipe();
  await check('while a joint waits, the price stands where the hand points', async () => {
    await t.tap(...await joint(4, -1)); const p = await joint(8, -4), a = await S();
    if (touch) { await t.down(...p); await sleep(150); await picture('tap'); const s = await S(); await t.up(); await sleep(200); const b = await S(); return (/^5 m/.test(s.tag?.sub ?? '') && b.beams === a.beams + 1 && b.tag === null) || { tag: s.tag, b }; }
    await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }); await sleep(150); await picture('tap'); const s = await S(); await t.tap(...p); const b = await S();
    return (/^5 m/.test(s.tag?.sub ?? '') && b.beams === a.beams + 1) || { tag: s.tag, b };
  });
  await check('a tap too far away says so, and the joint goes on waiting', async () => {
    await wipe(); await t.press('[data-tool="plate"]'); await look(6, -4, small ? 1.6 : planned ? 2.2 : 3); await t.tap(...await joint(4, -1)); const a = await S(); await t.tap(...await joint(18, -1)); const b = await S(); await t.press('[data-tool="timber"]');
    return (/too long for plate/.test(b.say) && b.beams === a.beams && b.armed === key(4, -1)) || b;
  });

  // --- something in the hand when something else happens
  /** Down on a joint and off to a point; what happens then is up to `fn`. */
  const inHand = async (fn) => { await wipe(); const p = await joint(4, -1), q = lift(await joint(9, -3)); await t.down(...p); await t.move(...q, 10); await sleep(120); const got = await fn(); await t.up(); await sleep(150); return got; };
  await check('Undo with a beam in the hand only drops the beam', async () => { await wipe(); await pull([-4, -1], [-9, -3]); const n = (await S()).steps, p = await joint(4, -1), q = lift(await joint(9, -3)); await t.down(...p); await t.move(...q, 10); await sleep(100); await t.key('z', { ctrl: true }); const s = await S(); await t.up(); const b = await S(); return (s.tag === null && b.steps === n) || { s, b, n }; });
  await check('the time runs out: the beam in the hand is built', async () => { const n = await inHand(async () => { const a = await S(); await t.ev('__game.ctrl.msLeft=()=>400'); await sleep(250); await t.ev('delete __game.ctrl.msLeft'); return a; }); const b = await S(); return (b.beams === n.beams + 1 && await has([4, -1], [9, -3])) || { n: n.beams, b: b.beams, say: b.say }; });
  await check('Ready: the beam in the hand is in the plan', async () => { const got = await inHand(async () => t.ev('(()=>{const c=__game.ctrl;let p=null;c.setReady=(on,q)=>{p=q;return Promise.resolve(true)};__game.ready();delete c.setReady;return p&&p.build.map(o=>o.t).join()})()')); return got === 'beam' || got; });
  await check('a plan kept by the host arrives: the drag ends, and the plan is there', async () => {
    const got = await inHand(async () => { const h = await t.ev(`(()=>{const g=__game,m=g.ed.model,c=g.ctrl.state.online.client;m.version=0;const d=Object.getOwnPropertyDescriptor(c,'draft');Object.defineProperty(c,'draft',{configurable:true,value:{build:[{t:'beam',a:${key(-4, -1)},b:${key(-8, -3)},mat:'timber'}],orders:[]}});g.update();if(d)Object.defineProperty(c,'draft',d);else delete c.draft;return g.ptr.drag===null&&!g.ed.placing})()`); return h; });
    return (got && await has([-4, -1], [-8, -3]) && !await has([4, -1], [9, -3])) || got;
  });

  // --- off the ground
  await wipe();
  await check('Lift: the rig goes up, and stays in the picture', async () => { const a = await S(); await t.press('[data-do="lift"]'); await sleep(150); await rest(); const b = await S(), p = await joint(0, 0); return (Math.abs(a.y - b.y - 130) < 1 && b.ops === 0 && p[0] > 0 && p[0] < width && p[1] > 40 && p[1] < height) || { a: a.y, b, p }; });
  await check('building under the Core, up there', async () => {
    const a = await S(); await t.press('[data-tool="steel"]'); await rest();
    if (small) await look(0, 6, 1.4);
    for (const s of [-1, 1]) { await pull([2 * s, 2], [5 * s, 10]); await pull([-2 * s, 2], [5 * s, 10]); }
    const b = await S(); await picture('lifted');
    return (await has([2, 2], [5, 10]) && await has([-2, 2], [-5, 10]) && b.beams === a.beams + 4 && Math.abs(a.y - b.y) < 0.5) || { a, b };
  });
  await check('Set down: it stands on what was built', async () => { const a = await S(); await t.press('[data-do="lower"]'); await sleep(150); await rest(); const b = await S(); await picture('down'); return (b.high === 0 && b.y > a.y) || { a, b }; });
  await check('set down, the rig and the ground under it are clear of the buttons; legs without a brace say that they will fold', async () => {
    await wipe(); await t.press('[data-do="lift"]'); await sleep(150); await rest(); await t.ev(`(()=>{const e=__game.ed;for(const x of [-2,2])e.build({t:'beam',a:(2+128)*256+x+128,b:(9+128)*256+x+128,mat:'timber'});for(const x of [-2,2])e.build({t:'part',at:(9+128)*256+x+128,kind:'bigwheel',facing:0});__game.changed()})()`); await sleep(200);
    if (!small) await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera;e.owned=true;c.lookAt(e.rig.x+120,e.rig.y-60,3);__game.changed()})()'); await rest();
    await t.press('[data-do="lower"]'); await sleep(150); await rest(); await sleep(700); await picture('stands');
    const q = await t.ev('(()=>{const e=__game.ed,c=__game.pic.r.camera,row=document.querySelector("[data-do=lift]").getBoundingClientRect();return {foot:c.toScreenY(e.rig.y+e.body().low),top:c.toScreenY(e.rig.y-50),x:c.toScreenX(e.rig.x),row:row.top,right:document.querySelector("[data-do=mirror]").getBoundingClientRect().right}})()'), w = await labels();
    return (q.foot < (small && planned ? height : q.row) && q.top > 0 && q.x > 100 && q.x < width - 100 && /legs will fold: brace them crosswise/.test(w)) || { q, w };
  });
  await check('the grip pulls it up', async () => {
    await wipe(); const g = await t.ev('(()=>{const g=__game.ed.liftGrip;return g&&[g.x,g.y]})()'); if (!g) return 'no grip';
    const a = await S(); await t.down(...g); await t.move(g[0], Math.max(10, g[1] - 70), 10); await sleep(80); await t.up(); await sleep(150); await rest(); const b = await S();
    return (b.high > 8 && b.y < a.y - 8 && b.ops === 0) || { g, b };
  });
  // --- flying: the first rig weighs about 290, two thrusters just carry it
  const word = () => t.ev('document.querySelector("[data-fly]")?.innerText.replace(/\\s+/g," ")??""');
  await check('a thruster is put on without asking for a direction, and the row says whether the rig flies', async () => {
    await wipe(); await look(0, 0, small ? 1.6 : 2.2); const out = [await word()];
    await t.press('[data-tool="thruster"]'); await t.tap(...await joint(2, 2)); out.push(await word()); await picture('fly-one');
    await t.tap(...await joint(-2, 2)); out.push(await word()); await picture('fly-two');
    const s = await S(), up = await t.ev('__game.ed.model.rig.parts.filter(p=>p.kind==="thruster").every(p=>p.facing===90)&&__game.ed.handle===null');
    return (out[0] === '' && /^Too heavy to fly: lifts \d+ of \d+ One more thruster/.test(out[1]) && /^Flies: \d+ s on a full tank$/.test(out[2]) && up && s.parts.filter((p) => /thruster/.test(p)).length === 2) || { out, up, parts: s.parts, say: s.say };
  });
  await check('a tank more: more seconds, and Undo takes them back', async () => {
    const n = async () => Number(/(\d+) s/.exec(await word())?.[1]), a = await n(); await t.press('[data-tool="tank"]'); await t.tap(...await joint(0, 2)); const b = await n(); await picture('fly-tank'); await t.press('[data-do="undo"]'); const c = await n();
    return (b > a * 1.3 && c === a) || { a, b, c, say: (await S()).say };
  });
  await check('no room for it: said at the hand, and at the rig afterwards', async () => {
    // (Most places have room: then nothing may be said.)
    await wipe(); await look(0, 6, small ? 1.2 : 1.6); await t.press('[data-tool="cable"]'); await sleep(100); await rest();
    const s = await pull([0, 2], [0, 22], async () => { await sleep(500); return S(); }), b = await S(); await rest(); await sleep(200);
    const dx = await t.ev('Math.round(__game.ed.ground.x-__game.ed.first)'), words = await t.ev('__game.ed.labels.placed.map(l=>l.text).join("|")');
    return (Math.abs(dx) < 30 ? !s.tag?.warn && !/No room/.test(words) : /No room here/.test(s.tag?.warn ?? '') && /No room where it was/.test(words)) || { dx, tag: s.tag, words, b: b.say };
  });
  if (!touch) {
    await check('keys: L, Page Up, Page Down', async () => {
      await wipe(); const out = [];
      for (const k of ['l', 'PageUp', 'PageDown', 'l']) { await t.key(k); await rest(); out.push(Math.round((await S()).high)); }
      return out.join() === '130,195,130,0' || out;
    });
    await check('the mouse over a beam shows where it can be joined', async () => {
      await wipe(); const p = await joint(4, 1); await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }); await sleep(150); await picture('hover');
      return await t.ev(`__game.ed.hoverAt?.spot?.k===${key(4, 1)}`);
    });
  }
  if (planned) await check('a shot sets it down by itself', async () => { await wipe(); await t.press('[data-do="lift"]'); await sleep(100); await rest(); await t.ev(`(()=>{const e=__game.ed,id=e.addOrder('fire','p${key(0, -5)}',120);e.selectOrder(id);__game.changed()})()`); await sleep(200); return (await S()).high === 0; });
  await check('Ready sets it down by itself', async () => {
    await wipe(); await t.press('[data-do="lift"]'); await sleep(100); await rest(); const a = await S();
    // (The battle of a round with bots alone would begin at once: it is only asked for, not begun.)
    await t.ev('__game.ed.host.mayEdit=()=>false'); await t.until('__game.ed.high===0', 4000); const b = await S();
    return (a.high === 130 && b.high === 0) || { a: a.high, b: b.high };
  });
  console.log(t.errors.length ? `page errors: ${t.errors.slice(0, 3).join(' | ')}` : 'no page errors');
} catch (e) { failed++; console.log(`stopped: ${e.message}`); }
await t.close();
console.log(`${passed} passed, ${failed} failed (${touch ? 'touch' : 'mouse'}, ${width} x ${height})`);
process.exit(failed || t.errors.length ? 1 : 0);
