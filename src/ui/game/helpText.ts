// What the help says, for live and for planned battles.

import { FLAK_SHOTS } from '../../sim/index';

type Lines = readonly (readonly [string, string])[];

const BUILD: Lines = [
  ['Pull from a joint', 'A new beam. Or tap the joint, then the point it should reach; the next tap goes on from there.'],
  ['Pull from a beam, or onto one', 'It gets a joint there, for nothing. A part can be put on a beam in the same way.'],
  ['Long beams', 'A beam can be up to three times as long as is good for it. Beyond that its price grows faster and faster, and it buckles sooner: the box at your hand says both. Brace a long beam in the middle and it holds more.'],
  ['Lift, Mirror', 'Lift hangs the rig on a crane, so that you can build under the Core; or pull the grip over the rig. It is set down by itself before the battle. Mirror builds both sides at once.'],
  ['Tap a beam or part', 'Another material, mend it, or take it off.'],
  ['Pull a part from the side', 'Bolts it onto a joint. Or choose it, then tap the joint.'],
  ['Drive and Level, in the shop', 'Drive: a better engine and tread for all wheels. Level: the device that gets the rig up again. Bigger wheels and tracks cross holes that stop small ones.'],
  ['Drag beside the rig, two fingers', 'Move and zoom the view. It stays where you put it; My rig brings it back.'],
  ['Look at the last shots', 'After a battle the summary says where each one went, and their paths can be shown.'],
  ['Arrows on the overview', 'Shots were heard from that side, by somebody you cannot see. Three arrows are near, one is very far.'],
];
const LIVE: Lines = [
  ['Aim', 'The arrow at the gun is the direction, its scale the power. Only the first bit of the flight is shown: watch where a shot goes, and correct. The mouse has full power about a hand from the gun, or at the edge of the window.'],
  ['Fire', 'Goes on for as long as it is held, each gun as soon as it is loaded.'],
  ['Hop', 'Hold it and let go: the longer it was held, the further. Together with left or right it goes that way. Uses jump fuel; driving needs none.'],
  ['Brace', 'Digs in while it is held: far less recoil and push.'],
  ['Level', 'Sets the rig level with the ground when it lies on its side or sits askew, by the device you have fitted: the gyro holds it so for as long as you like and burns fuel, side jets snap it round at once for a lot of fuel, legs push it up from the ground for nothing.'],
  ['Eject', 'Throws your Core out of a rig that is lost: press it twice. You steer it from then on: left, right, and small jumps. Roll it to where it is safe.'],
];
const PLANNED: Lines = [
  ['Tap a gun, pull its handle', 'Aims it. The dots are its flight; at their end stands by how much it misses whoever is known there. The broken line is as far as the gun throws at all.'],
  ['"If its flak misses it"', `A flak gun in sight covers that place. Fire several guns at once: it stops one or two of them, and after ${FLAK_SHOTS} shots it is empty. A railgun it cannot stop. An EMP shell that gets through switches it off, and no dome holds EMP.`],
  ['Tap a line of the timeline', 'A shot or a hop at that second. Pull on Move to drive, on Brace to stand fast, also over a drive.'],
  ['Pull along the seconds', 'Shows your rig at that moment of the plan: where it is, what has broken. Play runs from there, up to four times as fast. Nothing is used up by it.'],
  ['Fire all', 'A shot for every loaded weapon at once, from the playhead on. Guns of one kind are then aimed together; "All" in the bar of a shot switches that on and off.'],
  ['Repeat, in the bar of a shot', 'The same shot again and again until the battle ends, as fast as the gun loads.'],
  ['Tap a hop, pull the pale rig', 'To where you want to land. Pull the top of the arc up to get over a wall, and the turning grip to land at an angle, or after a somersault. Longer hops take more jump fuel.'],
  ['Pull on the Balance line', 'Keeps the rig from falling over on hills, when it brakes or lands, and stands it up if it fell. On a slope it leans along a little. Pull its handle to lean it over instead. Uses jump fuel, like hops; driving needs none. With side jets or legs fitted the line is called Level: tap it where they should set the rig level, once.'],
  ['Eject, during the battle', 'Throws your Core out of a rig that is lost: press it twice. A Core that is out, also one that was torn out, is steered by you: left, right, and small jumps. Roll it to where it is safe.'],
];
const LIVE_KEYS: Lines = [
  ['A, D or arrows', 'Drive, or roll a loose Core'], ['Mouse', 'Aim: direction and power'], ['Space or left button', 'Fire, for as long as it is held (a loose Core jumps)'], ['W or up', 'Hop: hold it, then let go'], ['S or down', 'Brace'],
  ['T', 'Level with the ground'], ['Q, E', 'Lean (only with the gyro)'], ['1 to 9, 0', 'Choose a gun; once more for all of its kind; all guns'], ['F, R', 'Shields, overcharge (twice)'], ['X', 'Eject the Core (twice)'], ['Wheel', 'Zoom'],
];
const PLAN_KEYS: Lines = [
  ['Space', 'Play the plan, and pause'], ['Arrows', 'Move a chosen hop; else the view'], ['Shift while dragging', 'Tenths of a second on the timeline'], ['X, in the battle', 'Eject the Core (twice)'], ['A, D, Space', 'Steer a loose Core'],
];
const KEYS: Lines = [
  ['1 to 6', 'Material'], ['L', 'Lift the rig, or set it down'], ['Page up, down', 'Lift it higher, or lower'], ['Ctrl Z, Ctrl Y', 'Undo, redo'], ['Delete', 'Remove what is selected'], ['Right click', 'Remove a beam or part'], ['+ and −', 'Zoom the view'], ['M', 'My rig, wide view'], ['Esc', 'Let go, close'], ['?', 'This list'],
];

export interface HelpPart { title: string; lines: Lines; keys?: true }
/** The battle of this match first, keys last. */
export function helpParts(live: boolean): HelpPart[] {
  return live ? [{ title: 'Keys of the live battle', lines: LIVE_KEYS, keys: true }, { title: 'The live battle', lines: LIVE }, { title: 'Building', lines: BUILD }, { title: 'Keys while building', lines: KEYS, keys: true }]
    : [{ title: 'Building', lines: BUILD }, { title: 'The plan and its battle', lines: PLANNED }, { title: 'Keys', lines: [...PLAN_KEYS, ...KEYS], keys: true }];
}
