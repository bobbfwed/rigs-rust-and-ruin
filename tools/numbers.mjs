// Fills the stand-in on this computer with made-up visits, sums of days, and reports, and opens numbers.html on them as the maker of the game.
//   npx vite --port 5201 --strictPort        (in another window)
//   node tools/account-rules.mjs --keep      (in a third)
//   node tools/numbers.mjs [http://localhost:5201/] [--out=folder]
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openPage, sleep } from './page.mjs';

const args = process.argv.slice(2), base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5201/', out = args.find((a) => a.startsWith('--out='))?.slice(6);
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), HOST = 'http://127.0.0.1:8399', DOCS = `${HOST}/v1/projects/demo-rrr/databases/(default)/documents`, owner = { authorization: 'Bearer owner', 'content-type': 'application/json' };
let failed = 0;
const check = (ok, what, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more === '' ? '' : ` (${more})`}`); };
// The same numbers every time, so that two pictures can be compared.
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216; };
const of = (...list) => list[Math.floor(rnd() * list.length)], upTo = (n) => Math.floor(rnd() * n), day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

const dir = mkdtempSync(join(tmpdir(), 'rrr-numbers-'));
await build({ stdin: { contents: "export { placeId, plainJson } from './src/stats/slots'; export { missionsText, tidyVisit } from './src/stats/visit'; export { parcelFields, parcelOf } from './src/stats/reports';", resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: join(dir, 'm.mjs'), logLevel: 'warning' });
const game = await import(pathToFileURL(join(dir, 'm.mjs')).href);
rmSync(dir, { recursive: true, force: true });

/** Past the rules, as the console does it: also old days, which no player could write any more. */
async function put(list) {
  const value = (v) => (typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v });
  for (let i = 0; i < list.length; i += 200) {
    const writes = list.slice(i, i + 200).map(([name, fields]) => ({ update: { name: `projects/demo-rrr/databases/(default)/documents/${name}`, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, value(v)])) } }));
    const r = await fetch(`${DOCS}:commit`, { method: 'POST', headers: owner, body: JSON.stringify({ writes }) });
    if (!r.ok) throw new Error(await r.text());
  }
}
const DEVICES = [['phone', 'Pixel 8', 'Android 16', 'Chrome 143', 17, 24], ['phone', 'SM-A145F', 'Android 14', 'Chrome 142', 34, 88], ['phone', 'iPhone', 'iOS 19', 'Safari 19', 17, 19], ['tablet', 'iPad', 'iOS 18', 'Safari 18', 17, 22], ['computer', '', 'Windows 11', 'Firefox 146', 17, 18], ['computer', '', 'Windows 10', 'Edge 143', 17, 30], ['phone', 'moto g24', 'Android 14', 'Chrome 140', 40, 130]];
function visit() {
  const [kind, model, sys, web, ms, slow] = of(...DEVICES), age = of('first', 'first', '1d', '2-6d', '1-4w', '4w+'), got = Math.floor(rnd() ** 2 * 14), from = upTo(6), map = [];
  for (let i = 0; i <= got; i++) { const hard = from + i > 7, won = i < got || rnd() < 0.4 ? 1 : 0; map.push({ id: `s${1 + Math.floor((from + i) / 15)}m${String(((from + i) % 15) + 1).padStart(2, '0')}`, tries: 1 + upTo(hard ? 9 : 3), won, cogs: won ? 1 + upTo(3) : 0, before: age !== 'first' && rnd() < 0.3 }); }
  const build = upTo(20) + 1, battle = upTo(14) + 1, menu = upTo(4), bot = rnd() < 0.3 ? 1 + upTo(2) : 0, saves = kind === 'phone' && rnd() < 0.25 ? 1 : 0;
  return game.tidyVisit({
    app: of('0.2.4', '0.2.5', '0.2.5', '0.2.10'), kind, model, sys, web, view: kind === 'computer' ? '1900x900' : '840x390', lang: of('en', 'en', 'de', 'es', 'fr'), by: kind === 'computer' ? of('mouse+keys', 'mouse+keys', 'pad+mouse') : 'touch', from: of('direct', 'direct', 'invite', 'forum.example'),
    age, been: age === 'first' ? '1' : of('2-3', '4-10', '11-30'), gap: age === 'first' ? '' : of('1d', '1d', '2-6d', '1-4w'), set: of('', '', 'sound', 'touch+rim', 'keys'), map: game.missionsText(map), last: map.at(-1).id, hour: of(8, 12, 16, 17, 18, 19, 20, 20, 21, 22), inst: kind === 'phone' && rnd() < 0.4 ? 1 : 0, saves, calm: rnd() < 0.05 ? 1 : 0, art: saves && rnd() < 0.7 ? 2 : 1,
    min: build + battle + menu, build, battle, menu, solo: bot, soloEnd: bot ? upTo(bot + 1) : 0, code: rnd() < 0.1 ? 1 : 0, rounds: bot * 4, ms: ms + upTo(4), slow: slow + upTo(10), stalls: upTo(3), like: rnd() < 0.08 ? of(3, 3, 3, 2, 1) : 0, err: rnd() < 0.04 ? of('TypeError: x is undefined screen-4f.js:1:2042', 'QuotaExceededError: the store is full index-a1.js:3:99') : '', fail: rnd() < 0.03 ? 'timeout' : '',
  });
}
const places = new Map(), id = (shelf, d) => { const k = `${shelf}${d}`, n = places.get(k) ?? 0; places.set(k, n + 1); return `${shelf}/${game.placeId(shelf, d, n)}`; };
const visits = [], count = 700;
for (let i = 0; i < count; i++) {
  const ago = upTo(28), v = visit();
  visits.push([id('visits', day(ago)), { v: 1, data: game.plainJson(v) }]);
  // (Some of them go on after they were told.)
  if (rnd() < 0.2) visits.push([id('visits', day(ago)), { v: 1, data: game.plainJson({ app: v.app, kind: v.kind, model: v.model, sys: v.sys, web: v.web, more: 1, had: v.min, min: 6, build: 6 }) }]);
}
for (let i = 0; i < 40; i++) visits.push([id('visits', day(130 + upTo(20))), { v: 1, data: game.plainJson(visit()) }]);
await put(visits);
const pictures = out ? ['wide-sent-battle.webp', 'phone-sent-mission.webp', 'wide-sent-solo.webp'].flatMap((f) => { try { return [`data:image/webp;base64,${readFileSync(join(out, f)).toString('base64')}`]; } catch { return []; } }) : [];
const TEXTS = [['broken', 'The Go button did nothing after I came back to the game.'], ['looks', 'A wheel is drawn beside the beam.\nOnly on my phone.'], ['slow', 'It stutters as soon as two rigs burn.'], ['idea', 'A mission at the bottom of the sea would be nice.'], ['connect', '<b>Cannot</b> join my friend: "room not found".']];
await put(TEXTS.map(([kind, text], i) => {
  const [dk, model, sys, web] = DEVICES[i], d = day(i * 2);
  const report = { kind, text, app: i < 3 ? '0.2.5+3d0b171' : '0.2.4+e79ba25', at: `${d}T1${i}:20Z`, device: { kind: dk, model, sys, web, installed: false, view: '840x390', ratio: 0, mem: 0, cores: 0, lang: 'en', saves: i === 1, calm: false, art: 1 }, ms: 17, slow: 40, errors: i === 0 ? ['TypeError: x is undefined screen-4f.js:1:2042'] : [], screen: 'game', game: 'mission', phase: 'battle', round: 1, players: 1, bots: 0, host: true, live: true, teams: false, mission: 's1m05', map: 'm-s1m05', gravity: 'normal', seed: 12, rig: '', link: '', fail: '' };
  return [`reports/${d}-${String(80 + i)}`, game.parcelFields(game.parcelOf(report, pictures[i] ?? null))];
}));
await put([0, 1, 2, 3].map((ago) => [`days/${day(ago)}`, { players: 20 + upTo(30), fresh: upTo(9), phones: upTo(20), minutes: 200 + upTo(400), tries: 90 + upTo(200), missionWon: 60, cogs: 80, solo: 9, code: 4, open: 2, rounds: 40 }]));

const t = await openPage({ url: `${base}numbers.html?account=emulator`, width: 1280, height: 900 });
const pic = async (name, full = false) => {
  if (!out) return;
  const high = full ? Math.min(6000, await t.ev('document.documentElement.scrollHeight')) : 900;
  await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: high, deviceScaleFactor: 1, mobile: false });
  await sleep(200); await t.picture(join(out, `numbers-${name}.png`));
};
try {
  check(await t.until('document.querySelectorAll("#out button").length===2', 15000), 'asks who it is');
  // The stand-in lets anybody in with a made-up person; the page itself has only the windows of Google and GitHub.
  // (The very modules that the page has loaded: a second copy of them would not know its sign-in.)
  const uid = await t.ev(`(async()=>{const of=n=>performance.getEntriesByType('resource').map(e=>e.name).find(u=>u.includes(n)),[app,auth]=await Promise.all([import(of('firebase_app.js')),import(of('firebase_auth.js'))]);return (await auth.signInWithCredential(auth.getAuth(app.getApp('rrr')),auth.GoogleAuthProvider.credential(JSON.stringify({sub:'maker-${Date.now()}',email:'maker-${Date.now()}@example.com',email_verified:true,name:'Maker'})))).user.uid})()`);
  check(await t.until('document.querySelector("#out .bad")?.textContent.includes("may not read")', 8000), 'somebody else is told that the numbers are not for them');
  await fetch(`${DOCS}/admins/${uid}`, { method: 'PATCH', headers: owner, body: JSON.stringify({ fields: { is: { booleanValue: true } } }) });
  await t.press('[data-open="days"]'); check(await t.until('document.querySelectorAll("#out tbody tr").length>=4', 8000), 'the days are there'); await pic('days');
  await t.press('[data-open="visits"]'); await t.until('!!document.querySelector(".tiles")', 15000);
  await t.ev('(()=>{const s=document.querySelector("select[aria-label=Days]");s.value="30";s.dispatchEvent(new Event("change"))})()');
  check(await t.until('/^[78]\\d\\d records read/.test(document.querySelector("#out .note").textContent)', 15000), 'visits of 30 days, in several pages', await t.ev('document.querySelector("#out .note").textContent'));
  check(await t.ev('document.documentElement.scrollWidth<=1280'), 'fits into 1280 pixels'); await pic('visits', true);
  await t.ev('(()=>{const s=document.querySelector("select[aria-label=Device]");s.value="phone";s.dispatchEvent(new Event("change"));scrollTo(0,0)})()');
  check(await t.ev('!document.querySelector("#out").textContent.includes("Windows 11")'), 'only phones, when asked for them'); await pic('phones');
  await t.press('.choices .plain'); check(await t.ev('document.querySelector(".choices .plain").textContent') === 'Really delete them?', 'asks before it deletes');
  await t.press('.choices .plain'); check(await t.until('/^4\\d deleted$/.test(document.querySelector(".choices .plain").textContent)', 15000), 'old visits are deleted', await t.ev('document.querySelector(".choices .plain").textContent'));
  await t.press('[data-open="reports"]'); check(await t.until('document.querySelectorAll(".report").length>=5', 8000), 'the reports are there', await t.ev('document.querySelector("#out .note").textContent'));
  check(await t.ev('!document.querySelector(".report .said b")&&document.querySelector("#out").textContent.includes("<b>Cannot</b>")'), 'what a player wrote is text and nothing else'); await pic('reports', true);
  const n = await t.ev('document.querySelectorAll(".report").length');
  await t.press('.report [data-report="done"]'); check(await t.until(`document.querySelectorAll(".report").length===${n - 1}`, 5000), 'one that is done leaves the list');
  check(t.errors.length === 0, 'no errors on the page', t.errors.join(' / ').slice(0, 300));
} catch (e) { check(false, 'went to the end', e.message); await pic('stuck'); }
await t.close();
console.log(failed ? `${failed} failed` : 'all well');
process.exit(failed ? 1 : 0);
