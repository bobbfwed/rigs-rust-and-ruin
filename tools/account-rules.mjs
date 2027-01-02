// Checks the accounts against Firebase's own stand-ins on this computer: the access rules of the database (firestore.rules) and the part
// of the game that talks to it (src/account/firebase.ts). Never contacts a real project, and needs no login.
//   node tools/account-rules.mjs           starts the stand-ins, checks, stops them
//   node tools/account-rules.mjs --keep    starts them and leaves them running until Ctrl+C or Enter, to try out the page:
//                                          npm run dev, then http://localhost:5173/?account=emulator
//   node tools/account-rules.mjs --before=<file>    with the rules of an earlier release (git show v0.2.04:firestore.rules > file): what has to work until the new ones are published
//   node tools/account-rules.mjs --here    checks against those left running by --keep
// Firebase's tools (about 200 MB, downloaded at the first run) go to a folder of their own in the temporary folder, not into the project.
// They need Java 21 or newer: that of JAVA_HOME, else the one that comes with Android Studio.
import { build } from 'esbuild';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TOOLS = 'firebase-tools@16.0.1';
const PROJECT = 'demo-rrr';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keep = process.argv.includes('--keep');
/** The rules of an earlier release are in force, as on the day on which a new version goes out: only what has to work then is checked. */
const before = process.argv.find((a) => a.startsWith('--before='))?.slice(9) ?? null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The game's part, translated for Node. `import.meta.env.DEV` as on the development page, or it would not know the stand-ins. */
async function loadGamePart(dir) {
  const file = join(dir, 'account.cjs');
  await build({
    stdin: { contents: "export * from './src/account/firebase'; export * from './src/account/config'; export * from './src/account/types'; export { daysRequest } from './src/stats/days'; export { PLACES, placeRequest, putSomewhere } from './src/stats/slots'; export { parcelFields, parcelOf, readReport } from './src/stats/reports'; export * as auth from 'firebase/auth'; export * as lite from 'firebase/firestore/lite'; export * as app from 'firebase/app';", resolveDir: root, loader: 'ts' },
    bundle: true, format: 'cjs', platform: 'node', outfile: file, logLevel: 'warning', define: { 'import.meta.env.DEV': 'true' },
  });
  return (await import(pathToFileURL(file).href)).default;
}

// ---------------------------------------------------------------- the stand-ins

const portOpen = (host, port) => new Promise((resolve) => {
  const s = createConnection({ host, port }, () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  s.setTimeout(1000, () => { s.destroy(); resolve(false); });
});

function javaFolder() {
  const exe = process.platform === 'win32' ? 'java.exe' : 'java';
  const folders = [process.env.JAVA_HOME && join(process.env.JAVA_HOME, 'bin'), process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs/Android Studio/jbr/bin')];
  return folders.find((f) => f && existsSync(join(f, exe))) ?? null;
}

async function startEmulators({ host, auth, firestore }) {
  const hub = 4399, logging = 4599;
  for (const port of [auth, firestore, hub, logging]) if (await portOpen(host, port)) throw new Error(`port ${port} is in use; are the stand-ins running already? Then use --here`);
  const home = join(tmpdir(), 'rrr-firebase-tools');
  mkdirSync(join(home, 'npm'), { recursive: true });
  // A folder for this run: the tools write their logs to where they are started, and read the rules from there.
  const run = mkdtempSync(join(home, 'run-'));
  copyFileSync(before ?? join(root, 'firestore.rules'), join(run, 'firestore.rules'));
  writeFileSync(join(run, 'firebase.json'), JSON.stringify({
    firestore: { rules: 'firestore.rules' },
    emulators: { singleProjectMode: true, auth: { host, port: auth }, firestore: { host, port: firestore }, hub: { host, port: hub }, logging: { host, port: logging }, ui: { enabled: false } },
  }));
  const java = javaFolder();
  const pathName = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const env = {
    ...process.env, npm_config_cache: join(home, 'npm'), FIREBASE_EMULATORS_PATH: join(home, 'emulators'), XDG_CONFIG_HOME: join(home, 'config'), CI: '1',
    ...(java ? { [pathName]: `${java}${delimiter}${process.env[pathName] ?? ''}` } : {}),
  };
  const started = Date.now();
  const child = spawn(`npx --yes ${TOOLS} emulators:start --project ${PROJECT} --only auth,firestore`, { cwd: run, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
  let log = '', ended = false;
  const take = (d) => { log += d; };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  child.on('close', () => { ended = true; });
  const stop = async () => {
    // Firebase's tools start Java, so the whole family has to end: this process of ours and those below it, no others.
    if (!ended) {
      try {
        if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        else process.kill(-child.pid, 'SIGTERM');
      } catch { /* it has just ended by itself */ }
    }
    for (let i = 0; i < 40 && (await portOpen(host, auth) || await portOpen(host, firestore)); i++) await sleep(250);
    if (await portOpen(host, auth) || await portOpen(host, firestore)) console.log(`WARNING  something still listens on port ${auth} or ${firestore}`);
    try { rmSync(run, { recursive: true, force: true }); } catch { /* Windows lets go of the logs later */ }
  };
  // The first time everything is downloaded.
  while (!ended && !log.includes('All emulators ready') && Date.now() - started < 300_000) await sleep(200);
  if (!log.includes('All emulators ready')) { await stop(); throw new Error(`the stand-ins did not start:\n${log.slice(-3000)}`); }
  console.log(`the stand-ins run after ${((Date.now() - started) / 1000).toFixed(0)} s`);
  return { stop, ended: () => ended };
}

// ---------------------------------------------------------------- the checks

let failed = 0, passed = 0;
const ok = (name, good, why = '') => { if (good) passed++; else failed++; console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${good ? '' : `   ${typeof why === 'string' ? why : JSON.stringify(why)}`}`); };
const outcome = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e?.code ?? String(e); } };

async function check(part) {
  const { createAccounts, DEMO_CONFIG, EMULATORS, DOC_KINDS, daysRequest, auth: A, lite: L } = part;
  const rest = `http://${EMULATORS.host}:${EMULATORS.firestore}`;
  // Refusals are what is asked for here; the SDK would print a page about each.
  part.app.setLogLevel('silent');
  // A clean start; the stand-ins may have been in use.
  await fetch(`${rest}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${EMULATORS.host}:${EMULATORS.auth}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });

  // Instead of the provider's window: whoever `who` says, with the made-up tokens that the stand-in takes.
  const who = { google: null, github: null };
  const credential = (id) => {
    const p = who[id === 'google.com' ? 'google' : 'github'];
    const claims = JSON.stringify({ sub: p.sub, email: p.email, email_verified: p.verified ?? id === 'google.com', name: p.name, screen_name: p.name });
    return id === 'google.com' ? A.GoogleAuthProvider.credential(claims) : A.GithubAuthProvider.credential(claims);
  };
  const windows = {
    signIn: (auth, provider) => A.signInWithCredential(auth, credential(provider.providerId)),
    confirm: (user, provider) => A.reauthenticateWithCredential(user, credential(provider.providerId)),
  };
  const devices = [];
  const device = (name) => { const d = createAccounts(DEMO_CONFIG, { emulators: EMULATORS, windows, name }); devices.push(d); return d; };
  /** The database as this device's player reaches it, without the game's part in between: for what the game itself never does. */
  const raw = (name) => L.getFirestore(part.app.getApp(name));
  const ref = (db, uid, kind) => L.doc(db, 'players', uid, 'saves', kind);
  /** Past the rules, as the owner does in the console. */
  const asOwner = async (path, fields) => {
    const url = `${rest}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
    const res = await fetch(url, fields ? { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) } : { headers: { Authorization: 'Bearer owner' } });
    return { status: res.status, body: await res.json() };
  };
  const readAll = async (d, uid) => { let seen = null; await d.saves.update(uid, (found) => { seen = found; return {}; }); return seen; };

  try {
    console.log('\nWho is signed in');
    const a = device('a'), b = device('b');
    const told = [];
    a.signIn.watch((p) => told.push(p));
    await sleep(300);
    ok('nobody at the start, and the page is told so', told.length === 1 && told[0] === null, told);
    who.google = { sub: 'g-wren', email: 'wren@example.com', name: 'Wren' };
    const wren = await a.signIn.signIn('google');
    ok('sign in with Google', wren.name === 'Wren' && wren.email === 'wren@example.com' && wren.providers.join() === 'google', wren);
    await sleep(50);
    ok('the page is told once', told.length === 2 && told[1]?.uid === wren.uid, told);
    const again = await b.signIn.signIn('google');
    ok('the same player on a second device', again.uid === wren.uid);
    const other = device('other');
    who.github = { sub: 'h-hobb', email: 'hobb@example.com', name: 'Hobb' };
    const hobb = await other.signIn.signIn('github');
    ok('sign in with GitHub, somebody else', hobb.uid !== wren.uid && hobb.providers.join() === 'github', hobb);

    if (before) {
      console.log('\nWith the rules of before');
      let seen = null;
      const good = { v: 1, data: '{"missions":{}}' };
      ok('the first profile is written, with its list', await outcome(a.saves.update(wren.uid, () => ({ progress: good, people: { v: 1, data: '{}' } }))) === 'ok');
      ok('and read', await outcome(b.saves.update(wren.uid, (found) => { seen = found; return {}; })) === 'ok' && seen?.progress?.data === good.data, seen);
      ok('a second profile is refused, and does no harm', await outcome(a.saves.update(wren.uid, () => ({ progress: good }), '2')) === 'DENIED');
      ok('deleting the saves works', await outcome(a.saves.erase(wren.uid)) === 'ok' && (await asOwner(`players/${wren.uid}/saves/progress`)).status === 404);
      return;
    }
    console.log('\nThe rules of the database');
    const mine = raw('a'), theirs = raw('other');
    const good = { v: 1, data: '{}' };
    for (const kind of DOC_KINDS) ok(`own ${kind}: write, read, delete`, [await outcome(L.setDoc(ref(mine, wren.uid, kind), good)), await outcome(L.getDoc(ref(mine, wren.uid, kind))), await outcome(L.deleteDoc(ref(mine, wren.uid, kind)))].join() === 'ok,ok,ok');
    await L.setDoc(ref(mine, wren.uid, 'progress'), good);
    const refused = async (name, promise) => { const got = await outcome(promise); ok(name, got === 'permission-denied', got); };
    await refused("another player's: read", L.getDoc(ref(theirs, wren.uid, 'progress')));
    await refused("another player's: write", L.setDoc(ref(theirs, wren.uid, 'progress'), good));
    await refused("another player's: delete", L.deleteDoc(ref(theirs, wren.uid, 'progress')));
    const nobodyApp = part.app.initializeApp({ ...DEMO_CONFIG }, 'nobody');
    const nobody = L.getFirestore(nobodyApp);
    L.connectFirestoreEmulator(nobody, EMULATORS.host, EMULATORS.firestore);
    await refused('not signed in: read', L.getDoc(ref(nobody, wren.uid, 'progress')));
    await refused('not signed in: write', L.setDoc(ref(nobody, wren.uid, 'builds'), good));
    await part.app.deleteApp(nobodyApp);
    await refused('a kind that does not exist', L.setDoc(ref(mine, wren.uid, 'films'), good));
    await refused('a document beside the saves', L.setDoc(L.doc(mine, 'players', wren.uid), good));
    await refused('a document below the saves', L.setDoc(L.doc(mine, 'players', wren.uid, 'saves', 'progress', 'more', 'x'), good));
    await refused('a document elsewhere', L.setDoc(L.doc(mine, 'films', 'x'), good));
    await refused('one field more', L.setDoc(ref(mine, wren.uid, 'builds'), { ...good, more: 1 }));
    await refused('one field less', L.setDoc(ref(mine, wren.uid, 'builds'), { v: 1 }));
    await refused('a field more by changing', L.updateDoc(ref(mine, wren.uid, 'progress'), { more: 1 }));
    for (const v of [0, -1, 1.5, '1', null]) await refused(`version ${JSON.stringify(v)}`, L.setDoc(ref(mine, wren.uid, 'builds'), { v, data: '{}' }));
    await refused('data that is no text', L.setDoc(ref(mine, wren.uid, 'builds'), { v: 1, data: { a: 1 } }));
    ok('900000 characters', await outcome(L.setDoc(ref(mine, wren.uid, 'builds'), { v: 1, data: 'x'.repeat(900_000) })) === 'ok');
    await refused('900001 characters', L.setDoc(ref(mine, wren.uid, 'builds'), { v: 1, data: 'x'.repeat(900_001) }));
    ok('a newer version over an older one', await outcome(L.setDoc(ref(mine, wren.uid, 'builds'), { v: 2, data: '{}' })) === 'ok');
    await refused('an older version over a newer one', L.setDoc(ref(mine, wren.uid, 'builds'), { v: 1, data: '{}' }));
    await refused('a list of the own saves', L.getDocs(L.collection(mine, 'players', wren.uid, 'saves')));
    await refused('a list of all saves', L.getDocs(L.collectionGroup(mine, 'saves')));
    await refused('a list of the players', L.getDocs(L.collection(mine, 'players')));

    console.log('\nThe saves, as the game uses them');
    await a.saves.erase(wren.uid);
    ok('erase takes all four away', Object.keys(await readAll(a, wren.uid)).length === 0);
    await a.saves.update(wren.uid, () => ({ progress: { v: 1, data: '["a"]' }, profile: { v: 1, data: '"Wren"' } }));
    ok('the second device reads what the first has written', JSON.stringify(await readAll(b, wren.uid)) === '{"progress":{"v":1,"data":"[\\"a\\"]"},"profile":{"v":1,"data":"\\"Wren\\""}}');
    await b.saves.update(wren.uid, () => ({ builds: { v: 1, data: '{}' } }));
    ok('only what the change returns is written', Object.keys(await readAll(a, wren.uid)).join() === 'progress,builds,profile');
    // Both read before either writes, several times over: each adds its own to a list, and none may get lost.
    await a.saves.update(wren.uid, () => ({ progress: { v: 1, data: '[]' } }));
    let calls = 0;
    const add = (d, x) => d.saves.update(wren.uid, (found) => { calls++; return { progress: { v: 1, data: JSON.stringify([...JSON.parse(found.progress.data), x]) } }; });
    for (let i = 0; i < 8; i++) await Promise.all([add(a, `a${i}`), add(b, `b${i}`)]);
    const list = JSON.parse((await readAll(a, wren.uid)).progress.data);
    ok(`two devices at once, 16 changes, none lost (${calls} tries)`, list.length === 16 && new Set(list).size === 16 && calls > 16, { list, calls });
    const wrong = await outcome(a.saves.update(wren.uid, () => ({ progress: { v: 1, data: '1' }, designs: { v: 1, data: 'x'.repeat(900_001) } })));
    ok('one too large: neither is written', wrong === 'FAILED' && JSON.parse((await readAll(a, wren.uid)).progress.data).length === 16, wrong);
    ok("another player's saves", await outcome(other.saves.update(wren.uid, () => ({}))) === 'EXPIRED');
    await asOwner(`players/${wren.uid}/saves/designs`, { v: { stringValue: 'one' }, packed: { booleanValue: true } });
    const odd = (await readAll(a, wren.uid)).designs;
    ok('a document of another shape is shown as one from a later version', odd.v === Number.MAX_SAFE_INTEGER && odd.data === '', odd);
    ok('and is never written over', await outcome(a.saves.update(wren.uid, () => ({ designs: { v: 1, data: '{}' } }))) === 'FAILED' && (await asOwner(`players/${wren.uid}/saves/designs`)).body.fields.packed.booleanValue === true);
    ok('while the others go on', await outcome(a.saves.update(wren.uid, () => ({ profile: { v: 1, data: '"W"' } }))) === 'ok');

    console.log('\nThe list of public rooms');
    const spot = (db, uid) => L.doc(db, 'rooms', uid), page = (db, n, ...more) => L.getDocs(L.query(L.collection(db, 'rooms'), ...more, ...(n ? [L.limit(n)] : [])));
    const room = { code: 'ABCDE', host: 'Wren', app: '0.0.0', map: 'flats', live: true, teams: false, gravity: 'normal', payout: 1.5, seats: 4, taken: 1 }, now = () => L.serverTimestamp();
    const anyoneApp = part.app.initializeApp({ ...DEMO_CONFIG }, 'anyone');
    const anyone = L.getFirestore(anyoneApp);
    L.connectFirestoreEmulator(anyone, EMULATORS.host, EMULATORS.firestore);
    await a.rooms.put(wren.uid, room);
    const at0 = (await asOwner(`rooms/${wren.uid}`)).body.fields;
    ok('a signed-in host puts a room in, with exactly these fields', Object.keys(at0).sort().join() === 'app,at,code,gravity,host,live,map,payout,seats,taken,teams' && at0.at.timestampValue !== undefined, at0);
    ok('nobody in particular may look, 30 at a time', await outcome(page(anyone, 30)) === 'ok');
    await refused('31 at a time', page(anyone, 31));
    await refused('all at once', page(anyone, 0));
    await refused('one by its number', L.getDoc(spot(anyone, wren.uid)));
    await refused('not signed in: write', L.setDoc(spot(anyone, wren.uid), { ...room, at: now() }));
    await refused('not signed in: delete', L.deleteDoc(spot(anyone, wren.uid)));
    await refused("another host's: write", L.setDoc(spot(theirs, wren.uid), { ...room, at: now() }));
    await refused("another host's: delete", L.deleteDoc(spot(theirs, wren.uid)));
    await refused('again within two seconds', L.setDoc(spot(mine, wren.uid), { ...room, at: now() }));
    await sleep(2300);
    ok('again after that', await outcome(a.rooms.put(wren.uid, { ...room, taken: 2 })) === 'ok');
    // (hobb has none yet: these would all make a new one.)
    const wrongs = {
      code: ['ABCD', 'ABCDEF', 'abcde', 'ABCDI', 'ABCDO', 'AB DE', 'ABCDE\n', 5, null], host: ['', 'x'.repeat(21), 5, null], app: ['', 'x'.repeat(65), 1], map: ['', 'x'.repeat(41), 1],
      live: ['true', 1, null], teams: ['no', 0], gravity: ['', 'x'.repeat(21), 1], payout: [0, -1, 11, '2', null], seats: [1, 9, 4.5, '4'], taken: [0, 4, 5, 1.5, '1'], at: [L.Timestamp.now(), L.Timestamp.fromMillis(Date.now() + 86400000), Date.now(), null],
    };
    for (const [field, values] of Object.entries(wrongs)) {
      const got = [];
      for (const v of values) got.push(await outcome(L.setDoc(spot(theirs, hobb.uid), { ...room, at: now(), [field]: v })));
      ok(`${field}: ${values.length} wrong values`, got.every((g) => g === 'permission-denied'), got);
    }
    for (const field of [...Object.keys(room), 'at']) { const less = { ...room, at: now() }; delete less[field]; await refused(`without ${field}`, L.setDoc(spot(theirs, hobb.uid), less)); }
    await refused('one field more', L.setDoc(spot(theirs, hobb.uid), { ...room, at: now(), more: 1 }));
    await refused('something below a room', L.setDoc(L.doc(theirs, 'rooms', hobb.uid, 'more', 'x'), { a: 1 }));
    ok('the longest that is allowed', await outcome(other.rooms.put(hobb.uid, { ...room, code: 'ZZZZZ', host: '\u00fc'.repeat(20), app: 'x'.repeat(64), map: 'x'.repeat(40), seats: 8, taken: 7 })) === 'ok');
    await refused('a field more by changing', L.updateDoc(spot(theirs, hobb.uid), { more: 1 }));
    // As the game looks: the newest first, nothing old, never more than a page.
    const lookers = device('looker');
    const long = (ms) => ({ timestampValue: new Date(Date.now() - ms).toISOString() });
    const plain = (i, ms) => ({ code: { stringValue: 'ABCDE' }, host: { stringValue: `H${i}` }, at: long(ms) });
    await asOwner('rooms/old', plain(0, 600_000));
    const shown = await lookers.rooms.find(Date.now() - 240_000);
    ok('the game finds both rooms without an account, the newest first, and not the old one', shown.map((r) => r.data.code).join() === 'ZZZZZ,ABCDE' && shown.every((r) => Math.abs(r.at - Date.now()) < 60_000), shown);
    for (let i = 0; i < 35; i++) await asOwner(`rooms/many${i}`, plain(i, 1000 * i));
    ok('30 at the most', (await lookers.rooms.find(Date.now() - 240_000)).length === 30);
    ok("the game does not write another host's", await outcome(other.rooms.put(wren.uid, room)) === 'EXPIRED');
    await other.rooms.remove(hobb.uid);
    ok('taken out again', (await asOwner(`rooms/${hobb.uid}`)).status === 404);
    await b.saves.erase(wren.uid);
    ok('deleting the saves takes the room along', (await asOwner(`rooms/${wren.uid}`)).status === 404);
    await part.app.deleteApp(anyoneApp);

    console.log('\nSeveral profiles in one account');
    for (const kind of ['people', 'progress-2', 'profile-6']) ok(`own ${kind}: write and read`, [await outcome(L.setDoc(ref(mine, wren.uid, kind), { v: 1, data: '{}' })), await outcome(L.getDoc(ref(mine, wren.uid, kind)))].every((x) => x === 'ok'));
    for (const kind of ['progress-1', 'progress-7', 'progress-22', 'people-2', 'other-2']) await refused(`a place that there is not: ${kind}`, L.setDoc(ref(mine, wren.uid, kind), { v: 1, data: '{}' }));
    await refused("somebody else's second profile", L.getDoc(ref(theirs, wren.uid, 'progress-2')));
    await a.saves.update(wren.uid, () => ({ progress: { v: 1, data: '{"missions":{"s1m01":{"cogs":3}}}' }, people: { v: 1, data: '{"list":{}}' } }), '3');
    let third = null, top = null;
    await b.saves.update(wren.uid, (found) => { third = found; return {}; }, '3'); await b.saves.update(wren.uid, (found) => { top = found; return {}; });
    ok('the game writes the profile in place 3, and its list, and nothing of the first', third.progress?.data.includes('cogs') && third.people?.data === '{"list":{}}' && !top.progress && top.people?.data === '{"list":{}}', [third, top]);
    ok('only the list', (await b.saves.people(wren.uid))?.data === '{"list":{}}');
    await b.saves.drop(wren.uid, '3', (doc) => ({ v: doc.v, data: '{"list":{},"gone":["x"]}' }));
    ok('one profile deleted, with the list changed', (await asOwner(`players/${wren.uid}/saves/progress-3`)).status === 404 && (await b.saves.people(wren.uid)).data.includes('gone'));
    await b.saves.erase(wren.uid);
    ok('deleting the saves takes those of all profiles along', (await Promise.all(['people', 'progress-2', 'profile-6'].map((k) => asOwner(`players/${wren.uid}/saves/${k}`)))).every((r) => r.status === 404));

    console.log('\nHow much is played');
    const today = new Date().toISOString().slice(0, 10), count = async (day, more, change = (b) => b) => { const q = daysRequest(DEMO_CONFIG.projectId, 'k', { [day]: more }, `http://${EMULATORS.host}:${EMULATORS.firestore}`); return (await fetch(q.url, { method: 'POST', body: JSON.stringify(change(JSON.parse(q.body))) })).status; };
    ok('a device without an account makes the day', await count(today, { players: 1, fresh: 1, solo: 2, minutes: 9 }) === 200);
    ok('and the next one adds to it', await count(today, { players: 1, code: 1, minutes: 5 }) === 200);
    ok('ten at once, none lost', (await Promise.all(Array.from({ length: 10 }, () => count(today, { tries: 1, cogs: 3 })))).every((s) => s === 200));
    const sums = Object.fromEntries(Object.entries((await asOwner(`days/${today}`)).body.fields).map(([k, v]) => [k, Number(v.integerValue)]));
    ok('the sums are right', JSON.stringify(Object.entries(sums).sort()) === JSON.stringify(Object.entries({ players: 2, fresh: 1, solo: 2, minutes: 14, code: 1, tries: 10, cogs: 30 }).sort()), sums);
    const no = async (name, promise) => { const got = await promise; ok(name, got === 403, got); };
    await no('two players in one message', count(today, { players: 2 }));
    await no('too many minutes', count(today, { minutes: 1501 }));
    await no('too many cogs', count(today, { cogs: 401 }));
    await no('less than before', count(today, { solo: -1 }));
    await no('another field', count(today, { solo: 1 }, (b) => { b.writes[0].updateTransforms[0].fieldPath = 'name'; return b; }));
    await no('a day long ago', count('2026-01-01', { solo: 1 }));
    await no('a day to come', count(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10), { solo: 1 }));
    await no('no day at all', count('all', { solo: 1 }));
    await no('writing it anew', count(today, { solo: 1 }, (b) => { b.writes = [{ update: { name: b.writes[0].update.name, fields: { solo: { integerValue: '1' } } } }]; return b; }));
    await no('deleting it', count(today, { solo: 1 }, (b) => { b.writes = [{ delete: b.writes[0].update.name }]; return b; }));
    await refused('reading it as a player', L.getDocs(L.query(L.collection(mine, 'days'), L.limit(30))));
    await refused('making oneself the maker of the game', L.setDoc(L.doc(mine, 'admins', wren.uid), { a: 1 }));
    ok('the game says so as well', await outcome(a.days(30)) === 'DENIED');
    await asOwner(`admins/${wren.uid}`, { is: { booleanValue: true } });
    const read = await a.days(30);
    ok('the maker of the game reads it', read.length === 1 && read[0].day === today && read[0].sums.minutes === 14, read);

    console.log('\nVisits and reports of problems');
    const base = { project: DEMO_CONFIG.projectId, key: 'k', host: rest }, { placeRequest, putSomewhere, PLACES } = part;
    const post = async (url, body) => (await fetch(url, { method: 'POST', body })).status;
    const place = (shelf, id, fields, change = (b) => b) => { const q = placeRequest(base, shelf, id, fields); return post(q.url, JSON.stringify(change(JSON.parse(q.body)))); };
    const at = (ms) => new Date(Date.now() + ms).toISOString().slice(0, 10), DAY = 86_400_000;
    const visit = { v: 1, data: '{"app":"0.2.5","min":12}' }, text = 'x'.repeat(1800), pic = `data:image/webp;base64,${'A'.repeat(150_000)}`, report = { v: 1, data: '{"text":"It broke"}' };
    ok('a visit without an account', await place('visits', `${today}-0000`, visit) === 200);
    ok('up to the last place of the day, and as long as it may be', await place('visits', `${today}-2999`, { v: 1, data: text }) === 200);
    ok('a day before, from a device that was offline', await place('visits', `${at(-DAY)}-0001`, visit) === 200);
    const taken = await place('visits', `${today}-0000`, { v: 1, data: '{}' });
    ok('a taken place stays as it is', (taken === 403 || taken === 409) && (await asOwner(`visits/${today}-0000`)).body.fields.data.stringValue === visit.data, taken);
    await no('written over without asking first', place('visits', `${today}-0000`, { v: 1, data: '{}' }, (b) => { delete b.writes[0].currentDocument; return b; }));
    await no('deleted by anybody', place('visits', `${today}-0000`, visit, (b) => { b.writes = [{ delete: b.writes[0].update.name }]; return b; }));
    for (const [name, id] of [['place 3000', `${today}-3000`], ['a place with three digits', `${today}-001`], ['no place', today], ['a place of a report', `${today}-01`], ['something behind it', `${today}-0001x`], ['another name', 'hello'], ['long ago', '2026-01-01-0001'], ['in three days', `${at(3 * DAY)}-0001`], ['a day that is none', `${today.slice(0, 5)}13-45-0001`]]) await no(`a visit: ${name}`, place('visits', id, visit));
    const spare = `${today}-0100`, bad = { 'one field more': { ...visit, name: 'Bob' }, 'no text': { v: 1 }, 'no version': { data: '{}' }, 'version 0': { v: 0, data: '{}' }, 'version 100': { v: 100, data: '{}' }, 'a version in words': { v: '1', data: '{}' }, 'a number for a text': { v: 1, data: 5 }, 'one character too many': { v: 1, data: `${text}x` }, 'other characters': { v: 1, data: '{"a":"\u00e9"}' }, 'a line break': { v: 1, data: '{}\n' }, 'nothing in it': { v: 1, data: '' } };
    for (const [name, fields] of Object.entries(bad)) await no(`a visit: ${name}`, place('visits', spare, fields));
    ok('a report, and one with a picture', await place('reports', `${today}-00`, report) === 200 && await place('reports', `${today}-99`, { ...report, pic }) === 200);
    ok('a long one', await place('reports', `${today}-10`, { v: 1, data: 'x'.repeat(16_000), pic: pic + 'A'.repeat(160_000 - pic.length) }) === 200);
    const free = `${today}-50`, badReports = { 'too long': { v: 1, data: 'x'.repeat(16_001) }, 'a picture too large': { ...report, pic: pic + 'A'.repeat(160_001 - pic.length) }, 'an address for a picture': { ...report, pic: 'https://example.com/a.webp' }, 'a drawing with a program in it': { ...report, pic: 'data:image/svg+xml;base64,AAAA' }, 'more behind the picture': { ...report, pic: 'data:image/webp;base64,AAAA" onerror="x' }, 'dealt with already': { ...report, done: 1 }, 'one field more': { ...report, mail: 'a' } };
    for (const [name, fields] of Object.entries(badReports)) await no(`a report: ${name}`, place('reports', free, fields));
    await no('a report: place 100', place('reports', `${today}-100`, report));
    await no('a report over another one', place('reports', `${today}-00`, { v: 1, data: '{}' }, (b) => { delete b.writes[0].currentDocument; return b; }));
    // All places but one of a small day taken: the game's own way in still finds it or gives up quietly.
    let asked = 0; const way = [0, 0.995, 0.5];
    ok('the game takes another place when one is taken', await putSomewhere(base, 'reports', today, report, (u, b) => { asked++; return post(u, b); }, () => way.shift()) === 'ok' && asked === 3, asked);
    ok('and gives up after a few', await putSomewhere(base, 'visits', today, visit, post, () => 0) === 'refused' && PLACES.visits.many === 3000);
    const whole = part.parcelOf({ kind: 'looks', text: 'Grüße, 日本語', app: '0.2.5', device: { kind: 'phone' }, errors: [] }, 'data:image/jpeg;base64,AAAA');
    ok('a report as the game makes it', await place('reports', `${today}-20`, part.parcelFields(whole)) === 200);
    for (const shelf of ['visits', 'reports']) {
      await refused(`${shelf}: a list as a player`, L.getDocs(L.query(L.collection(theirs, shelf), L.limit(10))));
      await refused(`${shelf}: one as a player`, L.getDoc(L.doc(theirs, shelf, `${today}-00`)));
      await refused(`${shelf}: one by its number, also as the maker`, L.getDoc(L.doc(mine, shelf, `${today}-00`)));
      await refused(`${shelf}: all at once`, L.getDocs(L.collection(mine, shelf)));
    }
    await refused('a player marks a report', L.updateDoc(L.doc(theirs, 'reports', `${today}-00`), { done: true }));
    await refused('a player deletes a report', L.deleteDoc(L.doc(theirs, 'reports', `${today}-00`)));
    await refused('the maker changes what a player wrote', L.updateDoc(L.doc(mine, 'reports', `${today}-00`), { data: '{"text":"Good"}' }));
    await refused('the maker changes a visit', L.updateDoc(L.doc(mine, 'visits', `${today}-0000`), { data: '{"min":99}' }));
    ok('the maker reads the visits', (await a.shelf('visits', at(-7 * DAY), at(DAY))).map((d) => d.id).join() === `${at(-DAY)}-0001,${today}-0000,${today}-2999`);
    ok('from behind one of them, and only of some days', (await a.shelf('visits', today, at(DAY), `${today}-0000`)).map((d) => d.id).join() === `${today}-2999` && (await a.shelf('visits', at(-7 * DAY), today)).length === 1);
    const list2 = await a.shelf('reports', at(-7 * DAY), at(DAY)), mineOne = list2.find((d) => d.id === `${today}-20`);
    ok('and the reports, with words and picture', part.readReport(mineOne.data).report.text === 'Grüße, 日本語' && part.readReport(mineOne.data).pic.endsWith('AAAA'), mineOne);
    await a.reportDone(`${today}-20`, true);
    ok('marks one', part.readReport((await a.shelf('reports', today, at(DAY), `${today}-10`))[0].data).done === true);
    ok('deletes', await a.clear('visits', [`${at(-DAY)}-0001`, `${today}-0000`]) === 2 && await a.clear('reports', [`${today}-20`]) === 1 && (await a.shelf('visits', at(-7 * DAY), at(DAY))).length === 1);
    for (let i = 0; i < 310; i++) await asOwner(`visits/${at(-DAY)}-${String(i).padStart(4, '0')}`, { v: { integerValue: '1' }, data: { stringValue: '{}' } });
    const page1 = await a.shelf('visits', at(-2 * DAY), today), page2 = await a.shelf('visits', at(-2 * DAY), today, page1.at(-1).id);
    ok('more than a page, a page at a time', page1.length === 300 && page2.length === 10, [page1.length, page2.length]);
    ok('a player is told that it is not for them', await outcome(other.shelf('visits', today, at(DAY))) === 'DENIED' && await outcome(other.clear('reports', [`${today}-00`])) === 'DENIED');

    console.log('\nTwo ways into one account');
    const c = device('c');
    who.github = { sub: 'h-wren', email: 'wren@example.com', name: 'wren-gh' };
    const first = await outcome(c.signIn.signIn('github'));
    ok('GitHub with the address of a Google account: OTHER_WAY', first === 'OTHER_WAY', first);
    const joined = await c.signIn.signIn('google');
    ok('then Google: the same account, now with both', joined.uid === wren.uid && joined.providers.join() === 'github,google', joined);
    await c.signIn.signOut();
    const byGithub = await c.signIn.signIn('github');
    ok('from now on GitHub leads there too', byGithub.uid === wren.uid, byGithub);
    who.google = { sub: 'g-moss', email: 'moss@example.com', name: 'Moss' };
    const e = device('e');
    const moss = await e.signIn.signIn('google');
    who.github = { sub: 'h-moss', email: 'moss@example.com', name: 'moss-gh' };
    await e.signIn.signOut();
    ok('refused again, for another player', await outcome(e.signIn.signIn('github')) === 'OTHER_WAY');
    who.google = { sub: 'g-fern', email: 'fern@example.com', name: 'Fern' };
    const fern = await e.signIn.signIn('google');
    ok('then a Google account with another address: not joined', fern.uid !== moss.uid && fern.providers.join() === 'google', fern);

    console.log('\nDeleting');
    who.google = { sub: 'g-moss', email: 'moss@example.com', name: 'Moss' };
    ok('confirmed as somebody else', await outcome(e.signIn.confirm('google')) === 'OTHER_PERSON');
    who.google = { sub: 'g-new', email: 'new@example.com', name: 'New' };
    ok('confirmed as somebody unknown', await outcome(e.signIn.confirm('google')) === 'OTHER_PERSON');
    who.google = { sub: 'g-fern', email: 'fern@example.com', name: 'Fern' };
    ok('confirmed', await outcome(e.signIn.confirm('google')) === 'ok');
    const seen = [];
    e.signIn.watch((p) => seen.push(p));
    await e.saves.update(fern.uid, () => ({ progress: { v: 1, data: '[]' } }));
    await e.saves.erase(fern.uid);
    ok('the saves are gone', (await asOwner(`players/${fern.uid}/saves/progress`)).status === 404);
    await e.signIn.deletePerson();
    await sleep(50);
    ok('the person is gone, and the page is told', seen.at(-1) === null, seen);
    ok('afterwards nothing can be written', await outcome(e.saves.update(fern.uid, () => ({}))) === 'EXPIRED');
    ok('nor deleted', await outcome(e.signIn.deletePerson()) === 'EXPIRED');
    const back = await e.signIn.signIn('google');
    ok('signing in again makes a new account', back.uid !== fern.uid);

    console.log('\nWithout an answer');
    const lost = createAccounts(DEMO_CONFIG, { emulators: { ...EMULATORS, firestore: 9 }, windows, name: 'lost' });
    devices.push(lost);
    const lone = await lost.signIn.signIn('google');
    ok('no database there: OFFLINE', await outcome(lost.saves.update(lone.uid, () => ({}))) === 'OFFLINE');
  } finally { for (const d of devices) await d.close().catch(() => undefined); }
}

// ---------------------------------------------------------------- run

const dir = mkdtempSync(join(tmpdir(), 'rrr-account-'));
let running = null;
const tidy = async () => { const r = running; running = null; if (r) await r.stop(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* harmless */ } };
process.on('SIGINT', () => { void tidy().then(() => process.exit(130)); });
try {
  if (!readFileSync(join(root, 'firestore.rules'), 'utf8').includes('rules_version')) throw new Error('firestore.rules is empty');
  const part = await loadGamePart(dir);
  if (!process.argv.includes('--here')) running = await startEmulators(part.EMULATORS);
  if (keep) {
    console.log(`sign-in on port ${part.EMULATORS.auth}, database on port ${part.EMULATORS.firestore}. Ctrl+C or Enter stops them.`);
    process.stdin.resume();
    await new Promise((resolve) => { process.stdin.once('data', resolve); const t = setInterval(() => { if (running?.ended()) { clearInterval(t); resolve(); } }, 1000); });
  } else {
    await check(part);
    console.log(`\n${passed} passed, ${failed} failed`);
  }
} catch (e) { failed++; console.error(e); } finally { await tidy(); }
process.exit(failed ? 1 : 0);
