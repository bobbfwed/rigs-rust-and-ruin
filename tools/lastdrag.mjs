// Holds an aim until the planning time runs out: what was dragged last must be played, and the battle must
// appear although the hand never let go. Takes a minute and a half (the first round is long).
//   node tools/lastdrag.mjs [mouse|touch] [http://localhost:5173/] [--gpu]
import { openPage, sleep, startSolo } from './page.mjs';

const touch = process.argv.includes('touch');
const base = process.argv.slice(2).find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const t = await openPage({ url: `${base}?t=local&debug`, touch, width: touch ? 844 : 1366, height: touch ? 390 : 720 });
let code = 0;
try {
  await startSolo(t, { planMs: 45000, playerCount: 4, live: false });
  await t.ev('(()=>{const e=__game.ed,g=e.rig.parts.find(p=>p.kind==="cannon");const i=e.addOrder("fire","p"+g.at,60);e.selectOrder(i);e.refresh();__game.changed()})()');
  await sleep(1500);
  if (!await t.until('__app.msLeft(__app.room.deadline)<4500', 100000)) throw new Error('the time does not run');
  const h = await t.ev('[__game.ed.handle.x,__game.ed.handle.y]');
  await t.down(...h);
  // The aim creeps one way, so that the difference says how old the plan is that was played.
  let last = null;
  for (let i = 0; i < 600; i++) {
    const o = await t.ev('__app.room.phase==="planning"&&__game.ed?__game.ed.model.items[0].o:null');
    if (!o) break;
    last = o;
    await t.move(h[0] - i * 0.2, h[1] + 6 + i * 0.05, 1);
  }
  if (!await t.until('__app.room.phase==="battle"&&!!__game.battle', 8000)) throw new Error('the battle does not appear while something is held');
  const played = await t.ev('__game.battle.runs.find(r=>r.seat===__app.mySeat)?.orders[0]??null');
  await t.up();
  const ok = played && Math.abs(played.power - last.power) <= 5 && Math.abs(((played.angle - last.angle + 540) % 360) - 180) <= 5;
  console.log(`${ok ? 'PASS' : 'FAIL'}  the aim held to the end is played: ${JSON.stringify(last)} / ${JSON.stringify(played)}`);
  if (!ok || t.errors.length) code = 1;
  if (t.errors.length) console.log(t.errors.slice(0, 3));
} catch (e) { code = 1; console.log(`FAIL  ${e.message}`); }
await t.close();
process.exit(code);
