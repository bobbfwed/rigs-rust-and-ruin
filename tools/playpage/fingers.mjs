// The hands in front of the browser: turns what the player inside the page wants (inside.mjs) into real keys, mouse moves and touches.

const KEY = { left: ['a', 'KeyA', 65], right: ['d', 'KeyD', 68], jump: ['w', 'KeyW', 87], leanl: ['q', 'KeyQ', 81], leanr: ['e', 'KeyE', 69], brace: ['s', 'KeyS', 83], fire: [' ', 'Space', 32] };
const LETTER = (k) => [k, /\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`, k.toUpperCase().charCodeAt(0)];
/** Each control has a finger of its own; left and right are both the thumb on the stick, and buttons that are only pressed share one. */
const FINGER = { stick: 1, jump: 2, aim: 3, fire: 4, leanl: 5, leanr: 6, brace: 7, button: 8 };
/** The thumb pushes the stick this far to the side, in pixels: nearly as far as it goes. */
const PUSH = 42;
/** A finger or a key that only presses something stays down this long, ms. */
const PRESS_MS = 40;

/** Listens to what the page asks for. `over()`: is called when the battle has ended. */
export async function makeFingers(t, touch) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const down = new Map(), held = new Set();
  let queue = Promise.resolve(), over = () => {}, count = 0, mouse = [t.width / 2, t.height / 2], stick = null, faults = [], space = false, aims = null;

  const points = () => [...down].map(([id, [x, y]]) => ({ id, x, y, radiusX: 10, radiusY: 12, force: 0.6 }));
  const send = (type, touchPoints) => t.send('Input.dispatchTouchEvent', { type, touchPoints });
  const put = (id, x, y) => { const type = down.has(id) ? 'touchMove' : 'touchStart'; down.set(id, [x, y]); return send(type, points()); };
  // (An end names the finger that is lifted, unless it is the last.)
  const lift = (id) => { const p = points().find((q) => q.id === id); if (!p) return null; down.delete(id); return send('touchEnd', down.size ? [p] : []); };
  const key = (type, [k, code, vk]) => t.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk });
  const button = (type) => t.send('Input.dispatchMouseEvent', { type, x: mouse[0], y: mouse[1], button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });

  /** The row of tools on a phone goes on beyond its end: a finger pulls it along until the button is there. */
  async function pull(selector) {
    for (let i = 0; i < 4; i++) {
      const q = await t.ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),box=e?.closest('.pilot-tools')?.getBoundingClientRect();if(!box)return null;const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {at:[x,y],free:e.contains(document.elementFromPoint(x,y)),mid:box.x+box.width/2,wide:box.width}})()`);
      if (!q) return null;
      if (q.free) return q.at;
      const far = Math.max(-q.wide * 0.4, Math.min(q.wide * 0.4, q.mid - q.at[0]));
      await put(FINGER.button, q.mid - far / 2, q.at[1]);
      for (let k = 1; k <= 6; k++) { await put(FINGER.button, q.mid - far / 2 + (far * k) / 6, q.at[1]); await sleep(10); }
      await lift(FINGER.button); await sleep(60);
    }
    return null;
  }

  async function byTouch(a) {
    if (a.aim) return put(FINGER.aim, ...a.aim);
    if (a.press) {
      const at = a.free ? a.at : await pull(a.selector);
      if (!at) { faults.push(`cannot reach ${a.selector}`); return null; }
      await put(FINGER.button, ...at); await sleep(PRESS_MS);
      return lift(FINGER.button);
    }
    if (a.on) held.add(a.hold); else held.delete(a.hold);
    if (a.hold === 'left' || a.hold === 'right') {
      // (Both wanted: one thumb is where it went last, as of two keys the one pressed last counts.)
      const last = [...held].findLast((h) => h === 'left' || h === 'right'), side = !last ? 0 : last === 'right' ? 1 : -1;
      if (!side) return lift(FINGER.stick);
      if (!down.has(FINGER.stick)) { if (!a.at) { faults.push('no stick'); return null; } stick = a.at; await put(FINGER.stick, ...stick); }
      return put(FINGER.stick, stick[0] + PUSH * side, stick[1]);
    }
    if (!a.on) return lift(FINGER[a.hold]);
    const at = a.free ? a.at : await pull(a.selector);
    // (Let go again while the row was being pulled.)
    if (!at) { faults.push(`cannot reach ${a.selector}`); return null; }
    return put(FINGER[a.hold], ...at);
  }
  async function byKeys(a) {
    if (a.aim) { mouse = a.aim; return t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mouse[0], y: mouse[1], ...(held.has('fire') && !space ? { button: 'left', buttons: 1 } : {}) }); }
    if (a.press) { const k = LETTER(a.press); await key('rawKeyDown', k); await sleep(PRESS_MS); return key('keyUp', k); }
    if (a.on) held.add(a.hold); else held.delete(a.hold);
    // The mouse aims, so its button fires.
    if (a.hold === 'fire') { if (a.on) space = a.space; if (!space) return button(a.on ? 'mousePressed' : 'mouseReleased'); }
    return key(a.on ? 'rawKeyDown' : 'keyUp', KEY[a.hold]);
  }

  await t.send('Runtime.addBinding', { name: '__act' });
  t.ws.addEventListener('message', (m) => {
    const g = JSON.parse(m.data);
    if (g.method !== 'Runtime.bindingCalled' || g.params.name !== '__act') return;
    const a = JSON.parse(g.params.payload);
    if (a.end) { over(); return; }
    count++;
    // (The browser takes its time over every move of a finger. Of several moves that wait only the last counts, or the hand would trail further and further behind.)
    if (a.aim && aims) { aims.aim = a.aim; return; }
    aims = a.aim ? a : null;
    queue = queue.then(() => { if (aims === a) aims = null; return touch ? byTouch(a) : byKeys(a); }).catch((e) => faults.push(e.message));
  });

  return {
    /** How many inputs there were, and what could not be done, since the last `begin`. */
    get count() { return count; },
    get faults() { return faults; },
    begin() { count = 0; faults = []; return new Promise((r) => { over = r; }); },
    /** Everything is let go. */
    async rest() {
      await queue;
      if (touch) for (const id of [...down.keys()]) await lift(id);
      else for (const h of [...held]) await byKeys({ hold: h, on: false });
      held.clear(); down.clear();
    },
  };
}
