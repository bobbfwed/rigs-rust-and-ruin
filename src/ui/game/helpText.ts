// What the help says, for live and for planned battles.

import { PAD, PAD_ACTIONS, buttonName, keyName } from '../../settings';
import type { KeyAction, Settings } from '../../settings';
import { FLAK_SHOTS } from '../../sim/index';

type Lines = readonly (readonly [string, string])[];

const BUILD: Lines = [
  ['Pull from a joint', 'A new beam. Or tap the joint, then the point it should reach; the next tap goes on from there.'],
  ['Pull from a beam, or onto one', 'It gets a joint there, for nothing. A part can be put on a beam in the same way.'],
  ['Long beams', 'A beam can be up to three times as long as is good for it. Beyond that its price grows faster and faster, and it buckles sooner: the box at your hand says both. Brace a long beam in the middle and it holds more.'],
  ['Lift, Mirror', 'Lift hangs the rig on a crane, so that you can build under the Core; or pull the grip over the rig. It is set down by itself before the battle. Mirror builds both sides at once.'],
  ['Tap a beam or part', 'Another material, mend it, or take it off.'],
  ['Pull a part from the side', 'Bolts it onto a joint. Or choose it, then tap the joint.'],
  ['Drive and Balance, in the shop', 'Drive: a better engine and tread for all wheels. Balance: the device that turns the rig, and the switch for balancing by itself. Bigger wheels and tracks cross holes that stop small ones.'],
  ['Drag beside the rig, two fingers', 'Move and zoom the view. It stays where you put it; My rig brings it back.'],
  ['Look at the last shots', 'After a battle the summary says where each one went, and their paths can be shown.'],
  ['Arrows on the overview', 'Shots were heard from that side, by somebody you cannot see. Three arrows are near, one is very far.'],
];
const LIVE: Lines = [
  ['Aim', 'The arrow at the gun is the direction, its scale the power. Only the first bit of the flight is shown: watch where a shot goes, and correct. The mouse has full power about a hand from the gun, or at the edge of the window.'],
  ['Fire', 'Goes on for as long as it is held: each gun fires again as soon as it is loaded, and the ring around the button fills until the next shot. All guns fire together unless you choose one; choose it again for all of its kind, and All for every gun. A gun that cannot turn that far aims as near as it can. On a phone the aiming ring fires too when you pull it out to its rim, with the power at which your thumb last rested; the button over it switches that off.'],
  ['Hop', 'Hold it and let go: the longer, the further. Together with left or right it goes that way. Uses fuel, which comes back after a moment; driving needs none.'],
  ['Fly', 'With enough thrusters W burns them for as long as you hold it. In the air Q and E lean the rig, and it flies that way. On a phone: stick up, and sideways. Ease off early: fuel runs out, and you fall.'],
  ['Brace', 'Digs in while it is held: far less recoil and push.'],
  ['Push up', 'Only with push-off legs: they push the rig up from the ground, out of a hole for example, and set it down level. Once every 5 s.'],
  ['Auto', 'On unless you switch it off. It balances the rig all the time: upright in the air, along the ground when it lands and drives, and it gets up when it has fallen over. Side jets make that faster. Your own Lean goes first.'],
  ['Eject', 'Throws your Core out of a rig that is lost: press it twice. You steer it from then on: left, right, and jump. It is faster than any wheel, and rolls straight through rigs and wreckage: nobody can hold it. Held, Jump goes on at every landing. Shells still hurt it, so get it to where it is safe.'],
];
const PLANNED: Lines = [
  ['Tap the ground', 'The rig goes there, and finds the way by itself: it drives, hops or, if it can, flies. Tap again for the next place. Move shows the ground it can get to; My rig takes you back to building.'],
  ['Tap a flag, or pull it', 'Tap it to let the rig wait there, or to take the stop away. Pull it to another place. A red flag is not reached, and says why. The pale rig stands where yours will be, with the second at which it is there.'],
  ['A warning sign on the way', 'Something breaks there, or the rig falls over: usually a deep drop. It goes there all the same, if you leave it so.'],
  ['The Route line', 'What the rig does when: only to be read. Tap it to see that moment. Pull at the small flag of a stop to make the rig wait there longer.'],
  ['Tap a gun, pull its handle', 'Aims it. Or pull the cross to where the shell should come down. The dots are its flight; at their end stands by how much it misses whoever is known there. The broken line is as far as the gun throws at all.'],
  ['"If its flak misses it"', `A flak gun in sight covers that place. Fire several guns at once: it stops one or two of them, and after ${FLAK_SHOTS} shots it is empty. A railgun it cannot stop. An EMP shell that gets through switches it off, and no dome holds EMP.`],
  ['Tap a line of the timeline', 'A shot at that second, from wherever the rig is by then. Pull on Brace to stand fast; the rig goes on afterwards.'],
  ['Pull along the seconds', 'Shows your rig at that moment of the plan: where it is, what has broken. Play runs from there, up to four times as fast. Nothing is used up by it.'],
  ['Fire all', 'A shot for every loaded weapon at once, from the playhead on. Guns of one kind are then aimed together. The bar of a shot switches that on and off, for the guns of its kind or for all guns.'],
  ['Repeat, in the bar of a shot', 'The same shot again and again until the battle ends, as fast as the gun loads.'],
  ['Eject, during the battle', 'Throws your Core out of a rig that is lost: press it twice. A Core that is out, also one that was torn out, is steered by you: left, right, and jump. It is faster than any wheel, and rolls straight through rigs and wreckage: nobody can hold it. Held, Jump goes on at every landing. Shells still hurt it, so get it to where it is safe.'],
];
/** The keys as the player has set them. An action without one is left out. */
const keysOf = (s: Settings): { one: (...a: KeyAction[]) => string; all: (...a: KeyAction[]) => string } => {
  const say = (codes: readonly string[]): string => codes.map(keyName).join(', ');
  return { one: (...a): string => say(a.flatMap(k => s.keys[k].slice(0, 1))), all: (...a): string => say([0, 1].flatMap(i => a.flatMap(k => s.keys[k][i] ?? []))) };
};
const given = (lines: Lines): Lines => lines.filter(([k]) => k !== '');
const liveKeys = (s: Settings, mission: boolean): Lines => {
  const { one, all } = keysOf(s), surge = mission ? s.keys.surge.filter(c => !s.keys.again.includes(c)).slice(0, 1).map(keyName).join() : one('surge');
  return given([
    // (In a mission R begins the try anew, so the overcharge has another key.)
    ...(mission ? [[all('again'), 'Again: from the start with the same rig, at any time'], [all('back'), 'Back to building, at any time']] as const : []),
    [all('left', 'right'), 'Drive, or roll a loose Core'], ['Mouse', 'Aim: direction and power'], [[all('fire'), 'left button'].filter(Boolean).join(', '), 'Fire, for as long as it is held (a loose Core jumps, at every landing)'], [all('jump'), 'Hop, or thrust while held; a loose Core jumps'], [all('brace'), 'Brace'],
    [all('auto'), 'Balancing on, off'], [all('level'), 'Push up, with push-off legs'], [all('leanl', 'leanr'), 'Lean; in the air every rig can'], ['1 to 9, 0', 'Choose a gun; once more for all of its kind; 0 for all guns'], [all('guards'), 'Shields'], [surge, 'Overcharge (twice)'], [all('eject'), 'Eject the Core (twice)'], ['Wheel', 'Zoom'],
  ]);
};
const planKeys = (s: Settings): Lines => {
  const { one } = keysOf(s);
  return given([
    ['Space', 'Play the plan, and pause'], ['Right click on a flag', 'Takes that stop away'], ['Arrows', 'Move the view'], ['Shift while dragging', 'Tenths of a second on the timeline'], [one('eject') && `${one('eject')}, in the battle`, 'Eject the Core (twice)'], [one('left', 'right', 'fire'), 'Steer a loose Core; held, the last one jumps at every landing'],
  ]);
};
const padKeys = (s: Settings, shapes: boolean): Lines => [
  ['Left stick', 'Drive, or roll a loose Core; up: thrust, for a rig that flies'], ['Right stick', 'Aim: the direction'],
  ...given(PAD_ACTIONS.map((a): Lines[number] => [s.pad[a].map(b => buttonName(b, shapes)).join(', '), PAD[a].name])), [buttonName(9, shapes), 'Menu'],
  ['Elsewhere', `The left stick is a pointer, ${buttonName(0, shapes)} presses, ${buttonName(1, shapes)} goes back, the D-pad jumps from button to button. While building: right stick and triggers move and zoom the view, ${buttonName(2, shapes)} removes, ${buttonName(3, shapes)} is Go, ${buttonName(4, shapes)} and ${buttonName(5, shapes)} undo and redo`],
];
const buildKeys = (s: Settings): Lines => given([
  ['1 to 6', 'Material'], [keysOf(s).all('lift'), 'Lift the rig, or set it down'], ['Page up, down', 'Lift it higher, or lower'], ['Ctrl Z, Ctrl Y', 'Undo, redo'], ['Delete', 'Remove what is selected'], ['Right click', 'Remove a beam or part'], ['+ and −', 'Zoom the view'], [keysOf(s).all('view'), 'My rig, wide view'], ['Esc', 'Let go, close'], ['?', 'This list'],
]);

export interface HelpPart { title: string; lines: Lines; keys?: true }
/** The battle of this match first, keys last. */
export function helpParts(live: boolean, mission: boolean, s: Settings, pad: { shapes: boolean } | null = null): HelpPart[] {
  const controller: HelpPart[] = pad ? [{ title: 'Your controller', lines: padKeys(s, pad.shapes) }] : [];
  return live ? [...controller, { title: mission ? 'Keys of the battle' : 'Keys of the live battle', lines: liveKeys(s, mission), keys: true }, { title: 'The live battle', lines: LIVE }, { title: 'Building', lines: BUILD }, { title: 'Keys while building', lines: buildKeys(s), keys: true }]
    : [...controller, { title: 'Building', lines: BUILD }, { title: 'The plan and its battle', lines: PLANNED }, { title: 'Keys', lines: [...planKeys(s), ...buildKeys(s)], keys: true }];
}
