// Tries the settings on the running page, as a player would: the volumes, another key, the buttons on the glass pulled elsewhere, and a controller (one that
// this script makes up, since a browser without a window has none). Also that a mission waits for its player's first move.
//   npx vite --port 5190 --strictPort        (in another window)
//   node tools/settings.mjs [keys] [touch] [pad] [http://localhost:5190/] [--out=folder]      without a name: all three, at the same time
import { join } from 'node:path';
import { openHere, sleep } from './page.mjs';
import { rest } from './playpage/build.mjs';

const args = process.argv.slice(2), base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5190/', out = args.find((a) => a.startsWith('--out='))?.slice(6);
const wanted = ['keys', 'touch', 'pad'].filter((p) => args.includes(p)), parts = wanted.length ? wanted : ['keys', 'touch', 'pad'];
let failed = 0;
const make = (part) => (ok, what, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${part}: ${what}${more === '' ? '' : ` (${more})`}`); };

/** A mission with wheels and a gun, up to the moment in which its battle stands there. */
async function mission(t, id = 's1m05') {
  await t.ev(`__app.playMission('${id}', true)`);
  if (!await t.until('!!window.__game?.ed&&__app.room?.phase==="planning"', 15000)) throw new Error('no mission');
  await t.ev('__game.side.endLook(__game.ed);localStorage.setItem("rrr.hands","2:fly,drive,fire,hop")'); await sleep(400);
}
const go = async (t) => { await t.press('[data-do="ready"]'); if (!await t.until('__app.waits&&__game.pilot.mode==="rig"', 10000)) throw new Error('no battle that waits'); };
const stands = async (t, check, what) => { const a = await t.ev('__game.battle.tick'); await sleep(900); const b = await t.ev('__game.battle.tick'); check(a === b && await t.ev('__app.waits'), `stands still ${what}`, `tick ${a} to ${b}`); };
const runs = (t) => t.until('!__app.waits&&__game.battle?.tick>5', 4000);
const pic = async (t, name) => { if (out) await t.picture(join(out, `E-${name}.png`)); };

const PARTS = {
  async keys(t, check) {
    await t.menu('settings');
    check(await t.until('!!document.querySelector(".settings-box")'), 'the menu opens the settings');
    await sleep(200); await pic(t, 'sound');
    const r = await t.ev('(()=>{const r=document.querySelector("[data-sound=battle]").getBoundingClientRect();return [r.x,r.y+r.height/2,r.width]})()');
    await t.tap(r[0] + r[2] * 0.3, r[1]);
    const v = await t.ev('[__app.settings.now.sound.battle,JSON.parse(localStorage["rrr.settings"]).sound.battle,document.querySelector("[data-sound=battle]").closest("label").querySelector("output").textContent]');
    check(v[0] > 0.2 && v[0] < 0.4 && v[0] === v[1] && v[2] === `${Math.round(v[0] * 100)}%`, 'a slider counts at once and is kept', v.join());
    await t.press('[data-settings-tab="keys"]'); await pic(t, 'keys');
    await t.press('[data-bind="keys:right:0"]');
    check(await t.ev('document.querySelector("[data-bind=\\"keys:right:0\\"]").textContent') === 'Press a key', 'asks for a key');
    await t.key('Escape');
    check(await t.ev('__app.state.settingsOpen&&__app.settings.now.keys.right[0]') === 'KeyD', 'Esc asks no more, and the settings stay open');
    await t.press('[data-bind="keys:right:0"]'); await t.key('f');
    check(await t.ev('__app.settings.now.keys.right[0]+__app.settings.now.keys.guards.length') === 'KeyF0', 'F drives right now, and no longer raises the shields', await t.ev('document.querySelector(".settings-said").textContent'));
    await pic(t, 'keys-taken');
    await t.key('Escape');
    check(!await t.ev('__app.state.settingsOpen||!!document.querySelector(".settings-box")'), 'Esc closes');
    await mission(t); await go(t); await pic(t, 'waits');
    await stands(t, check, 'before anything is done');
    await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 300 }); await sleep(300);
    await stands(t, check, 'when the mouse only aims');
    check(await t.ev('Math.round(__game.pilot.aim.angle)') !== 45, 'but it aims');
    check(await t.ev('document.querySelector("[data-hold=right] kbd")?.textContent') === 'F', 'the button shows the new key');
    await t.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'd', code: 'KeyD' }); await sleep(300);
    check(await t.ev('__app.waits'), 'the old key does nothing');
    await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD' });
    await t.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'f', code: 'KeyF' });
    check(await runs(t), 'the first move begins the battle'); await sleep(500);
    check(await t.ev('__game.battle.runs.find(r=>r.seat===0).dir') === 1, 'and drives');
    await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'f', code: 'KeyF' });
    // The settings from within a battle: it stands still for so long.
    await t.press('[data-do="menu"]'); await t.press('[data-do="settings"]'); await sleep(300);
    const a = await t.ev('__game.battle.tick'); await sleep(700);
    check(await t.ev('__game.battle.tick') === a, 'a battle stands still behind the settings'); await pic(t, 'in-battle');
    await t.press('[data-settings-do="close"]'); await sleep(500);
    check(await t.ev('__game.battle.tick') === a && await t.ev('__app.held'), 'and behind the menu under them'); await pic(t, 'paused');
    await t.press('[data-do="resume"]'); await sleep(500);
    check(await t.ev('__game.battle.tick') > a, 'and goes on with Resume');
    await t.key('Escape'); await t.key('r');
    check(await t.until('__app.waits&&__game.battle.tick===0', 6000), 'Again (R) waits for a first move, too');
  },

  async touch(t, check) {
    await t.menu('settings'); await sleep(200); await pic(t, 'phone-sound');
    await t.press('[data-settings-tab="touch"]'); await pic(t, 'phone-touch');
    await t.press('[data-settings-do="arrange"]'); await sleep(400); await pic(t, 'arrange');
    const at = (id) => t.ev(`(()=>{const r=document.querySelector('[data-frame="${id}"]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width]})()`);
    const names = await t.ev('[...document.querySelectorAll("[data-frame]:not([hidden])")].map(e=>e.dataset.frame).sort().join()');
    check(names === 'bars,brace,eject,fire,jump,rim,ring,stick,surge,tools', 'every button has a frame', names);
    const fire = await at('fire'), ring = await at('ring');
    await t.drag(fire.slice(0, 2), [560, 90]);
    const f2 = await at('fire'), r2 = await at('ring');
    check(Math.hypot(f2[0] - 560, f2[1] - 90) < 4 && Math.hypot(r2[0] - ring[0], r2[1] - ring[1]) < 1, 'Fire goes along with the finger, and the others stay', f2.map(Math.round).join());
    for (let i = 0; i < 3; i++) await t.press('[data-settings-do="larger"]');
    const f3 = await at('fire');
    check(Math.abs(f3[2] / f2[2] - 1.3) < 0.03, 'and gets larger', f3[2] / f2[2]);
    await t.drag((await at('stick')).slice(0, 2), [150, 200]); for (let i = 0; i < 3; i++) await t.press('[data-settings-do="larger"]');
    await t.drag((await at('ring')).slice(0, 2), [700, 260]); await t.press('[data-settings-do="smaller"]'); await t.press('[data-settings-do="smaller"]');
    await pic(t, 'arranged');
    const want = { fire: await at('fire'), stick: await at('stick'), ring: await at('ring') };
    await t.press('[data-settings-do="keep"]'); await t.press('[data-settings-do="close"]');
    await mission(t); await go(t); await sleep(500); await pic(t, 'phone-battle');
    const real = (sel) => t.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width]})()`);
    for (const [id, sel] of [['fire', '[data-hold="fire"]'], ['stick', '.pilot-stick span'], ['ring', '.pilot-pad']]) { const r = await real(sel); check(r.every((v, i) => Math.abs(v - want[id][i]) < 2), `in the battle ${id} is where it was put`, r.map(Math.round).join()); }
    const [rx, ry, rw] = await real('.pilot-pad');
    await t.down(rx, ry); await t.move(rx - rw * 0.3, ry); await sleep(200);
    check(Math.abs(await t.ev('__game.pilot.aim.angle') - 180) < 6, 'the smaller ring aims');
    check(await t.ev('Math.round(__game.pilot.aim.power)') > 55, 'with the power of its own size', await t.ev('__game.pilot.aim.power'));
    await t.up(); await stands(t, check, 'when the ring only aims');
    const [sx, sy] = await real('.pilot-stick span');
    await t.down(sx, sy); await t.move(sx + 40, sy);
    check(await runs(t) && await t.ev('__game.pilot.side') === 1, 'the larger stick drives, and that begins the battle');
    await t.up(); check(await t.ev('__game.pilot.side') === 0, 'and lets go');
    await t.down(want.fire[0], want.fire[1]); await sleep(150); check(await t.ev('__game.pilot.held.has("fire")'), 'Fire fires where it is now'); await t.up();
    // On a screen of another size they stay at the same edges.
    await t.send('Emulation.setDeviceMetricsOverride', { width: 740, height: 340, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } }); await sleep(600);
    const s = await real('.pilot-stick span'), g = await real('.pilot-pad');
    check(Math.abs(s[0] - want.stick[0]) < 3 && Math.abs((740 - g[0]) - (844 - want.ring[0])) < 3 && g[1] + g[2] / 2 <= 340, 'on a smaller screen they keep to their edges', [s, g].map((q) => q.map(Math.round).join()).join(' / '));
    await pic(t, 'phone-small');
  },

  async pad(t, check) {
    const set = (o = {}) => t.ev(`(()=>{const p=window.__pad,o=${JSON.stringify(o)};p.axes=o.axes??[0,0,0,0];p.buttons=Array.from({length:17},(_,i)=>({pressed:(o.down??[]).includes(i),value:(o.down??[]).includes(i)?1:0}))})()`);
    const press = async (i) => { await set({ down: [i] }); await sleep(90); await set(); await sleep(160); };
    await t.ev('window.__pad={id:"Xbox 360 Controller (XInput STANDARD GAMEPAD)",index:0,connected:true,mapping:"standard",axes:[0,0,0,0],buttons:[]};navigator.getGamepads=()=>[window.__pad];1'); await set();
    await t.ev('dispatchEvent(new Event("gamepadconnected"));1'); await sleep(200);
    const over = () => t.ev('document.querySelector(".pad-over")?.dataset.menu??document.querySelector(".pad-over")?.textContent??null'), walk = async (way, until, most = 12) => { for (let i = 0; i < most; i++) { if (await t.ev(until)) return true; await press(way); } return t.ev(until); };
    await press(13);
    check(await t.ev('!document.querySelector(".pad-pointer").hidden'), 'the pointer comes when the controller is used', await over());
    check(await walk(13, 'document.querySelector(".pad-over")?.dataset.menu==="single"') || await walk(12, 'document.querySelector(".pad-over")?.dataset.menu==="single"'), 'the D-pad gets to Single Player'); await pic(t, 'pad-menu');
    await press(0); check(await t.until('__app.state.menu==="single"', 2000), 'A presses');
    await press(1); check(await t.until('__app.state.menu==="main"', 2000), 'B goes back');
    await press(9); check(await t.until('__app.state.settingsOpen&&!!document.querySelector("[data-tab=pad]")', 2000), 'the menu button opens the settings, at the page of the controller'); await sleep(200); await pic(t, 'pad-settings');
    await t.ev('document.querySelector("[data-bind=\\"pad:fire:0\\"]").click()'); await press(3);
    check(await t.ev('__app.settings.now.pad.fire.join()+"/"+__app.settings.now.pad.surge.join()') === '3/', 'Y fires now', await t.ev('document.querySelector(".settings-said").textContent'));
    await t.ev('document.querySelector("[data-settings-do=reset-pad]").click()'); check(await t.ev('__app.settings.now.pad.fire.join()') === '7', 'reset gives the trigger back');
    await press(1); check(await t.until('!__app.state.settingsOpen', 2000), 'B closes the settings');
    await mission(t);
    await set({ axes: [0.6, 0, 0, 0] }); await sleep(200); await set(); await pic(t, 'pad-building');
    await set({ axes: [0, -0.5, 0, 0] }); await sleep(150); await set(); await rest(t);
    const x0 = await t.ev('__game.pic.r.camera.x'), over2 = await t.ev('(()=>{const e=document.elementFromPoint(...document.querySelector(".pad-pointer").style.transform.match(/[\\d.]+/g).map(Number));return e===__game.pic.canvas?"the picture":e?.className})()');
    await set({ axes: [0, 0, 1, 0] }); await sleep(400); await set(); const moved = await t.ev('__game.pic.r.camera.x') - x0;
    check(moved > 20, 'the right stick moves the view', `${Math.round(moved)}, pointer over ${over2}`);
    // Building: the pointer pulls a beam from the joint under the gun, upward, and LB takes it back.
    const joint = (dx, dy) => t.ev(`(()=>{const c=__game.pic.r.camera,r=__game.ed.rig,at=r.parts.find(p=>p.kind==='cannon').at;let best=null;for(let x=-40;x<=40;x++)for(let y=-40;y<=40;y++)if(((y+128)*256+x+128)===at)best=[x,y];return best&&[c.toScreenX(r.x+(best[0]+${dx})*10),c.toScreenY(r.y+(best[1]+${dy})*10)]})()`);
    const steer = async (to, down) => t.ev(`new Promise(done=>{const to=${JSON.stringify(to)},end=performance.now()+6000;const go=()=>{const at=document.querySelector(".pad-pointer").style.transform.match(/[\\d.]+/g).map(Number),dx=to[0]-at[0],dy=to[1]-at[1],d=Math.hypot(dx,dy),p=window.__pad;if(d<3||performance.now()>end){p.axes=[0,0,0,0];done(d<3);return}const m=Math.max(.3,Math.min(1,Math.sqrt(d/260)));p.axes=[dx/d*m,dy/d*m,0,0];p.buttons[0]={pressed:${!!down},value:${down ? 1 : 0}};requestAnimationFrame(go)};go()})`);
    await t.ev('__game.ed.showRig();__game.changed()'); await sleep(300); await rest(t);
    const from = await joint(0, 0), beams = await t.ev('__game.ed.rig.beams.length');
    if (!from) check(false, 'the joint of the gun was not found');
    else {
      check(await steer(from), 'the stick brings the pointer to a joint', from.map(Math.round).join());
      await set({ down: [0] }); await sleep(120); await steer(await joint(0, -6), true); await sleep(150); await pic(t, 'pad-beam'); await set(); await sleep(400);
      check(await t.ev('__game.ed.rig.beams.length') === beams + 1, 'pulling from it with A held builds a beam', `${beams} to ${await t.ev('__game.ed.rig.beams.length')}`);
      await press(4); check(await t.ev('__game.ed.rig.beams.length') === beams, 'LB takes it back');
    }
    await press(3); check(await t.until('__app.waits&&__game.pilot.mode==="rig"', 10000), 'Y is Go');
    await stands(t, check, 'after Go'); await pic(t, 'pad-battle');
    check(await t.ev('document.querySelector(".pad-pointer").hidden&&document.querySelector("[data-hold=fire] kbd").textContent') === 'RT', 'in the battle there is no pointer, and the buttons show the controller');
    await set({ axes: [0, 0, 0, -1] }); await sleep(500);
    check(Math.abs(await t.ev('__game.pilot.aim.angle') - 90) < 3 && await t.ev('__app.waits'), 'the right stick aims, and that is no first move', await t.ev('__game.pilot.aim.angle'));
    await set(); await sleep(100); const p0 = await t.ev('__game.pilot.aim.power'); await set({ down: [5] }); await sleep(400); await set();
    check(await t.ev('__game.pilot.aim.power') > p0 + 5 && Math.abs(await t.ev('__game.pilot.aim.angle') - 90) < 3, 'RB gives more power, and the aim stays');
    await set({ axes: [1, 0, 0, 0], down: [7] }); check(await runs(t), 'driving begins the battle'); await sleep(400);
    check(await t.ev('__game.pilot.side===1&&__game.pilot.held.has("fire")'), 'it drives and fires at once');
    await set(); await sleep(150); check(await t.ev('__game.pilot.side===0&&__game.pilot.held.size===0'), 'and lets go');
    await press(9); check(await t.until('!!document.querySelector("[data-panel=sheet]")&&!document.querySelector(".pad-pointer").hidden', 2000), 'the menu button opens the menu of the game, with the pointer'); await pic(t, 'pad-game-menu');
    await press(1); check(await t.until('!document.querySelector("[data-panel=sheet]")&&document.querySelector(".pad-pointer").hidden', 2000), 'B closes it, and the battle has the controller again');
    await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 300 }); await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 460, y: 330 }); await sleep(300);
    check(await t.ev('document.querySelector("[data-hold=fire] kbd").textContent') === 'Space', 'a move of the mouse, and the buttons show the keys again');
  },
};

setTimeout(() => { console.error('FAIL: not done after two minutes'); process.exit(1); }, 120000).unref();
await Promise.all(parts.map(async (part) => {
  const check = make(part), touch = part === 'touch', { pages: [t], close } = await openHere({ urls: [base], touch, width: touch ? 844 : 1440, height: touch ? 390 : 900 });
  try {
    if (!await t.until('!!window.__app&&!!document.querySelector("[data-menu=settings]")', 30000)) throw new Error('the menu did not come');
    await sleep(300);
    await PARTS[part](t, check);
  } catch (e) { check(false, String(e.message ?? e)); await pic(t, `${part}-stopped`); }
  for (const e of new Set(t.errors)) check(false, `page error: ${e.slice(0, 300)}`);
  await close();
}));
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
