// The listening page (sound.html): every sound at a touch, and a scripted battle with its sound. Development only.

import { battle } from '../sim/scenarios';
import type { Battle } from '../sim/scenarios';
import { hop, tilt } from '../sim/physics';
import * as check from './check';
import { AudioEngine, UI_SOUNDS } from './index';
import { OPEN } from './place';
import { SOUNDS, SOUND_IDS, isUi } from './sounds';
import type { SoundId } from './sounds';
import { localStorageStore } from '../session/store';
import { SOUNDS as SETTING, SOUND_GROUPS, SettingsBook } from '../settings';

const audio = new AudioEngine();
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const TITLES: [string, SoundId][] = [
  ['Weapons', 'scatter'], ['Explosions and ground', 'boomSmall'], ['Struck', 'hitTimber'], ['Under load', 'creakTimber'], ['Breaking', 'snapTimber'],
  ['Getting about', 'landLight'], ['Dome, Core, crate, thunder', 'domeHit'], ['Without end (touch again to stop)', 'engine'], ['Flying and fuel (the last two without end)', 'burnOn'],
];
const list = $('list');
let far = 0;
const on = new Set<number>();

function group(title: string): HTMLElement {
  const h = document.createElement('h2');
  h.textContent = title;
  const d = document.createElement('div');
  d.className = 'group';
  list.append(h, d);
  return d;
}
function button(to: HTMLElement, text: string, act: (b: HTMLButtonElement) => void): void {
  const b = document.createElement('button');
  b.textContent = text;
  b.dataset.sound = text;
  b.onclick = (): void => act(b);
  to.append(b);
}

let box = list;
SOUND_IDS.forEach((id, i) => {
  if (isUi(i)) return;
  const title = TITLES.find((t) => t[1] === id);
  if (title) box = group(title[0]);
  button(box, id, (b) => {
    const p = audio.player;
    if (!p) return;
    const cut = OPEN * (1 - far) ** 2 + 260;
    const gain = (1 - far) ** 1.5;
    if (SOUNDS[i]!.loop) {
      if (on.delete(i)) p.level(i, 0, cut, 0, 1);
      else { on.add(i); p.level(i, gain, cut, 0, 1); }
      b.classList.toggle('on', on.has(i));
    } else p.play(i, gain, cut, 0, 0, 1, 50);
  });
});
box = group('Interface');
for (const name of UI_SOUNDS) button(box, name, () => audio.ui(name));

$<HTMLInputElement>('far').oninput = (e): void => { far = Number((e.target as HTMLInputElement).value); };
// (The same settings as in the game: what is set here is set there, too.)
const book = new SettingsBook(localStorageStore());
audio.setLevels(book.now.sound);
for (const g of SOUND_GROUPS) {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'range', min: '0', max: '1', step: '0.01', value: String(book.now.sound[g]) });
  input.dataset.level = g;
  input.oninput = (): void => { book.setSound(g, Number(input.value)); audio.setLevels(book.now.sound); };
  input.onchange = (): void => audio.sample(g);
  label.append(SETTING[g].name, input);
  $('levels').append(label);
}
const mute = $<HTMLButtonElement>('mute');
const showMute = (): void => { mute.textContent = audio.muted ? 'Sound is off' : 'Sound is on'; mute.classList.toggle('on', !audio.muted); };
mute.onclick = (): void => { audio.mute(!audio.muted); showMute(); };
showMute();
const wind = $<HTMLButtonElement>('wind');
let windy = false;
wind.onclick = (): void => { windy = !windy; audio.ambience(windy); wind.classList.toggle('on', windy); };

// The battle, drawn as bare lines: this page is for the ears.
const view = $<HTMLCanvasElement>('view');
const g = view.getContext('2d')!;
const camera = { x: 0, y: 0, k: 0.7, w: 0 };
let fight: Battle | null = null;
let follow = 0;
let due = 0;
let last = 0;
const ruin = { kind: 'storm' as const, left: 300, right: 1e9, floor: 1e9 };

const start = $<HTMLButtonElement>('battle');
start.onclick = (): void => {
  fight = fight ? null : battle();
  start.textContent = fight ? 'Stop the battle' : 'Start a battle';
  start.classList.toggle('on', !!fight);
  due = 0;
};
$('next').onclick = (): void => { follow = (follow + 1) % 8; };
$('hop').onclick = (): void => { if (fight) hop(fight.world, follow, 90, 100); };
$('tilt').onclick = (): void => { if (fight) tilt(fight.world, follow, fight.world.rigTilting[follow] === 0 ? 1 : 0); };
$<HTMLInputElement>('zoom').oninput = (e): void => { camera.k = 2 ** Number((e.target as HTMLInputElement).value); };

function draw(b: Battle): void {
  const w = b.world;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, view.width, view.height);
  g.setTransform(camera.k, 0, 0, camera.k, view.width / 2 - camera.x * camera.k, view.height / 2 - camera.y * camera.k);
  g.lineWidth = 2 / camera.k;
  for (let i = 0; i < w.nb; i++) {
    if (w.bBroken[i] !== 0) continue;
    const l = Math.min(1, Math.abs(w.bLoad[i]!));
    g.strokeStyle = `hsl(${210 - 200 * l} 70% 60%)`;
    g.beginPath();
    g.moveTo(w.jx[w.bA[i]!]!, w.jy[w.bA[i]!]!);
    g.lineTo(w.jx[w.bB[i]!]!, w.jy[w.bB[i]!]!);
    g.stroke();
  }
  g.fillStyle = '#fff2c0';
  for (let i = 0; i < w.ns; i++) if (w.shLive[i] !== 0) g.fillRect(w.shX[i]! - 4, w.shY[i]! - 4, 8, 8);
  for (let r = 0; r < w.nr; r++) if (w.rigAlive[r] !== 0) { g.beginPath(); g.arc(w.jx[w.rigCore[r]!]!, w.jy[w.rigCore[r]!]!, 12, 0, 7); g.fill(); }
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  due = Math.min(5, due + ((now - last) / 1000) * 60);
  last = now;
  if (!fight) return;
  camera.w = view.width = view.clientWidth;
  view.height = view.clientHeight;
  const w = fight.world;
  for (; due >= 1; due--) {
    fight.tick();
    const c = w.rigCore[follow]!;
    camera.x += (w.jx[c]! - camera.x) * 0.1;
    camera.y += (w.jy[c]! - camera.y) * 0.1;
    audio.onEvents(w, camera, ruin);
  }
  draw(fight);
  if (w.tick >= 1200) start.click();
}
requestAnimationFrame(frame);

(window as unknown as { __sound: unknown }).__sound = { audio, check, ids: SOUND_IDS, rows: SOUNDS };
