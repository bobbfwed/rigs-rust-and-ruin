# The campaign: how it works

Sixty missions for one player, in four sections of fifteen. The fourth is about building: the rig is the puzzle, and driving it is simple. `src/sim/missions/types.ts` holds the data of a mission,
`docs/architecture.md` the rest of the game. Decisions of the owner are in `PLAN.md`.

## Rules of the campaign
- A mission is **one live battle**, tried as often as the player likes. Every try begins from exactly the same world; only the rig is
  what the player has built. After a try the build screen comes back with that rig, and everything can be changed or undone.
- Every mission has **its own money, shop, and first rig**. Nothing is carried from one to the next except what the player has learned.
  Money left over is worth nothing. A **design** can be saved and loaded in any mission whose money and shop allow it.
- **Four cogs** for each mission: one for winning, three for challenges (time, money, things to fetch, things to shoot). Challenges only count
  in a try that wins, and they add up over tries, so different rigs can earn different cogs.
- **One or two cogs of a mission are hard** (from section 2 on in every mission): they take several tries and another rig, or an idea. Winning and the other cogs are not.
- **Kinds of challenges:** time, money, `fetch`, `shoot`, `spare` (none of these lamps is broken; they are drawn as glass), and `whole` (won before the rig has lost a beam or a part).
- **A challenge that becomes harder has to be earned again** (`src/campaign/harder.ts`): `cogs` keeps what was won under the first challenges, as older versions, files, and devices send it, `cogs2` what was won since.
  Everything that counts cogs asks `cogMask`. Whoever makes a challenge harder writes its bit into `HARDER`. (A second time would need a third field.)
- **Order:** within a section the next two missions that have not been won are open, and all that have been won. Section 2 opens with 38 of the 60 cogs
  of section 1, and so on (while a section has fewer than fifteen missions: the same share of its cogs). That holds for everybody, also for who was there when less was asked for;
  what was won in a section that is closed again is kept.
- **The title is the direction.** The screen shows the title, the goal, and the three challenges as small pictures with numbers (a flag, a clock with
  0:25, a coin with 300, a cog 0/2, a lamp 0/3), and the world itself. Where that is not enough (a new kind of goal), one line of at most 60 characters says what to do, never how (`brief`). After three tries that failed
  a button offers the hint of the mission.
- The Core has to arrive in its cradle, unless a mission says otherwise. (A loose Core rolls and climbs so well that it would win for nothing.)

## In the code
| Where | What |
|---|---|
| `src/sim/missions/types.ts` | The data of a mission. |
| `src/sim/missions/s1m01.ts` ... | One mission each: `export const mission: MissionDef`. `index.ts` lists them in order: `MISSIONS`, `missionById(id)`. `addMission(def)` makes a draft known that is not in the list. |
| `src/sim/pieces.ts` | What the ground is put together from: `piece`, `slab`, `shape`, `isle`, `girder`, `boulder` ... |
| `src/sim/mission.ts` | The rules: `createMission(id): MatchState`, the things in the world, winning and losing, `missionResult(combat)`. |
| `src/sim/missionFaults.ts` | `missionFaults(def): string[]` finds the mistakes in a mission. A test runs it over all of them. |
| `src/bots/minds.ts` | How foes and friends behave. `mindFor(state, seat): LivePilot`. |
| `src/campaign/` | Progress, sections, designs, the file to keep. Pure: no DOM; storage is handed in. |
| `src/ui/campaign/` | The list of missions, the card after a try. The battle and the building are the normal game screen (`src/ui/game/`). |
| `tools/playmission.mjs` | Plays a mission without the page, with the hands of a human: for the people (and programs) who test. |

### The simulation
- `MatchState.mission?: string` makes a match a mission. Without it nothing in the simulation may behave differently: a match has to give the same hash
  as before the campaign existed.
- `createMission(id)` gives a state in the planning phase of round 1: live, seat 0 the player (team 0), then the foes in the order of the list (team 1; friends team 0).
  `MatchState.round` counts the tries. Nothing else depends on it: the seeds, the shop, the number of beams allowed (200), and the light come from the mission.
  Code of the rules and the bots that needs a round asks `roundOf(state)`, which is always 1 in a mission.
- `finishCombat` gives the same state again with `round` one higher and `last: MissionResult`. A mission is never `over`: the player leaves it.
- `startCombat` makes `Combat.mission`, the running part: which things are still there and where (`MissionRun`). It is for drawing, too.
- `startCombat` takes the player's plan only; the others stand as the mission has them, and the player's rig makes room for them.
- `applyBuild` starts from the first rig of the mission each time, so a plan holds all changes since then. What was given brings nothing when it is taken off;
  a given part then lies in stock (`inStock`), and the next one of its kind is free, also where the shop has none: only the parts beyond the number given are paid for, in whatever order they came. Beams have no stock;
  with `keep` its parts cannot be, nor the beams that alone hold them. `spent` is the money of the mission less what is left.
- The build screen passes `buildRules(state)` wherever it used to pass the bare round (`Draft`, `canBeam`, `beamLimit`), and asks `forSale(rules, id)` what
  the shop has: null, or the reason why not (`ROUND` in a match, `SHOP` in a mission). Other refusals that only missions know: `KEPT`, `SEAT`.
- Maps of missions are found by `mapById` (id `m-` and the mission's id), but they are not in `GAME_MAPS`.
- **Order within a tick:** first cogs and cans are taken and mines go off, by where everything was after the last tick; then the physics, in which shells hit lamps;
  then it is decided. What loses (the Core, a ward, the cargo) goes before what wins, and that before the clock. The battle ends 1.5 seconds later. What is picked up
  or shot in that time still counts for the challenges, but a mission that is won stays won.
- A Core that is out of its cradle cannot win `reach` or `survive` without `loose`: such a try is lost (`core`) three seconds after it came out. With all other goals it plays on.
- The goal `escort` is won by the Cores of the wards, not by the player's. `Combat.mission.inZone` counts for it as it does for `reach`, and the zone is `def.goal.zone` for both.
- Foes and friends shoot at the nearest rig of the other side. `FoeDef.aims` keeps a foe to the player or to the wards.
- A friend with the mind `traveller` drives up to a player in its way and pushes. With `keeps` it stops that far behind them instead, and goes on when they do.
- A mine does the harm of so many cannon shells, but leaves only a shallow dent in the ground, about a third as deep: a crater in the only road held rigs better than any foe.
- `Rig.ballast` (from `RigSpec.ballast`) is dead mass spread over the eight joints of the cradle. It counts in everything that asks what a rig weighs, no `BuildOp` changes it, and matches do not have it.
- `FoeDef.inView` is for the page only: the camera keeps this foe in the picture beside the player's rig while it lives and is seen (`BattleCam.guardian`). It goes no further out for that than
  a zoom of 0.6 (phone: 0.4); from further away, and once the player has set the zoom, it looks at the own rig as in any other mission. For one big guardian that is fought from afar.
- A foe's `hits` and the player's become a factor on what a Core takes in this battle, per rig, by the same curve as always.
- Events for picture and sound go through `EV` like all others: `COG`, `LAMP_HIT`, `LAMP_OUT`, `MINE`, `CAN`, `WON`, `FAILED` (in `physics.ts`).
- What flies burns fuel more than twice as fast as it comes back. A flier rests on the ground most of the time, unless its foe is `tireless`.
- A chaser notices from as far as its `range`, but with `shoots` it fires only from closer: whoever fires is seen from far off in the dark.
- The ruin of a mission stands still for `ruin.wait` seconds, if that is given, and `secs` counts from then on.
- `MissionDef.refuel` brings the player's fuel back so many times as fast, but only while the rig stands on the ground (`SeatRun.refuel`, always 1 in a match and for everybody else).

### The session
A mission is a solo match on the in-memory link, like "Play against bots": the foes are bot seats, and the host's page asks `mindFor` once per tick as it asks
the live bots of a match (`gameRules.liveBot` gives the mind of a seat by itself, and `gameRules.botPlan` an empty plan). There is no planning limit.
The session stops every battle after two minutes, so `secs` is 115 at most. The summary of the round is the card of the mission.
`rrr.solo` never holds a mission.

- `HostOptions.mission` begins a room with a mission (`HostSession.missionRoom`): no lobby, one seat for each rig, 0 for the player. `retryMission` gives up the running battle and
  `playMission` puts another mission into the same room. All three are calls of the host's own page; **there is no message for any of them**, and `acceptRoom` refuses a room
  with a mission unless the host session is on the same page (`own`).
- `MatchState.round` goes on counting when the room changes to another mission, so no two building phases of a room have the same number.
- `src/app/missionDesk.ts` writes tries down: once for every `MatchState.last`, and what `missionResult` says when one is given up after more than two seconds. A mission opened by
  the page's address (`?mission=s1m05`) that is not open yet is played on a copy of the campaign that is thrown away.

### The page
- The campaign shows its sections first, each with its cogs and how many missions are completed; one of them opens its missions (`state.section`, `openSection`).
- `AppController`: `openCampaign`, `playMission(id)`, `retryMission`, `goBack` (the Back of a phone: battle, building, list, menu), `tried` (the last try, for the card),
  `book` (the campaign as this mission counts in it). `screen` is `campaign` while the list is shown.
- The game screen asks `missionSide.ts` for everything that is different in a mission: top bar, menu, card, the first look at the whole map (`Camera.overview`: it stands still until the ground for the way to the rig is drawn, then moves). What a mission asks for as signs and numbers is
  worked out in `goals.ts`, without the page.
- The plan of a mission goes on from try to try (`PlanModel.remember`), so undo reaches back over a battle. After a reload every step that was kept can be undone by itself.
- The steps of all tries would add up until the rules take no more. `shorten` (`src/campaign/shorten.ts`) leaves out what came to nothing, when a try begins and when a plan gets long. It only
  takes a list that gives exactly the same rig for the same money, so a given beam that was taken off and bought again stays paid for.
- If a mission has changed since its build was kept, only the steps that fail are left out (`stillBuilds`), and the page says how many. The kept build stays as it was until the player changes something.
- **The battle waits for its player** (`Room.waits`, always together with `paused`): the host session stops it at tick 0 when it begins, and `AppController.firstMove()` lets it go. `Pilot` calls that before anything
  that is done by a key or a button takes effect, so the first act still counts from the start. Aiming, zooming, and the mouse do not count. The time before it is none: not for the clock, the foes, or the result.
- `brief` stands under the title while building, over the battle until the first move, and for three seconds after it; the first hints about the controls wait for it. Nothing says that time stands still: one sees it (the owner, 2027-01-01).
- **Whatever lies over the game holds it** in a mission and in a match against bots: the menu, the help, the settings, a report, the cover of an upright phone (`AppController.hold(what, on)`). It goes on by itself when the last of it is closed. A page that was
  hidden still asks for Resume. In a battle the menu button is a pause button (`canPause`).
- A try that is won is written down at once when the page is hidden or left (`MissionDesk.mayGo`); its end adds what is new and does not count it twice.
- `src/render/things.ts` draws cogs, lamps, mines, cans, and the flag, while building from the mission and in a battle from `Combat.mission`. Sides have fixed colours: the player blue, friends
  green, foes red; a ward has a shield on its sign. `light` stands in for the round in the sky, `dark` for sight.
- Two ways on from a try, in the middle of it and on its card: "Again" (R) drives the same rig from the start at once, "Rig" or "Change rig" (B) goes back to building. (So the overcharge is on C in a mission.)
  "Again" passes through the building phase within a moment (`GameScreen.againBy`), so host and rules know nothing of it. "Reset rig", beside Mirror, builds the first rig again.
- If two challenges are of the same kind (two `fetch`, or two `shoot`), the things of the second one are copper instead of brass, and of another shape: in the world, on the small map, in the
  top bar, and on the card (`src/render/metals.ts`).
- "Again" lights up once a try has no future (`stranded.ts`): the last gun is gone where something has to be destroyed (and no beam of the Core is left), or the rig lies or is held fast although
  the player drives. It never ends the try.
- Without a gun the arrow and the ring aim the Core's own beam (Overcharge) for as long as it is to be had. Where there are neither foes nor lamps the arrow only shows once Overcharge is pressed.
- A mission in which nothing is for sale has no shop panels and no money sign.
- `node tools/campaign.mjs [mouse|touch] [address] [--picture=folder]` tries all of it on the running page.

### Saved on the device
`rrr.campaign`: for each mission the cogs (all tries together), the best time, the least money, the number of tries, and the last build.
`rrr.designs`: saved designs. The file for keeping holds both. Loading a file never takes anything away: of every mission the better of both counts.
Anything read is checked field by field, because a file can come from anywhere; what is not understood is left out.
In storage it is put back as it was found: another tab may run a newer version that knows it. Of missions this version does not know a few are kept, and they never count.
`KeyStore.set` says whether a value was really stored. If not, `Campaign.unkept` says what is missing, and the list of missions tells the player to save to a file. When there is
no room, the build that has grown is left out first; all builds go only for a cog that could not be kept otherwise.
