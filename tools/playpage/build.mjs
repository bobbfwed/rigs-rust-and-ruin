// Building on the page as a player does it: the tiles of the shop, the buttons Mirror and Remove, taps on joints and beams, and beams pulled
// from joint to joint. After every step the rig has to be what the tool has after the same step.

import { sleep } from '../page.mjs';

/** On a phone the thing in the hand hangs this far over the finger (LIFT in src/ui/game/pointer.ts), fully once the finger has gone this far. */
const OVER = 58, OVER_AT = 36;

const camera = '__game.pic.r.camera';
/** The picture has come to rest. */
export const rest = (t) => t.until(`(()=>{const c=${camera};return Math.abs(c.tk/c.k-1)<.002&&Math.hypot(c.tx-c.x,c.ty-c.y)*c.k<.6})()`, 8000);

/** What inside.mjs exports has to stand in the page as `__inside`. */
export function makeBuilding(t) {
  const { touch, width: W, height: H } = t, js = JSON.stringify;
  const spot = async (what, a) => t.ev(`__inside.spot(${js(what)},${js(a)},${touch})`);

  /** From closer by, or from further away, with the wheel or two fingers. */
  async function zoom(nearer, at = [W / 2, H / 2]) {
    if (touch) await t.pinch(at, nearer ? 40 : 90, nearer ? 70 : 60); else await t.wheel(...at, nearer ? -300 : 250);
    await sleep(150); await rest(t);
  }
  /** Where to press for a step; looks from another distance if it has to. */
  async function find(what, a) {
    let q = null;
    for (let i = 0; i < 8; i++) {
      q = await spot(what, a);
      if (q.at) return q;
      await zoom(!!q.far);
    }
    throw new Error(`no place on the screen for ${what} ${a.join()}: ${q?.far ? 'something else always lies under the hand' : 'it is always covered'}`);
  }
  async function tool(name) {
    if (await t.ev('__game.ed.tool') === name) return;
    await t.press(`[data-tool="${name}"]`); await sleep(120); await rest(t);
  }
  async function mirror(on) { if (await t.ev('__game.ed.mirror') !== on) { await t.press('[data-do="mirror"]'); await sleep(120); } }

  /** Where the finger has to be so that what hangs over it is at `to`. */
  function under(from, to) {
    if (!touch) return to;
    // (From below: a beam of one step straight up needs the finger to move further than a tap does.)
    let y = to[1] + OVER;
    for (let i = 0; i < 40; i++) y += (to[1] + OVER * Math.min(1, Math.hypot(to[0] - from[0], y - from[1]) / OVER_AT) - y) * 0.5;
    return [to[0], y];
  }
  /** Both ends of a beam in the free part of the picture: for a long one it has to be looked at from further away. */
  async function frame(a) {
    // (What hangs down far needs room for the finger below it: with two fingers the picture goes up.)
    const low = touch ? await t.ev(`(()=>{const c=${camera};return c.toScreenY(__game.ed.rig.y+${Math.max(a[1], a[3])}*10)})()`) + OVER - (H - 60) : 0, high = Math.min(low, H - 190);
    if (high > 0) { await t.slide([W / 2, H / 2 + high / 2], [W / 2, H / 2 - high / 2]); await rest(t); }
    for (let i = 0; i < 6 && ((await spot('end', a.slice(0, 2))).off || (await spot('end', a.slice(2, 4))).off); i++) await zoom(false);
  }
  /** Pulls a beam from one place to another. False if it would not have gone there: then nothing is built. */
  async function pull(a) {
    await frame(a);
    const from = await find('joint', a.slice(0, 2)), want = await t.ev(`__inside.key(${a[2]},${a[3]})`);
    await t.down(...from.at);
    let ok = false;
    for (let i = 0; i < 6 && !ok; i++) {
      // (Asked anew each time: at the edge the picture goes along.)
      const to = under(from.at, await t.ev(`(()=>{const c=${camera},r=__game.ed.rig;return [c.toScreenX(r.x+${a[2]}*10),c.toScreenY(r.y+${a[3]}*10)]})()`));
      if (to[0] < 2 || to[1] < 2 || to[0] > W - 2 || to[1] > H - 2) break;
      await t.move(...to, i ? 3 : 8); await sleep(90);
      ok = await t.ev('__inside.inHand()') === want;
    }
    // (Back to where it came from: there is no beam then.)
    if (!ok) { await t.move(...from.at, 6); await sleep(60); }
    await t.up(); await sleep(200); await rest(t);
    return ok;
  }
  /** The other way: a tap on the joint, a tap on the other end. Then a tap there once more, or the next beam would go on from it. */
  async function twoTaps(a) {
    const from = await find('joint', a.slice(0, 2));
    if (from.full || from.middle) return false;
    if (await t.ev('__game.ed.armed') === null) await t.tap(...from.at);
    const to = await spot('end', a.slice(2));
    if (to.at) await t.tap(...to.at);
    if (await t.ev('__game.ed.armed') !== null) { const q = await spot('end', to.at ? a.slice(2) : a.slice(0, 2)); if (q.at) await t.tap(...q.at); }
    await rest(t);
    return !!to.at;
  }

  async function step({ what, a, mirror: both }) {
    if (what === 'tune') {
      await t.press('[data-fit="drive"]'); await sleep(200);
      await t.press(`[data-do="tune-${a[0]}"]`); await sleep(120); await t.press('[data-do="fit-close"]'); return;
    }
    if (what === 'gear') { await t.press('[data-fit="level"]'); await sleep(200); await t.press(`[data-gear="${a[0]}"]`); await sleep(120); await t.press('[data-do="fit-close"]'); return; }
    await mirror(both);
    if (what === 'part') { await tool(a[2]); await t.tap(...(await find('part', a)).at); return; }
    if (what === 'cut' || what === 'unpart') { await tool('cut'); await t.tap(...(await find(what, a)).at); return; }
    if (what === 'beam') { await tool(a[4] ?? 'timber'); if (!await pull(a) && !await twoTaps(a)) throw new Error('the beam goes neither by pulling nor with two taps'); return; }
    throw new Error(`there is no way to do "${what}" on the page`);
  }

  const now = () => t.ev('__inside.rigNow()'), said = () => t.ev('__game.toast.hidden?"":__game.toast.textContent');
  const differs = (have, want) => ['parts', 'beams', 'rest'].filter((k) => js(have[k]) !== js(want[k])).map((k) => (k === 'rest' ? `money, gear and steps ${have[k]} instead of ${want[k]}` : `${k}: too much [${have[k].filter((q) => !want[k].includes(q))}], missing [${want[k].filter((q) => !have[k].includes(q))}]`)).join('; ');

  return {
    /** Does all steps. Returns what was not as it should be: words, or null. */
    async build(steps) {
      for (const [i, s] of steps.entries()) {
        const name = `step ${i + 1} of ${steps.length}, ${s.mirror ? 'both sides, ' : ''}${s.what}(${s.a.join()})`;
        // (With Mirror on one press does what the solution says once for each side.)
        try { await step(s); } catch (e) { return `${name}: ${e.message}`; }
        await rest(t);
        let wrong = differs(await now(), s.want);
        // The press may have been a moment too early for the page.
        if (wrong) { await sleep(400); wrong = differs(await now(), s.want); }
        if (wrong) return `${name}: ${wrong}. The page says: ${await said() || 'nothing'}`;
      }
      return null;
    },
  };
}
