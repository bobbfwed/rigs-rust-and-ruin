// The game's own words where they may be dry: battle messages, knock-outs, the summary, the first hints.
// Buttons, prices, warnings and errors are not here; those stay plain. {a} is the rig it is about, {b}
// the one who did it. Every text is short and fit for any age.

export const LINES = {
  /** Knocked out by someone's shells. */
  shot: [
    "{a}'s tower has reconsidered.",
    '{b} returned {a} to the scrap market.',
    '{a} is now several smaller rigs.',
    '{b} found the off switch on {a}.',
    '{a} has been itemised by {b}.',
    '{a} leaves behind a crater and some optimism.',
    '{b} has concerns about {a}. Had.',
  ],
  /** Knocked out by shells with nobody to thank. */
  shotAlone: ['{a} has met its own ammunition.', '{a} was briefly fireworks.', '{a} aimed high. What goes up kept its appointment.', '{a} has settled the matter internally.', '{a} is no longer taking questions.'],
  crash: ['{a} has learned about corners.', 'Gravity and {a} have reached an agreement.', '{a} parked. Firmly.', '{a} tested the ground. The ground passed.', '{a} is now a very flat rig.'],
  ruin: ['{a} has been filed under weather.', 'The ruin has no notes on {a}. It ate them.', '{a} stayed for the view.', '{a} is rust now. It was always going to be.', '{a} was asked to move along, and did not.'],
  fall: ['{a} has left the map to its own devices.', '{a} found the edge.', '{a} is still falling. It is out of our hands.', 'There was less bridge than {a} had hoped.', '{a} went down in the records. Mostly down.'],
  /** A Core has come out of its cradle, still alive. */
  bare: ["{a}'s Core has gone for a walk.", '{a} has misplaced its rig.', '{a} is travelling light.', "{a}'s Core is outdoors.", '{a} is down to the essentials.'],
  /** The player at this screen picked up a crate. */
  crate: ['Somebody left {n} in a box. Yours now.', '{n} in salvage. No receipt.', 'A crate: {n}, slightly rusty.', '{n}, found. Nobody saw.', 'The box contained {n} and a spider.'],
  /** Above the summary. */
  quiet: ['Nobody was hurt. The ground would disagree.', 'A round of careful landscaping.', 'Much was fired. Little was hit.', 'The hills have lost.', 'All rigs accounted for. Some prouder than others.'],
  rough: ['Several opinions were exchanged.', 'The scrap price has fallen again.', 'It got loud, then it got expensive.', 'Some beams did not make it. They were good beams.', 'Structural feedback has been given.'],
  /** Under it: whom the player saw in this battle, or that it was nobody. */
  sawNone: ['You saw nobody. That does not mean nobody saw you.', 'No sign of the others. Only their noises.', 'You met no one. Good roads, though.', 'Nobody in sight. The dark is keeping quiet about it.', 'All quiet out here. Suspiciously roomy.'],
  saw: ['You caught sight of {a}.', 'Seen from your seat: {a}.', '{a} came into view, and probably saw you too.', 'You now know where to look for {a}.', 'Your lamp found {a}.'],
  mine: ['Your rig has retired. You have not.', 'You are out. The chairs up here are quite good.', 'Your rig gave everything, in all directions.', 'That was your rig. It is evidence now.', 'You may now give advice nobody asked for.'],
  best: ['You did most of the damage. It has been noted.', 'The others are starting to talk about you.', 'Good shooting. Do try to look surprised.', 'Your invoices are in the post.', 'You broke the most. That is a compliment here.'],
  /** After a rehearsal in which nothing broke. */
  held: ['Everything held. Suspicious.', 'Everything held. Nobody was shooting, mind.', 'It held. Write that down.', 'Not a beam broken. Yet.', 'Everything held. Well, today.'],
  /** The match is over. */
  won: ['{a} is the last one standing. It creaks a little.', '{a} wins the hill, and whatever is left of it.', '{a} remains. That was the whole idea.', '{a} wins. The rust gets the rest.', 'All is quiet, except for {a}.'],
  draw: ['Nobody wins. The rust does.', 'A draw. The ground is undefeated.', 'Everyone lost at the same time. Very punctual.', 'No rigs, no winner, no refunds.', 'The night keeps this one.'],
  /** After a try at a mission that was lost: the Core, the time, a friend to be looked after ({a}), what had to be brought. */
  tryCore: [
    'The Core has left the project.', 'That was load testing. Now you know the load.', 'It worked, up to the point where it did not.', 'The Core sends its regards, from several places.',
    'Structurally, a success until the end.', 'Nothing the scrap yard has not seen before.', 'The Core was the important part. Noted for next time.',
  ],
  tryTime: [
    'A fine drive. A little short of anywhere.', 'The flag was not in a hurry either.', 'Time is up. It usually is.', 'Slow is also a speed. Not this one.', 'You would have made it by tomorrow.', 'The clock was the only thing that finished.',
  ],
  tryWard: [
    '{a} had hoped for more of an escort.', '{a} would like to discuss the word "protect".', '{a} is now everybody\'s problem.', 'You are fine. {a} is not. That was the wrong way round.', '{a} trusted you. Briefly.',
  ],
  tryCargo: [
    'You arrived. The cargo had other plans.', 'Delivered: one rig, some excuses.', 'The parcel got out on the way.', 'Something fell off. It was the reason for the trip.', 'The road has the cargo now.',
  ],
  /** Won; and won with all four cogs there are. */
  tryWon: [
    'It held. Do not touch it.', 'Done, and most of it is still attached.', 'That was planned. Say it was planned.', 'The rig would like to lie down now.', 'Better than the drawing.', 'Signed off. The inspector was looking elsewhere.',
  ],
  tryFull: ['All four. There is nothing left to improve but the paint.', 'All four cogs. The drawer is full.', 'Nothing to add. That does not happen often here.', 'All four. The scrap yard is almost proud.', 'Complete. Please do not ask how it was built.'],
  /** Someone who is out has named a winner. */
  bet: ['Noted. No pressure on {a}.', '{a} it is. {a} has not been told.', 'Your faith in {a} is on file.', '{a}? Brave.', 'Done. {a} will never know.'],
} as const satisfies Record<string, readonly string[]>;

export type LineKind = keyof typeof LINES;

/** One of the lines of a kind. The same `pick` gives the same line, so everybody can read the same one. */
export function line(kind: LineKind, pick: number, words: { a?: string; b?: string; n?: number } = {}): string {
  const list: readonly string[] = LINES[kind];
  const text = list[((Math.trunc(pick) % list.length) + list.length) % list.length]!;
  return text.replace(/\{([abn])\}/g, (_, k: 'a' | 'b' | 'n') => String(words[k] ?? ''));
}

/** The first-time hints. The instruction itself is always plain. */
export const HINTS = {
  goal: { title: 'What it is all about', text: 'Break the other Cores. The last one wins.' },
  beam: { title: 'Build something', text: 'Pull a new beam out of any joint. Choose what it is made of at the side. Regret is refundable until you press Ready.' },
  triangle: { title: 'Triangles hold', text: 'Squares fold. Triangles do not. The colours show how hard each beam works: blue is calm, white is about to leave.' },
  join: { title: 'Join anywhere', text: 'A beam can also start or end in the middle of another beam. It gets a joint there, and the long one holds more.' },
  lift: { title: 'Room below', text: 'Lift hangs the rig on a crane, so that you can build under the Core. It is set down by itself before the battle.' },
  flag: { title: 'It can wait there', text: 'Tap the flag to make the rig wait there. Pull it, and the rig goes elsewhere.' },
  aim: { title: 'Aim', text: 'Tap the cannon, then pull its handle, or the cross where the shell comes down. The dots show the whole flight, wind included.' },
  go: { title: 'Send it somewhere', text: 'Move shows the ground your rig can get to. Tap a place there: it finds the way by itself. More taps, more stops.' },
  line: { title: 'Say when', text: 'The battle lasts 20 seconds, and this is all of them. Tap where the cannon should fire. The Route line shows where the rig is by then.' },
  ready: { title: 'Ready', text: 'Everyone plans in secret, then it all happens at once. Press Ready when it looks like a plan.' },
  part: { title: 'Bolt something on', text: 'Tap a part, then a joint of the rig. Or pull it there.' },
  readyLive: { title: 'Ready', text: 'Everyone builds in secret. Press Ready, and the battle begins: you drive, aim, and fire yourself.' },
} as const;
