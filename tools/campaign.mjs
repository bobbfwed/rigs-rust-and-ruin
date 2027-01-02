// The campaign on the running page, with real mouse or touch input: the menu, the list, a mission from the first wheel to the
// card, giving up in the middle, what is still there after a reload, designs, the file, and what stays closed.
//   node tools/campaign.mjs [mouse|touch] [http://localhost:5173/] [--size=844x390] [--picture=<folder>] [--only=play|keep]
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingers, openPage, sleep } from './page.mjs';

const args = process.argv.slice(2), touch = args.includes('touch'), opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/', folder = opt('picture'), who = touch ? 'touch' : 'mouse';
const [width, height] = (opt('size') ?? (touch ? '844x390' : '1440x900')).split('x').map(Number);
let failed = 0, passed = 0;
const pages = [];

async function open(query = '') {
  // (Its real storage: a page that is opened again must find everything.)
  const t = await openPage({ url: `${base}?debug${query}`, touch, width, height });
  pages.push(t);
  t.check = async (name, fn) => {
    let ok = false, why = '';
    try { const r = await fn(); ok = r === true; if (!ok) why = JSON.stringify(r); } catch (e) { why = e.message; }
    if (ok) passed++; else { failed++; if (folder) await t.picture(`${folder}/campaign-fail-${who}-${failed}.png`); }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${why ? `   ${why.slice(0, 400)}` : ''}`);
  };
  t.pic = (n) => (folder ? t.picture(`${folder}/${width}x${height}-${n}.png`) : null);
  t.screen = (s) => t.until(`window.__app?.screen==="${s}"&&document.body.dataset.screen==="${s}"`, 20000);
  t.joint = (dx, dy) => t.ev(`(()=>{const c=__game.pic.r.camera,r=__game.ed.rig;return [c.toScreenX(r.x+${dx}*10),c.toScreenY(r.y+${dy}*10)]})()`);
  t.rest = () => t.until('(()=>{const c=__game.pic.r.camera;return Math.abs(c.tk/c.k-1)<.002&&Math.hypot(c.tx-c.x,c.ty-c.y)*c.k<.6})()', 8000);
  t.building = () => t.until('__app.room?.phase==="planning"&&!!window.__game?.ed&&!__game.summary', 20000);
  t.parts = () => t.ev('__game.ed.model.rig.parts.map(p=>p.kind+p.at).sort().join()');
  t.state = (goal) => t.ev(`document.querySelector('[data-goal="${goal}"]')?.dataset.state`);
  /** Two wheels on the feet of the cradle, by the shop. */
  t.wheels = async () => { for (const x of [-2, 2]) { await t.press('[data-tool="wheel"]'); await sleep(150); await t.rest(); await t.tap(...await t.joint(x, 2)); await sleep(200); } };
  t.go = async () => { await t.press('[data-do="ready"]'); await t.until('__app.waits', 10000); await t.ev('__app.firstMove()'); if (!await t.until('__app.room.phase==="battle"&&__game.battle?.tick>15', 10000)) throw new Error('no battle'); };
  /** To the right, with the key or the thumb, until `js` is true. */
  t.drive = async (js, ms = 40000) => {
    if (!touch) {
      const k = (type) => t.send('Input.dispatchKeyEvent', { type, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      await k('rawKeyDown'); const ok = await t.until(js, ms); await k('keyUp'); return ok;
    }
    const f = fingers(t), p = await t.ev('(()=>{const r=document.querySelector(".pilot-stick span").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()');
    await f.down(1, ...p); await f.slide(1, p[0] + 40, p[1]);
    const end = Date.now() + ms; let ok = false;
    while (!ok && Date.now() < end) { await f.tremble(200, 2); ok = await t.ev(js); }
    await f.up(1); return ok;
  };
  if (!await t.until('!!window.__app&&!!document.body.dataset.screen', 30000)) throw new Error('the page did not come');
  await sleep(300);
  return t;
}

/** From the menu to the second mission. */
async function play() {
  const t = await open();
  await t.check('the menu has the campaign, before playing against bots', async () => await t.menu('single') && await t.ev('(()=>{const a=document.querySelector("[data-menu=campaign]"),b=document.querySelector("[data-menu=solo]");return a.getBoundingClientRect().height>=44&&(a.compareDocumentPosition(b)&4)>0&&/start here/i.test(a.textContent)})()'));
  await t.pic('menu');
  await t.check('it opens the list, without a name', async () => { await t.menu('campaign'); return await t.screen('campaign') && await t.ev('document.querySelectorAll("[data-section]").length===4'); });
  await sleep(500); await t.pic('list');
  await t.check('each section says how many cogs and how many missions are done', () => t.ev('[...document.querySelectorAll("[data-section]")].every(e=>/0\\s*\\/\\s*\\d+\\s*cogs/.test(e.innerText.replace(/\\s+/g," "))&&/0\\s*\\/\\s*\\d+\\s*completed/.test(e.innerText.replace(/\\s+/g," ")))||[...document.querySelectorAll("[data-section]")].map(e=>e.innerText)'));
  await t.check('a tap on the first section opens its missions', async () => { await t.press('[data-section="0"]'); return await t.until('__app.state.section===0&&!!document.querySelector(".mission")', 4000); });
  await sleep(400); await t.pic('section');
  await t.check('the first mission stands out, its cogs are dim, and it can be tapped', () => t.ev('(()=>{const m=document.querySelector(".mission.next");return m?.dataset.mission===__app.campaign.ids[0]&&m.querySelectorAll(".cog").length===4&&!m.querySelector(".cog.on")&&m.getBoundingClientRect().height>=44})()'));
  await t.check('a closed section says how many cogs are missing, and nothing in it opens', async () => {
    const locked = await t.ev('(()=>{const id=[...document.querySelectorAll("[data-mission]")].find(m=>m.dataset.open==="false")?.dataset.mission;if(id)__app.playMission(id);__app.playMission("s2m01");return !!id})()'); await sleep(300);
    const still = await t.ev('__app.screen') === 'campaign'; await t.press('[data-do="to-sections"]'); await sleep(200);
    const gate = await t.ev('document.querySelector("[data-section=\\"1\\"] [data-gate]")?.textContent');
    await t.press('[data-section="1"]'); await sleep(200); const shut = await t.ev('__app.state.section===null'); await t.press('[data-section="0"]'); await sleep(300);
    return (/^\d+ more cogs? from Scrapyard$/.test(gate) && locked && still && shut) || [gate, locked, still, shut];
  });
  await t.check('the first mission opens on the screen for building', async () => { await t.press('[data-mission="s1m01"]'); return await t.screen('game') && await t.building(); });
  await t.check('at the first visit the whole map is shown, rig and flag at once, and then the rig', async () => {
    const both = await t.until('(()=>{const c=__game.pic.r.camera,z=__game.mission.goal.zone,r=__game.ed.rig;return c.held&&c.led===0&&[r.x,z.x,z.x+z.w].every(x=>c.toScreenX(x)>c.padL&&c.toScreenX(x)<c.w-c.padR)})()', 6000), back = await t.until('Math.abs(__game.pic.r.camera.x-__game.ed.rig.x)<200&&!__game.side.looking', 9000);
    return (both && back) || [both, back];
  });
  await t.rest(); await t.pic('build');
  await t.check('nothing of a match: no players, chat, round or limit; the shop has what the mission sells', async () => {
    const r = await t.ev('[!!document.querySelector(".people,.chat-btn,[data-panel=clock]"),[...document.querySelectorAll(".side [data-tool]")].map(e=>e.dataset.tool).join(),document.querySelector("[data-title] b").textContent,document.querySelectorAll("[data-goal]").length,[...document.querySelectorAll("[data-goal]")].every(e=>e.getAttribute("aria-label").length>8&&e.getBoundingClientRect().height>=44)]');
    return (!r[0] && r[1] === 'timber,steel,wheel,cut' && r[2] === 'Baby Steps' && r[3] === 4 && r[4]) || r;
  });
  await t.check('a tap on a sign says what it means', async () => { await t.press('[data-goal="goal"]'); return /flag/.test(await t.ev('__game.toast.textContent')); });
  await t.check('Goal shows the flag, My rig comes back', async () => { await t.press('[data-do="goal"]'); await t.rest(); const a = await t.ev('__game.pic.r.camera.x-__game.ed.rig.x'); await t.press('[data-do="view"]'); await t.rest(); const b = await t.ev('Math.abs(__game.pic.r.camera.x-__game.ed.rig.x)'); return (a > 600 && b < 200) || [a, b]; });
  await t.check('two wheels, and the coin counts them', async () => { await t.wheels(); const n = await t.ev('__game.ed.model.rig.parts.length'), c = await t.ev('document.querySelector("[data-goal=c3]").textContent'); return (n === 2 && /^80\/50/.test(c)) || [n, c]; });
  await t.check('Go: the battle runs, and the clock of the challenge with it', async () => { await t.go(); const a = await t.ev('document.querySelector("[data-goal=c2] b").textContent'); await sleep(2300); const b = await t.ev('document.querySelector("[data-goal=c2] b").textContent'); return a > b || [a, b]; });
  await t.pic('battle');
  await t.check('Again in the middle: the next try runs at once, with the same rig and without building', async () => {
    const was = await t.ev('__app.room.match.round');
    if (touch) await t.press('[data-do="again"]'); else await t.key('r');
    await t.until(`__app.waits&&__app.room.match.round===${was + 1}`, 6000); await t.ev('__app.firstMove()');
    const on = await t.until(`__app.room.phase==="battle"&&__app.room.match.round===${was + 1}&&__game.battle?.tick>5&&__game.battle.tick<200`, 6000);
    return (on && await t.ev('__game.battle.rigs[0].parts.length') === 2 && await t.ev('!document.querySelector("[data-do=ready],.confirm-box,[data-sheet]")')) || await t.ev('[__app.room.phase,__app.room.match.round,__game.battle?.tick]');
  });
  await t.pic('again');
  await t.check('Rig in the middle: one press, no question, back to building, and the rig is there', async () => {
    if (touch) await t.press('[data-do="build"]'); else await t.key('b');
    return (await t.building() && await t.ev('__game.ed.model.rig.parts.length') === 2 && await t.ev('!document.querySelector(".confirm-box,[data-sheet]")')) || 'not building';
  });
  await t.check('what was built can still be undone, and done again', async () => { await t.press('[data-do="undo"]'); const a = await t.ev('__game.ed.model.rig.parts.length'); await t.press('[data-do="redo"]'); return (a === 1 && await t.ev('__game.ed.model.rig.parts.length') === 2) || a; });
  await t.check('a try that comes to nothing: the card says why, and leads to building or straight into the next try', async () => {
    await t.go(); await t.ev('(()=>{const c=__game.battle;c.mission.def.secs*1;c.world.rigHp[0]=0;c.world.rigAlive[0]=0})()');
    if (!await t.until('!!document.querySelector("[data-sheet=try]")', 60000)) return 'no card';
    await sleep(500); await t.pic('card-lost');
    const r = await t.ev('(()=>{const c=document.querySelector("[data-sheet=try]");return [c.dataset.won,c.querySelector("h2").textContent,c.querySelector(".words").textContent.length>10,!!c.querySelector("[data-do=next]"),c.querySelector("[data-do=again]").classList.contains("btn-warm")]})()');
    if (r[0] !== 'false' || r[1] !== 'The Core is lost' || !r[2] || r[3] || !r[4]) return r;
    await t.press('[data-do="build"]'); if (!await t.building()) return 'not building';
    await t.go(); await t.ev('(()=>{const c=__game.battle;c.world.rigHp[0]=0;c.world.rigAlive[0]=0})()');
    if (!await t.until('!!document.querySelector("[data-sheet=try]")', 60000)) return 'no second card';
    await sleep(500); await t.press('[data-do="again"]');
    await t.until('__app.waits', 6000); await t.ev('__app.firstMove()');
    return await t.until('__app.room.phase==="battle"&&__game.battle?.tick>5&&!document.querySelector("[data-sheet]")', 6000) || 'no new battle';
  });
  await t.check('to the flag: won', async () => { return await t.drive('!!__game.battle?.mission?.won'); });
  await t.check('the card: won, with cogs, time and money', async () => {
    if (!await t.until('document.querySelector("[data-sheet=try]")?.dataset.won==="true"', 15000)) return 'no card';
    await sleep(1700); await t.pic('card-won');
    const r = await t.ev('(()=>{const c=document.querySelector("[data-sheet=try]"),b=c.getBoundingClientRect();return [[...c.querySelectorAll("[data-cog]")].map(e=>e.dataset.has).join(),!!c.querySelector("[data-time]"),b.top>=0&&b.bottom<=innerHeight,[...c.querySelectorAll("button")].every(e=>e.getBoundingClientRect().height>=44)]})()');
    return (/^true,(true|false),(true|false),false$/.test(r[0]) && r[1] && r[2] && r[3]) || r;
  });
  await t.check('Next mission, in the same screen', async () => { await t.press('[data-do="next"]'); return await t.until('!!__app.mission&&__app.mission!=="s1m01"', 8000) && await t.building() && await t.ev('__game.ed.state.mission===__app.mission'); });
  await t.check('Missions leads back to the list, which has the cogs', async () => { await t.press('[data-do="menu"]'); await t.press('[data-do="leave"]'); await t.screen('campaign'); return await t.ev('document.querySelectorAll("[data-mission=s1m01] .cog.on").length>=1&&Number(document.querySelector("[data-cogs]").dataset.cogs)===__app.campaign.sections()[0].cogs'); });
  await sleep(400); await t.pic('list-later');
  await t.check('Back goes from a mission to its section, to the sections, and to the menu', async () => {
    await t.press('[data-mission="s1m01"]'); await t.screen('game'); await t.building(); await sleep(300);
    await t.ev('history.back()'); const a = await t.screen('campaign') && await t.ev('__app.state.section===0'); await t.press('.topbar-title'); await sleep(200);
    await t.ev('history.back()'); const c = await t.until('__app.state.section===null&&__app.screen==="campaign"', 3000); await t.press('.topbar-title'); await sleep(200);
    await t.ev('history.back()'); const b = await t.screen('menu');
    return (a && b && c && await t.ev('/\\d+ of \\d+ cogs/.test(document.querySelector("[data-menu=campaign]").textContent)')) || [a, b];
  });
  await t.check('no page errors', async () => t.errors.length === 0 || t.errors.slice(0, 3));
}

/** What is still there later, designs, and the file. */
async function keep() {
  const t = await open('&mission=s1m01'), dir = mkdtempSync(join(tmpdir(), 'rrr-campaign-'));
  try {
    await t.check('a mission by its address', async () => await t.screen('game') && await t.building());
    await t.ev('__game.side.endLook(__game.ed)'); await t.rest();
    await t.wheels();
    const built = await t.parts();
    await t.check('after a reload the rig is still there', async () => {
      await t.until('(__app.campaign.mission("s1m01").build?.length??0)===2', 5000);
      await t.send('Page.reload'); await sleep(1500);
      return (await t.screen('game') && await t.building() && built.length > 10 && await t.parts() === built) || [built, await t.parts()];
    });
    await sleep(500);
    await t.check('the rig is saved as a design under a name', async () => {
      await t.press('[data-do="menu"]'); await t.press('[data-design-name]'); await t.send('Input.insertText', { text: 'Rollo' }); await t.press('[data-do="design-save"]'); await sleep(300);
      await t.pic('designs');
      return await t.ev('__app.campaign.designs.length===1&&!!document.querySelector("[data-design=Rollo] svg")');
    });
    await t.check('Reset rig gives the first rig, and Undo brings the other back', async () => { await t.press('[data-do="close"]'); await t.press('[data-do="start-over"]'); await sleep(200); const a = await t.parts(); await t.press('[data-do="undo"]'); return (a === '' && await t.parts() === built) || a; });
    await t.check('the design is built again with one press', async () => { await t.press('[data-do="start-over"]'); await t.press('[data-do="menu"]'); await t.press('[data-design="Rollo"] [data-do="design-load"]'); await sleep(200); return await t.parts() === built; });
    await t.check('a design that does not fit says why', async () => {
      await t.ev('__app.campaign.saveDesign({...__game.ed.model.rig,parts:[{at:33406,kind:"howitzer",facing:90,wear:0}]},"Dream")'); await t.press('[data-do="menu"]'); await sleep(200);
      const s = await t.ev('document.querySelector("[data-design=Dream] small").textContent'); await t.press('[data-design="Dream"] [data-do="design-delete"]'); await t.press('[data-confirm-ok]'); await sleep(200);
      return (/howitzer/.test(s) && await t.ev('__app.campaign.designs.length===1')) || s;
    });
    await t.press('[data-do="close"]');
    await t.go(); await t.drive('!!__game.battle?.mission?.won');
    await t.until('!!document.querySelector("[data-sheet=try]")', 15000); await sleep(400); await t.press('[data-do="missions"]'); await t.screen('campaign'); await sleep(400);
    await t.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
    let file = '';
    await t.check('the campaign as a file', async () => {
      await t.ev('__app.openSection(null)'); await sleep(200); await t.press('[data-do="save-file"]');
      for (let i = 0; i < 40 && !file; i++) { await sleep(100); file = readdirSync(dir).find((f) => f.endsWith('.json')) ?? ''; }
      return (file !== '' && /Rollo/.test(readFileSync(join(dir, file), 'utf8'))) || 'no file';
    });
    const u = await open();
    await u.menu('campaign'); await u.screen('campaign');
    await u.check('loaded into an empty browser it brings cogs and design, and says so', async () => {
      const el = await u.send('Runtime.evaluate', { expression: 'document.querySelector(".file-pick")' });
      await u.send('DOM.enable'); await u.send('DOM.setFileInputFiles', { files: [join(dir, file)], objectId: el.result.result.objectId }); await sleep(600);
      await u.pic('file-loaded');
      const said = await u.ev('document.querySelector("[data-said]").textContent');
      return (/^1 mission, \d cogs?, and 1 design added\.$/.test(said) && await u.ev('__app.campaign.designs[0].name==="Rollo"&&__app.campaign.cogs.have>=1')) || said;
    });
    for (const p of [t, u]) await p.check('no page errors', async () => p.errors.length === 0 || p.errors.slice(0, 3));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const only = opt('only');
try {
  await Promise.all([only !== 'keep' ? play() : null, only !== 'play' ? keep() : null]);
} catch (e) { failed++; console.log(`FAIL  ${e.stack}`); } finally { for (const p of pages) await p.close(); }
console.log(`${passed} passed, ${failed} failed (${who})`);
process.exit(failed ? 1 : 0);
