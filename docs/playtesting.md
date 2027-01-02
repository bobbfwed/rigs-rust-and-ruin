# Playing the missions without the page

`tools/playmission.mjs` plays a mission of the campaign for you, with the hands of a person: they act a quarter of a second late, hit keys a little late,
aim a little off, and have only so many fingers. You write down what you build and what your hands do; the tool plays it and tells you, in words and
pictures, what was to be seen. Then you try again, better. Everything you need is in this file.

**If you are testing a mission, play it blind:** do not open the game's sources, the folders `tools/missions` and `.claude/playtests/_solve` (they tell of solutions), or the files
of other players. What `look` shows is what the game shows. That a mission takes you several tries is a result, not a failure.

## The commands
```
node tools/playmission.mjs look <mission>                           what you see before you build, and pictures of the world and your first rig
node tools/playmission.mjs check-build <mission> <file.mjs>         only builds: cost, does it stand, does it fly, a picture. Free, as often as you like
node tools/playmission.mjs try <mission> <file.mjs> --player=<you>  one try. Counted, and kept with your file, the story and the film
node tools/playmission.mjs try <mission> --player=<you> --again=3   shows your third try once more, exactly as it was
node tools/playmission.mjs look <mission> --hint --player=<you>     the hint, after three tries that failed
```
Look at the pictures: they say more than the story. Every try begins from exactly the same world; only your hands are never twice the same, so a plan that
works by a hair works sometimes. `--skill=casual|average|good` changes the hands (average, if you say nothing).
What they do counts as late as on the real page: 50 ms after a key or the mouse, and with `--touch`, as on a phone, 85 ms after a finger.

## The mission
The goal and the three challenges are only given as signs:

| Sign | Meaning |
|---|---|
| `rig whole` | win before your rig has lost any beam or part |
| `glass whole 2/2` | win, and none of these lamps is broken by your own shells. They look like clear glass with a heart |
| `flag` | Bring your Core into the green box and stay half a second. It has to sit in its cradle. |
| `flag with the sign of a friend` | The friend has to get there, not you. |
| `carry tank 3` | So many of these parts have to arrive with you. |
| `crosshair 2` | Destroy the Cores of so many foes. |
| `shield 0:30` | Still be there after that time. |
| `heart Name` | That one must not lose its Core. |
| `clock 0:25` | Win within that time. |
| `coin 90` | Win with a rig on which you spent no more than that. |
| `cog 0/2`, `lamp 0/1` | Touch all the cogs with your rig; shoot all the lamps. (Lamps can also be part of the goal.) |
| `brass cog 0/2`, `copper cog 0/1` | Two challenges with cogs of their own: `look` says which cog is of which colour. |

Winning earns one cog, each challenge one more. Challenges only count in a try that wins, and add up over tries: different rigs may earn different ones.
The battle clock is the time you have. If your Core is destroyed or falls out of the world, the try is lost.

## Places
World units, **x to the right, y DOWN**: a smaller y is higher up. The pictures have a grid with numbers. Angles of guns: 0 right, 90 up, 180 left.
`lean`: degrees, to the right above 0.

## Building
A rig is beams between points of a grid, around the **Core** at (0, 0). One step of the grid is 10 units; again y goes down, so (0, -4) is above the Core.
- The Core sits in a **cradle**: a square from -2 to 2 with joints at its corners and the middles of its sides: (-2,-2) (0,-2) (2,-2) (2,0) (2,2) (0,2) (-2,2)
  (-2,0). It is always there and free. New beams start from these joints or from the end of a beam that is there, never from the Core itself.
- Joints are **hinges**. A square folds, a **triangle** holds: hold every new joint by two beams from two different places.
- Parts sit on joints, one on each: also right on the cradle.
- **Wheels go at the bottom,** lower than everything else (the cradle ends at y 2), and at least two, some way apart. Without wheels a rig creeps at 36 units a second.
- Timber is cheap and light, steel holds three to four times as much. Beams longer than their full strength buckle, and cost far more.
- Weight matters on slopes and in the air. A light cart climbs much steeper than a heavy rig.
- What you take off that was given brings no money, but the next part of the same kind is free then (one for one): a given cannon can be moved for nothing. Beams are paid for. Money left over is worth nothing.

```js
export const build = (b) => {
  b.beam(2, 2, 6, 3, 'steel');           // from (2,2) to (6,3); 'timber' if you say nothing
  b.part(6, 3, 'wheel');                 // a part on a joint; guns take a direction as fourth value, if you care
  b.mirror((m) => { m.beam(2, 0, 6, 3); m.part(2, -2, 'cannon'); });   // everything in here on both sides (x and -x)
  b.cut(0, -5, 0, -2); b.unpart(0, -5);  // takes off a beam (and what hangs on it alone), a part
  b.split(2, 2, 6, 3, 4, 3);             // a joint in the middle of a beam. (Ending a new beam on another makes one by itself.)
  b.tune('engine'); b.tune('tread');     // a step better, up to three each: faster; more grip. Only where the shop has it
  b.gear('jets');                        // the device that rights the rig: 'gyro' (free), 'jets', 'legs'. Only where the shop has it
};
```
`b.money` and `b.spent` say what is left and spent. A new part does not replace an old one: take that off first. If anything is refused, nothing counts, and you are told why.

Materials: `timber steel stone cable plate reactive` (plate takes shells, stone only pressure, cable only pulling). Parts: `wheel bigwheel giantwheel track`, `thruster tank`,
guns `cannon scatter mortar drill railgun cluster howitzer emp`, and `flak` (shoots shells down) `dome` (a shield) `repair`.

## Playing
`play` is a generator: a plan that goes on in time. `yield*` stands before everything that takes time. Between two `yield*` no time passes. Keys stay down until
you release them, also when `play` has ended.
```js
export function* play(me) {
  me.hold('right');                                  // press; me.release('right') lets go, me.release() lets go of all
  yield* me.until((v) => v.me.x > 900, 8);           // goes on when that is SEEN, or after 8 seconds. Gives true or false
  yield* me.wait(0.5);
}
```
**Which is which?** What takes time needs `yield*`, or it does nothing (the story then says so): `wait until tap together hop driveTo flyTo hover land aimAt shootAt`.
Everything else happens at once, without it: `hold release aim`, the buttons, `note see arrow dots`.

**A loop without a `yield*` in it never ends.** There are no imports. `me.note('text')` writes into the story, and so does `console.log`.

### Your hands
- Keys: `left right` drive, `up` hops or burns the thrusters, `leanl leanr` lean the rig, `brace` digs the feet in (less recoil and push), `fire` fires all guns.
- **No more than two of them at once** (`fire` does not count), and about 6 presses and releases a second in all. More than that is dropped or comes late, and the story says so.
- What you see is 0.25 seconds old. At full speed that is 35 units on wheels, and up to 90 in the air: let go early.
- `me.aim(angle, power)`: the arrow swings there in up to 0.4 seconds, and is then off by some 2.5 degrees and 4 of power, less after a small correction.
  Say it again and the hand corrects what it sees. `me.arrow()` is where it stands: `{ angle, power, steady }`. `me.dots()` are the first 0.6 seconds of the flight. The game shows no more.
- Buttons: `me.auto(false)` switches off that the rig balances itself, `me.level()` pushes it up if it has push-off legs (otherwise it does nothing), `me.guard(true)` flak and dome on, `me.guard(false)` off: they last only some seconds in all (`v.me.guardLeft`), so switch them on when shells come, `me.gun(2)` only the second
  gun (0: all), `me.overcharge()` once, costs a part of the Core, `me.eject()` throws the Core out (a loose Core rolls with
  left and right and jumps with up, held: at every landing; it passes through other rigs, but wins no `flag`), `me.giveUp()`.

### What you see: `const v = me.see()`
Places are rounded to about 10 units, as by eye.

| | |
|---|---|
| `v.t`, `v.left`, `v.wind` | seconds since the start, seconds left, wind (above 0 to the right; it moves shells, not rigs) |
| `v.me` | `x y vx vy lean onGround lying stuck core` (percent), `left right top bottom` (how far the rig reaches), `fuel fuelMost guns ready` (1: a chosen gun is loaded) `lostBeams lostParts parts loose` |
| ... of a rig that flies | `flies airSeconds` (how long the fuel lasts) `dry falling landing` (where it comes down if you let go now) |
| ... while you charge a hop | `hop: { power, x, y }`: where the dots of the hop end. Otherwise null |
| `v.rigs`, `v.rig('Name')` | the others: `name friend x y vx vy lean hurt` ("whole", "scratched", "hurt", "nearly gone") `parts loose` |
| `v.things`, `v.thing('cog1')` | what is still there: `name t x y vx vy`; `t` is `cog lamp mine can`; `colour`, if there are cogs of two |
| `v.gone('lamp1')`, `v.hurt('Name')` | it was taken, shot, or destroyed (also for rigs); in a word: "whole" ... "nearly gone", "destroyed", "not to be seen" |
| `v.shells`, `v.shots` | shells in the air: `x y vx vy mine`; where yours came down: `n x y hit t path` |
| `v.zone`, `v.edge` | the green box: `x y w h`; the storm or the water: `kind left right floor` |
| `v.ground(x)` | height of the ground at x, below your own height; `v.ground(x, y)`: below y; null: none |
| `v.clear(x0, y0, x1, y1)` | true if no ground lies on the straight line between two places, as it is now: whether something still stands or hangs there |

### What your hands have learned
These do what somebody does after a little practice, with the same two hands and the same errors. All with `yield*`. A place can be written `x, y` or `{ x, y }`:
- `me.driveTo(x, { secs, near, hops })`: drives there and stops. Gives false if it does not get there. Hops if it is stuck (not with `hops: false`).
- `me.hop(power)`: charges and lets go; 45 at a touch, 100 after 0.9 seconds. It goes where `left` or `right` is held, else straight up. `me.tap(key, secs)`: presses for a moment.
- `me.flyTo(x, y, { secs, near, through })`: flies in a straight line to a place in the air and stops there (`through`: passes it, not too fast to turn there). From the ground it lifts off first, and with an empty tank it rests there until there is enough for the way. It does not see what is in the way:
  fly around things in several steps. `me.hover(secs)` stays about where it is, `me.land({ x })` comes down (at x). When `flyTo` or `hover` ends, arrived or not, your hand lets go of
  `up`: say at once what comes next, or you fall.
- `me.aimAt(target, { lob, angle })`: aims at `'Name'`, `'lamp1'`, or a place `{ x, y }`, guessing the distance; every shot that was seen to miss makes the next guess better.
  By itself it takes a middling bow, and shoots flat at a place in plain view. `lob`: high, over what is between. `angle`: your own choice, in degrees above the ground, to either side.
- `me.shootAt(target, { shots, secs, lob, angle })`: aims, waits until loaded, fires, watches, corrects. What moves and is out of reach for a moment, it waits for. True once the target is gone
  (a place never is). If the angle does not carry that far, it takes the nearest one that does, and the story says so.
- `me.together(a, b)`: both at once with the same hands: `yield* me.together(me.driveTo(900), me.shootAt('Name', { shots: 3 }))`.

## An example
A made-up mission: a step up of rock at x 900, and behind it a lamp at (1600, 520). The first rig is a cart with one gun.
```js
export const build = (b) => {
  b.beam(-2, -2, -4, -4); b.beam(-2, 0, -4, -4);     // a second gun, held by a triangle
  b.part(-4, -4, 'cannon');
};
export function* play(me) {
  yield* me.driveTo(800);                            // up to the step, with room for a hop
  me.hold('right');
  yield* me.hop();                                   // onto it: up, and to the side that is held
  yield* me.until((v) => v.me.onGround && v.me.x > 950, 4);
  me.release();
  if (me.see().me.x < 950) me.note('I did not get up');
  if (me.see().me.lying) { me.level(); yield* me.wait(2); }
  if (!(yield* me.shootAt('lamp1', { shots: 6, secs: 30 }))) me.note('the lamp still burns');
}
```

## What one learns within the first minutes
- **Driving:** `look` says how fast wheels are. A rig rolls on a little after you let go. Falling breaks nothing, unless there is no ground.
- **Hopping:** the longer you charge, the further; a mere tap is hardly a hop. On the move a hop carries much further than from standing, and charging takes nearly a second of road, so
  begin early: `v.me.hop` shows meanwhile where it would end. It uses fuel, which comes back once you have not used any for a moment. A tank holds more. How far your rig gets, you have to try.
- **Flying:** `check-build` says whether a rig flies, and for how many seconds. Thrusters belong in the middle, or the same on both sides.
  Hold `up` to rise, let go to fall; in short presses you hover. Lean, and you go that way, the faster the longer. Come to a stop above a place, then go down. Resting on the ground is what
  brings the fuel back.
- **Shooting:** a shell flies in a bow; 45 degrees carry furthest, for a cannon at full power about 2000 units over level ground. Twice as far needs about 1.4 times the power. Flat is
  quick, steep goes over things and takes long. A scattergun is for near. All guns fire at once: more guns, more hits. Shells dig holes in the ground, some kinds of it sooner than others.
- **Being shot at:** whoever stands still is hit. Plate in front helps, and so does a hill. First hits hurt a Core most.
- **Stuck or fallen over?** The rig balances itself and gets up most of the time. Drive back and take a run-up, hop, or build lighter or with bigger wheels.
- When a try fails, change one thing: the film shows when it began to go wrong.

## For authors: solutions
A solution is the same kind of file, in `tools/missions/<mission>/<name>.mjs`; the first line, a comment, says what the idea is. Write them for clumsy hands: wait for what is
seen, not for seconds.
```
node tools/playmission.mjs solve <mission> [--n=20] [--skill=casual] [--only=name] [--list]     node tools/playmission.mjs table
```
`solve` plays every solution many times with different hands, and also what needs no thinking: nothing at all, right, left, both with hops, and a Core that is thrown out and
rolls, each with the first rig and nothing spent. It ends with an error unless there are two solutions, one wins 60%, every challenge is earned 20% of the time by one of them, and
nothing wins without thinking. Where that is meant to be, a file `rules.json` beside the solutions says so: `{ "trivial-ok": true }`, or a list of names such as `["right"]`.
The same file can give a mission a range of its own for its best solution instead of the 60%: `{ "wins": [0.4, 0.6] }`. (Which missions have it, and why, stands in `PLAN.md`:
players read this file.) With 20 tries the number is off by up to 20 points; before saying that such a mission is right, take `--n=200`.
`skill <mission or s1>` plays every solution with casual, average, and good hands and says how skilled the hands have to be once one knows how.
`table` shows all missions with their last `solve`, and how many tries the players needed. `hands` measures whether the hands keep to their limits. What players did
is in `.claude/playtests/<mission>/`: a line for each try in `<player>.jsonl`, and their files and films. What `solve` found is in `.claude/playtests/_solve/`: it names the solutions, so blind players
stay out of there. `solve`, `skill`, and `hands` use half of the processor cores, or `--jobs=N`.

`node tools/playpage.mjs <mission|s1|all> [mouse|touch] [address] [--pages=3]` plays the most reliable solution on the running page, with real keys, mouse, or fingers, and checks what the page shows; with `--cogs` it goes for all three challenges of each mission. The first lines of the file say more.
