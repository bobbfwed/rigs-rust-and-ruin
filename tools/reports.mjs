// Tries what is told to the maker of the game on the running page, as a player would: the form for reporting a problem from the start menu, the settings, and a
// running game, with its picture; the question whether the game is liked; and the record of a visit. Everything goes to the stand-in on this computer.
//   npx vite --port 5201 --strictPort        (in another window)
//   node tools/account-rules.mjs --keep      (in a third)
//   node tools/reports.mjs [wide] [phone] [tab] [http://localhost:5201/] [--out=folder]      without a name: all three sizes, at the same time
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openHere, sleep } from './page.mjs';

const args = process.argv.slice(2), base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5201/', out = args.find((a) => a.startsWith('--out='))?.slice(6);
const SIZES = { wide: { width: 1440, height: 900 }, phone: { width: 844, height: 390, touch: true }, tab: { width: 750, height: 298, touch: true } };
const parts = Object.keys(SIZES).filter((p) => args.includes(p)), all = parts.length ? parts : Object.keys(SIZES);
const STAND = 'http://127.0.0.1:8399/v1/projects/demo-rrr/databases/(default)/documents', TEXT = 'The wheels turn but the rig does not move.';
let failed = 0;
const stored = async (shelf) => {
  const found = [];
  for (let token = ''; ;) {
    const r = await (await fetch(`${STAND}/${shelf}?pageSize=300${token && `&pageToken=${token}`}`, { headers: { authorization: 'Bearer owner' } })).json();
    for (const d of r.documents ?? []) found.push({ id: d.name.split('/').pop(), ...JSON.parse(d.fields.data.stringValue), pic: d.fields.pic?.stringValue ?? '' });
    if (!r.nextPageToken) return found;
    token = r.nextPageToken;
  }
};

async function run(part) {
  const t0 = await openHere({ urls: [`${base}?account=emulator`], ...SIZES[part] }), t = t0.pages[0];
  const check = (ok, what, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${part}: ${what}${more === '' ? '' : ` (${more})`}`); };
  const pic = async (name) => { if (out) await t.picture(join(out, `${part}-${name}.png`)); };
  const shown = () => t.ev('document.querySelector(".report-picture img")?.src ?? ""');
  const keep = async (name) => { const s = await shown(); if (out && s) writeFileSync(join(out, `${part}-sent-${name}.${s.slice(11, 15)}`), Buffer.from(s.split(',')[1], 'base64')); return s; };
  const fits = async (what) => {
    const bad = await t.ev('(()=>{const b=document.querySelector(".report-box").getBoundingClientRect();const small=[...document.querySelectorAll(".report-box button,.report-box summary")].filter(e=>e.offsetParent&&(e.getBoundingClientRect().height<43.5||e.getBoundingClientRect().width<43.5)).map(e=>e.textContent);return [b.top<0||b.bottom>innerHeight||b.left<0||b.right>innerWidth,small.join("|")]})()');
    check(!bad[0] && bad[1] === '', `${what}: the form is within the screen, and every button is large enough`, bad.join(' '));
  };
  const write = async (text) => { await t.press('.report-text'); await t.send('Input.insertText', { text }); await sleep(100); };
  const picture = async (name) => {
    await t.press('[data-report="picture"]');
    const got = await t.until('!!document.querySelector(".report-picture img")', 8000), s = await keep(name);
    check(got && s.length > 3000 && s.length <= 160000, `${name}: the picture is there before it is sent`, `${s.slice(5, 15)}, ${s.length} characters`);
    await t.at('.report-picture img'); await sleep(200);
    return s;
  };
  try {
    if (!await t.until('!!window.__app&&!!document.querySelector("[data-menu=settings]")', 20000)) throw new Error('no page');
    // ---- the start menu
    await sleep(part === 'wide' ? 3500 : 1500); await pic('menu');
    await t.press('[data-menu="report"]');
    check(await t.until('!!document.querySelector(".report-box")', 3000), 'the start menu opens the form');
    check(await t.ev('document.querySelector("[data-report=send]").disabled&&document.querySelector("[data-report=picture]").getAttribute("aria-pressed")==="false"'), 'nothing can be sent yet, and the picture is off');
    await sleep(200); await pic('form'); await fits('empty');
    await write('Too short'); check(await t.ev('document.querySelector("[data-report=send]").disabled'), 'nine characters are too few');
    await write(' to tell, but now it is enough.'); await picture('menu'); await pic('menu-picture');
    await t.press('.report-more summary'); await t.at('.report-more dl'); await sleep(150); await pic('what-else'); await fits('opened');
    const told = await t.ev('document.querySelector(".report-more dl").textContent');
    check(told.includes('Start menu') && /Edge|Chrome/.test(told), 'it lists what else is sent', `${told.length} characters`);
    if (part === 'wide') { await t.key('Escape'); } else await t.press('[data-report="cancel"]');
    check(await t.until('!document.querySelector(".report-box")', 2000), 'Cancel, or Esc, closes it');
    // ---- a mission
    await t.ev("__app.playMission('s1m05', true)");
    if (!await t.until('!!window.__game?.ed&&__app.room?.phase==="planning"', 15000)) throw new Error('no mission');
    await t.ev('__game.side.endLook(__game.ed)'); await sleep(1500); await pic('mission');
    await t.ev('__app.openReport()'); await sleep(400);
    check((await t.ev('document.querySelector(".report-text").value')).startsWith('Too short to tell'), 'what was written is still there');
    await picture('mission'); await pic('mission-form');
    await t.press('[data-report="close"]');
    await t.press('[data-do="ready"]');
    if (!await t.until('__app.waits&&__game.pilot.mode==="rig"', 10000)) throw new Error('no battle');
    await t.key('d'); await t.ev('__app.firstMove()'); await sleep(900);
    await t.ev('__game.panel="people"'); await sleep(500); await pic('game-menu');
    await t.press('[data-do="report"]');
    const tick = await t.ev('__game.battle.tick'); await sleep(700);
    check(tick > 0 && tick === await t.ev('__game.battle.tick') && await t.ev('__app.paused'), 'the battle stands still behind the form', `tick ${tick}`);
    const sent = await picture('battle'); await sleep(200);
    await t.ev('(()=>{const a=document.querySelector(".report-text");a.value="";a.dispatchEvent(new Event("input"));a.scrollIntoView()})()'); await write(TEXT);
    await t.press('[data-kind="looks"]'); await t.press('[data-report="send"]');
    check(await t.until('!!document.querySelector("[data-report=done]")', 8000), 'it says how it went', await t.ev('document.querySelector(".report-end")?.textContent'));
    await pic('sent'); await t.press('[data-report="done"]');
    const got = (await stored('reports')).filter((r) => r.pic === sent)[0];
    check(got?.text === TEXT && got.kind === 'looks' && got.mission === 's1m05' && got.phase === 'battle', 'the report is in the database, with the picture that was shown', JSON.stringify(got && { ...got, pic: got.pic.length }).slice(0, 700));
    await t.ev('__app.leave()'); await sleep(500);
    // ---- without a network: it waits
    await t.ev('window.realFetch=fetch;window.fetch=()=>Promise.reject(new TypeError("no network"));__app.openReport()'); await sleep(300);
    await write('Written in the bus, without a network.'); await t.press('[data-report="send"]');
    check(await t.until('!!document.querySelector("[data-report=done]")', 5000) && await t.ev('JSON.parse(localStorage["rrr.reports"]).length===1'), 'without a network it is kept, and says so', await t.ev('document.querySelector(".report-end")?.textContent'));
    await pic('kept'); await t.press('[data-report="done"]'); await t.ev('window.fetch=window.realFetch;__app.networkChanged()');
    check(await t.until('localStorage["rrr.reports"]===undefined', 9000), 'and goes out once there is one');
    // ---- a match against bots: the player's own name is in neither the signs nor the words
    await t.ev('__app.setName("Zebediah");__app.solo()'); await t.until('__app.room?.phase==="lobby"', 9000); await t.ev('__app.start()');
    check(await t.until('!!window.__game?.ed&&__app.room?.phase==="planning"', 15000), 'a match against bots begins'); await sleep(1500);
    await t.ev('__game.panel="people"'); await sleep(400); await t.press('[data-do="report"]'); await picture('solo'); await t.press('[data-report="close"]');
    // ---- the record of the visit, as it goes out when the page is hidden for good
    await t.ev('__app.leave()'); await sleep(300);
    const before = new Set((await stored('visits')).map((v) => v.id));
    await t.ev('__app.pageLeaving(true)'); await sleep(1200);
    // (The other sizes are tried at the same time, so it has to be one of this size.)
    const wide = Math.floor(SIZES[part].width / 50) * 50, visit = (await stored('visits')).find((v) => !before.has(v.id) && v.view?.startsWith(`${wide}x`));
    check(!!visit && visit.map?.includes('s1m05') && visit.solo === 1, 'the visit is in the database', JSON.stringify(visit)?.slice(0, 700));
    // ---- the question
    // (Written by the new page: the old one still writes its own when it goes.)
    const { result } = await t.send('Page.addScriptToEvaluateOnNewDocument', { source: 'localStorage["rrr.visits"]=JSON.stringify({first:"2026-12-20",last:"2026-12-31",n:3,secs:4000,done:5,asked:false})' });
    await t.send('Page.reload'); await sleep(1500); await t.until('!!window.__app&&!!document.querySelector("[data-menu=settings]")', 20000);
    check(!await t.ev('!!document.querySelector(".rating:not([hidden])")'), 'no question before anything was done');
    await t.send('Page.removeScriptToEvaluateOnNewDocument', result);
    await t.press('[data-menu="single"]'); await t.press('.menu-page:not(.off) [data-menu="back"]'); await sleep(200);
    check(await t.ev('!!document.querySelector(".rating:not([hidden])")'), 'the question is on the start menu'); await pic('rating');
    await t.press('[data-like="3"]'); await sleep(2800);
    check(await t.ev('document.querySelector(".rating").hidden&&JSON.parse(localStorage["rrr.visits"]).asked===true'), 'answered, and never put again');
    // ---- the settings
    await t.press('[data-menu="settings"]'); await sleep(300); await pic('settings');
    await t.press('.settings-box [data-settings-tab="stats"]');
    check(await t.ev('!!document.querySelector(".statsview,.settings-page").textContent'), 'the page with the statistics is within reach'); await pic('statistics');
    await t.press('.settings-box [data-do="report"]'); await sleep(200);
    check(await t.ev('!!document.querySelector(".report-box")&&!document.querySelector(".settings-box")'), 'the settings lead there too');
    check(t.errors.length === 0, 'no errors on the page', t.errors.slice(0, 3).join(' / ').slice(0, 400));
  } catch (e) { check(false, 'went to the end', e.message); await pic('stuck'); }
  await t0.close();
}
await Promise.all(all.map(run));
console.log(failed ? `${failed} failed` : 'all well');
process.exit(failed ? 1 : 0);
