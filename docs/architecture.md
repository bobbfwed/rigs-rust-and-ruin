# Architecture: the contract between the parts

`src/sim/types.ts` holds the data; this file says who does what with it. Change both together.

```
 ui / app ──plan──► session (client) ──net──► session (host) ──all plans──► every browser
    ▲                                                                          │
    └────────────── render ◄──────────── sim: the same battle everywhere ◄─────┘
```

## The simulation's public face (`src/sim/index.ts`)

| Function | What it does |
|---|---|
| `createMatch(setup): MatchState` | A new match, in the planning phase of round 1. |
| `applyBuild(state, seat, ops): Result<Rig>` | The rig after these changes, paid for. Refuses the first illegal one. The state is not changed. |
| `checkPlan(state, seat, plan): Result<Plan>` | The host's check of a plan from outside. Rebuilds it from known fields, so junk never gets in. |
| `startCombat(state, plans): Combat` | `plans[seat]` or null (a rig that only stands there). The state is not changed. |
| `stepCombat(combat): void` | One tick. Leaves what happened in `combat.world.events` for drawing and sound (`EV` in `physics.ts` lists the kinds). |
| `combatDone(combat): boolean` | |
| `combatTicks(state): number` | How long the battle of a round lasts: 20 s planned, 40 s live. |
| `createMission(id): MatchState`, `missionResult(combat)`, `MISSIONS`, `missionOf(state)`, `missionFaults(def)` | The campaign: [campaign.md](campaign.md). A state with `mission` goes through the same functions as a match; `Combat.mission` is its running part. |
| `buildRules(state)`, `forSale(rules, id)` | What may be built in this state: by the round of a match, or by the shop of a mission. `Draft`, `canBeam`, and `beamLimit` take these rules or the bare round of a match. |
| `giveLive(combat, input)` | A live act (see below). Counts from the start of its tick, or of the next one if that has passed. |
| `readLive(raw): LiveAct \| null` | A live act from outside, rebuilt from known fields. |
| `coreState(combat, seat)`, `jumpReady`, `loaded`, `guardLeft`, `levelReady`, `levelling`, `autoOn`, `flies` | For the buttons of a running battle: is the Core in its cradle, what is ready, whether the rig is being set level right now, whether auto-upright is switched on, and whether its thrusters lift it (then they burn instead of a hop). |
| `allied(state, a, b)`, `teamOf(state, seat)`, `wonBy(state, seat)` | Teams. Use these instead of comparing seats. |
| `finishCombat(combat): MatchState` | Clean-up, money, shrinking, winner; the planning phase of the next round. |
| `hashState(state): string` | For comparing browsers. |
| `canBeam`, `mendOps`, `coreMendCost`, `rigWorth` | For the build screen: may this beam be built and what does it cost, mending. `Draft` makes many changes one by one without starting over each time. |
| `splitPoints(a, b, line)`, `splitOps(rig, at)`, `liesOn(beam, at)` | Joints in the middle of beams: the grid points at which a beam can get one (measured against the beam it once was, `Beam.line`), and the `split` steps that a joint at a grid point takes (one for each beam that passes there). |
| `standing(state, rig)` | Where a rig that looks like this will stand when the battle starts: it may have to be lifted or shifted. |
| `rehearse(state, seat, plan)` | The battle with this rig alone: where its Core and its guns are, and how it lies (`tilt`), at every tick. `startRehearsal` gives the same as a `Combat` to step and draw. |
| `aimPath(state, seat, plan, aim, rehearsal)` | The path of a shot fired at a moment of the plan, exactly as it will fly, and the `pose` of the rig then. Keep the rehearsal while only the aim changes. |
| `standUp(state, seat, plan, at)` | The `tilt` order that puts a rig lying on its side at that moment back on its wheels, with the right length; or null. |
| `gearOf(rig)`, `tuned(rig, what)`, `tuneCost(rig, what)` | The device that sets a rig level, the steps of engine and tread, and what the next one costs. |
| `fuelTank(rig)`, `fuelCost(order)`, `fuelNow(combat, seat)`, `fuelMost(combat, seat)` | Jump fuel: what a rig as built can hold, what a hop costs, and in a running battle what is there and what there is room for. |
| `flightOf(rig, pull = 1)` | For the building screen: mass, what the thrusters lift (as a mass), whether it flies, and for how many seconds it can hover on a full tank, against that share of the normal gravity. |
| `incomeForecast(state, seat)` | What comes in after the round if the rigs stay as they are. What came is in `Rig.earned`. |
| `roundPay(state)` | What everybody gets after the round: the base of all other pay. Multiplied by `state.payout` (one of `PAYOUTS`; missing: 1). |
| `pullOf(state, round?)`, `gravityOf(state, round?)` | The gravity of a round, as a share of the normal one and as an acceleration. It follows from `state.gravity` (a row of `GRAVITIES`; missing: normal), the seed, and the round, like the wind, and does not change during a battle. A battle has it in `World.gravity`: whatever predicts a fall or a flight takes it from there, never from `GRAVITY`. |
| `seesNow(state or combat, viewer, seat)` | Whether a seat sees a rig at this moment. Viewer -1 (no rig) sees all. |
| `whereabouts(state, viewer)` | While planning: every other rig the seat knows of, where it is or where it was last seen. |
| `safeArea(map, round)` | Where the ruin will stand in any round. |

`checkPlan` also returns `notes`: what it left out or changed, in words for the player. It keeps only the
fields it knows; whatever else travels with a plan (a bet, say) is the session's business. A player who is
out may hand in the empty plan.

`Combat` is not JSON: it has the physics in typed arrays. It is never sent. A player who joins in the
middle of a battle gets the state before it and all plans, and steps through quickly to catch up.

### Sight
Everybody sees the ground. A rig sees another within `SIGHT` of its Core, further the higher its top stands;
ground does not block sight. Whoever fires, hops, or is hit is seen from `GLOW_SIGHT` times as far for `GLOW_TICKS`.
From beyond that a player only learns the side and roughly how far: `state.heard[viewer]`, a list without seats, for
the last battle only (`noise` and `heardAfter` in `sight.ts`). After a battle
`state.known[viewer][seat]` holds the place and the round of the last sighting, or null. Players who are out
see everybody (in a team only when all of it is out), and from round `SEE_ALL_ROUND` on everybody does. This is for the picture and for fair bots, not a secret:
every browser holds the whole state. `state.crates` lie on the ground for whoever's Core comes near first
(`EV.CRATE`). Pictures of a planning phase show only rigs for which `seesNow` holds, and a marker for the rest
of `whereabouts`. In a running battle `combat.heard[viewer][seat]` has the seat too: never show whose noise it was.

Who begins in a poor place gets extra money (`MapDef.extra`, `Rig.extra`); the interface tells everybody.
In a match of teams `MapDef.teams` takes its place: one sum for every player of the western team and one for the
eastern, others for live rounds, and other starts where a half is too far from where the last rounds are fought.
Where the last ground is not halfway between the borders, `MapDef.middle` says where it is: bots that know of nobody, the overview, and new guns take that as the middle (`middleX`).

### Live acts
Plans are not all that travels: `LiveAct` is what a player does while the battle runs. The host gives each a tick, and
every browser hands it to `giveLive`; the order of arrival does not matter as long as each is there before its tick, and
acts of one tick count in the order given. `eject`, `steer`, and `jump` (the Core) work in every match; the others only in a
live one (`MatchState.live`), by the same rules as the orders of the same kind. An act that the rules do not allow at that
moment does nothing: it is never queued.
- A Core that is out of its cradle meets no rig and no wreckage: `bodyPass` never makes it "hot", so it is in no pair of `pairPass` and wakes nobody.
  It jumps whenever it has something to push off from: `grounded` asks `rigFoot` for that (ground under it, on both sides of it, or whatever it has come to rest on, but not a
  wall beside it). A jump and Eject set its speed instead of adding to it (`throwCore`), so many jumps in a row do not make it faster and faster. In the air `steer` only corrects
  its flight. Being fast, it has a probe of its own against thin ground (`probeCore`): its middle never gets into the ground from outside.
  Whoever holds the button sends `jump` again and again; one that comes too early is kept for `CORE_JUMP_WAIT` ticks.
- A Core that is out of its cradle looks after itself (`autopilot` in `live.ts`): into the coming safe area, up from the
  water, not over a cliff. The first act of its player ends that for the battle. So nobody has to send anything for bots
  or for players who are away.
- In a live match `checkPlan` leaves all orders out (`Plan.auto` stays), and damage is `LIVE_HARM` of the usual. The battle
  ends early only when one side is left. Bots fight through `LiveBot` (`src/bots/live.ts`): the host calls `think` once per
  tick of its own battle and sends what comes back like any other act. A bot asks from which places it could hit somebody before it chooses one, goes round
  places where it does not fit or was held before, comes free with a hop, its device, or by backing off, and takes cover once its Core is badly hurt.
  In live rounds one bot seat in five is a flier (`isFlier`, `drawnFor` in `src/bots/drawings.ts`); it flies by `src/bots/flight.ts`, with the hands of
  `src/route/autopilot.ts`. No other bot builds thrusters or tanks, and in planned rounds none does.

- In a live match a gun swings over to the side that is aimed at: the middle of its arc is then the mirror image of its facing on the
  rig (`swungOver` in `plan.ts`, used by the battle, the live bots, and the interface). In a planned battle it keeps its facing.

### Teams
`MatchState.teams` gives each seat its team, 0 or 1; without it everybody is a side of their own. Teams start on
opposite sides of the map. They share their eyes: `seesNow`, `known`, and `whereabouts` hold for the whole team, also
for members who are out, until the whole team is. Shots hurt team-mates but earn nothing. `winnerTeam` has won;
`winner` is then the best placed of them.

### Moving
- **Jump fuel**: `FUEL_TANK`, and `FUEL_PER_TANK` for every fuel tank. Every battle starts full. It comes back at `FUEL_REGEN` a second once neither
  hop nor thruster has used any for `FUEL_REST` ticks; while side jets push, nothing comes back. A lost tank takes its room and its share. Whoever has run dry needs
  `FUEL_RELIGHT` before thrusters and jets light again. `SeatRun.fuel` counts in sixtieths of a unit: ask `fuelNow`. A plan is never refused for want of fuel: what
  cannot be done at its moment does not happen, and whoever works out orders sees that in a rehearsal.
- **A hop** costs its power (20 at least) and needs ground under the rig (now or within the last ten ticks). Otherwise nothing happens and nothing is spent.
- **Flying:** a rig whose working thrusters lift `FLY_LEAST` times its mass (`THRUST_MASS` each) does not hop. The order and the act `burn` fire the thrusters, each
  `THRUST_FUEL` a second. They push at their own joints toward the top of the rig, whatever `Part.facing` says; so a rig that leans flies to that side, and a lopsided pair
  turns it. It is seen from afar while it burns. In the air it comes upright by itself when no angle is asked for, and so does whoever
  touches down at no more than `LANDING_LEAN` degrees with thrusters that burn or did within `LANDING_TICKS`. Thrust fades toward the top of the map and at great speed, the sides
  hold it back, and a rig with thrusters slips off another rig that it has hung on for a second and a half. When the time is up the crew sets down
  whoever still flies, without fuel (`setDown`): fast from high up, softly at the end, on a free and level place nearby (`landingPlace`), and the battle does not end before they are down
  (at most `CALM_TICKS`). Only who hangs in a chasm with rock all round stays up there and is placed by the clean-up.
  Every rig on the ground keeps its brakes on from then until all is at rest, and gyro or jets go on holding it (`settle` in `combat.ts`). For drawing: `rigBurn`, `jThrust` (each flame, 0 to 1), `rigFull` (glass on the tanks, 0 to 1), `rigDry` (cough), `rigWork` with `rigLevelDir` (side jets).
- **Turning in the air** (`tilt`, `lean`) works for every rig: by side jets, else by the gyro of the cradle, which always pushes with the same force
  (`GYRO_AIR`): quick for small rigs, slow for large ones. A turn that it has given the rig itself (`rigSpun`) it stops `GYRO_BRAKE` times as hard, so whoever lets go does not
  swing on; a turn from elsewhere, like lopsided thrust, it only has its plain force against. On the ground only gyro and jets lean.
- **A fuel tank that is destroyed goes up** (`TANK_BLAST`, `tankPass` in `physics.ts`, `EV.TANK`) through the code of the shells' blasts, the harder the fuller. The harm counts for
  whoever destroyed it. It can set off others, `TANKS_PER_TICK` in a tick; all together never take more of a Core in one battle than `TANK_CORE_MOST`. Tanks torn off do not go up.
- **`Plan.stops`** are the places that the player of a planned round clicked. `checkPlan` keeps them (at most `STOPS_MAX`); the battle knows only the orders.
- By hand (live acts) a hop or a Core's jump that cannot start yet, in the air or too soon after the last, is kept
  for `LEAP_WAIT` ticks (a jump for `CORE_JUMP_WAIT`) and starts at the first touch of the ground.
- `hop` takes a `spin` (-100 to 100, clockwise above 0). The order `tilt` leans the rig, also while it drives or
  flies. In `physics.ts` these are `hop(world, rig, angle, power, spin)` and `tilt(world, rig, dir)`; `tilt` is a
  control like `setControls` and holds until it is set to 0.
- **Lifting the rig** in the build screen (`BuildView.hoist`, in units) is only a view: nothing of it is in the plan, the state, or the battle.
- **What rolls** has `rolls` in its row of `PARTS` (`isWheel`): wheel, big wheel, giant wheel, track. The physics keeps speed, pull, and
  grip per joint (`jSpeed`, `jPull`, `jGrip`), with `Rig.engine` and `Rig.tread` worked in. Two tracks whose joints share a beam are one belt:
  the points along that beam are as thick as the track and driven too. A tyre is a spring with a damper, the struts that carry a wheel are
  dampers, and the cradle takes up half of the engine's kick. Without these three a rig bounces out of every small hole and falls over.
  A wheel feels the ground at eight points of its rim. Pressed in deeper than its tyre gives, or onto something thin like the plate of a bridge, it looks for the nearest ground
  instead (`nearest` in `physics.ts`): away from that is out. There it pulls only where that does not lead down, so that a rig is not pressed into a gap. With the throttle on and the brakes
  off, a wheel's pull works along the struts that carry it as well, and the weak drive of the cradle along its underside: so neither stays lying on a rim. (That also gets big wheels
  and tracks up a wall about as high as the rig is long.)
- **Level with the ground** (the order and the act `level`) is done by `Rig.gear` (row of `GEARS`; missing: the gyro). The gyro holds it
  (`holdLevel`) for nothing, the side jets the same way but faster, for a little fuel while they really push; in a plan for `GYRO_TICKS`. The legs have one go at a time (`levelOnce`), and by hand
  or by plan one that cannot start yet is kept for `LEAP_WAIT`. Level is the angle at which both feet of the rig stand on the ground, at most 45 degrees; in the
  air see "Balancing". In a live battle only the legs have a button for it. For drawing: `rigGear`, `rigLevelT` (0 at rest, else how far a go of the legs has got, 1 for gyro and
  jets, also while they turn the rig in the air), `rigLevelDir`. Leaning goes before level.
  The legs, which let go afterwards, set a rig no steeper than it could stand by itself. They work only while there is ground within their reach below
  the rig.
- **Balancing** (`autoBalance` in `physics.ts`, asked by `balance` in `combat.ts`; the button "Auto") is on for everybody, in planned and live rounds, and works all the time. `Plan.auto: false` begins a battle
  without it, and the act `auto` switches it in a live one. The angle it holds (`balancedAt`) is that of the ground for a rig that stands or touches down within `DOWN_SOON` seconds, upright for one that has longer than
  `DOWN_LATE` to fall, and in between a bit of both. The ground's angle is that at which both feet stand: `findFeet` takes the two lowest points left and right of the centre of mass, `restAt` finds where a wheel comes to rest.
  - On the ground (`steady`) a rig that drives is free near its angle, and a turn toward it is never braked: that would hold up the wheel that hangs. A parked one is held firmly, a little up the hill, or it would creep down.
  - In the air it has `AUTO_AIR` times the force of the cradle's gyro; what flies by its thrusters has the plain force only, so thrusters on one side still tip a rig over.
  - Whoever drives and gets nowhere is let go for a moment (`HELD_TICKS`), because a rig comes off an edge by tipping a little. After four seconds in vain it rests for two.
  - It uses the side jets while the rig is far off and there is fuel for a full hop besides, the legs when they are loaded and the rig leans; otherwise the gyro of the cradle, with every device. By hand goes first: `lean`, the
    orders `tilt` and `level`, and a hop with spin until it has landed. `rigAuto` 2 (more than `AUTO_LEAN` degrees off) is only for the sign on the button. After the bell nobody who lies there is lifted up any more.
  How a rig with a broken cradle lies is read from all its joints (`liesAt`).
- **A rehearsal holds one rig alone, so nothing in the physics may depend on a rig's index or on how many there are:** rigs that take turns do so by seat (`slopeDue`). `rehearsal.test.ts`
  compares it with the battle of all rigs, tick by tick, and so does `tools/routes.mjs`.
- **Craters in dirt have sloping sides** that follow the hillside, 24 degrees for small holes and 32 for big ones, and a mortar scoop lies along the hill.
  The thin roof over a flat railgun slot sinks in, so no tunnel mouth is left for a wheel to wedge in.
- **Nobody is stuck for good.** A rig that drove for two seconds and got nowhere is winched a little way on
  between the rounds; whoever falls off the map in the first two rounds is hauled back up and loses a quarter
  of the Core. Both set `Rig.winched` for the next round.

### Ground
The ground of a state is the map, the seed, and `carves`. `groundOf(state)` builds it once and keeps it: read only.
What a hole cuts loose falls, unless there is ground close below much of it (the roof of a tunnel); a crumb of fewer than 400 cells (`CRUMB_CELLS`, 40 x 40 units) always falls.
The carve shape `fall` is a whole side that has broken off (`x` to `x2`, all heights).

**What a Core takes** (`damageCore` in `physics.ts`, numbers in `constants.ts`): shells and their blasts do `CORE_SHELLS` of their points to a Core (`CORE_SHELLS_LIVE` in a live battle, which is longer and hits far more often; a pellet half of that, `ShellRow.core`), knocks `CORE_KNOCKS`, no single hit takes more than `CORE_HIT_MOST`, and the more the Core has
lost in this battle (`rigFrom` less `rigHp`), the less the next hit takes: `CORE_HARDENS` / (`CORE_HARDENS` + what is lost) of what it took at first. So the first hits hurt, with a quarter lost they do about a third, and never nothing. The curve is the same in live and planned battles, and nothing of this depends on the round or on the number of players. The ruin, the water, and falls
are no shells and take what they take; tanks have their own limit (`TANK_CORE_MOST`). `node tools/sim-core.mjs` prints what a hit takes and how long a bare Core lasts.

## Routes: "go there" (`src/route/`)
In a planned round the player clicks places; the game works out the orders that bring the rig to them. Pure like `sim`, and in steps of a
few milliseconds: call `next` until it is done.

| Function (`src/route/index.ts`) | What it does |
|---|---|
| `routeSteps(state, seat, { build, orders, auto }, stops)` | The orders for moving (`drive`, `hop`, `burn`, `tilt`, `level`), the way as rehearsed, when it is at each stop, and why the first stop that is missed is missed. `orders` are the player's own (shots, braces, guards), which are rehearsed along. The same input gives the same route. |
| `reachSteps(state, seat, build)` | Quick and rough: the places on the ground that the rig can probably get to in this battle. |
| `meansAir(ground, shape, x, y)` | For a rig that flies: whether a stop there means to hang in the air, or to land on the floor below (up to 120 above one on which it can stand). The page asks this, too. |

- **The rehearsal has the last word.** `Trial` (`trial.ts`) is a rehearsal that can be taken back: the autopilots set a mark, try something, look at what came of it, and go
  back if it was no good. What they did is the route, and the battle repeats it exactly as long as nobody interferes. At the end the orders go through `checkPlan` and are run
  once more by themselves; orders that are refused are never handed out as a route.
- **On wheels** (`drive.ts`): `ways.ts` finds the cheapest way over the floors of the map; leaps, drops, and bumps are tried in several manners. How steep a rig climbs is tried out once on a
  slope (`legs.ts`), wear included. **Through the air** (`fly.ts`): `air.ts` knows how far every place is from the ground and finds the way, `autopilot.ts` is the hands (thrusters on
  or off, how far to lean). The bots that fly live use the same hands. `trip.ts` chooses between the two and decides where to end when a stop is missed: if only the time is too short, as far on
  as it gets, standing, not in the coming ruin; for any other reason it stays where it was, unless it gets close to the flag (`NEARLY`). `Route.nearer` says which, and so does the page (`whyText`). After a last stop in the air it lands; if there is no good place, it stays up there until the crew sets it down.
- **Every loop that steps a trial has to end when the battle is over or the rig is lost.** Under them lies a net: `Trial.step` then asks for a pause and counts it as work, and
  beyond `HARD` work `routeSteps` hands out what it has got to so far.
- `Plan.stops` are the player's flags. The page works out the moving orders from them (`src/ui/game/way.ts` over `src/route/`), hands them in with `PlanModel.takeRoute`, and
  they count only for the rig they were made for.

## Rules between the parts
- `sim` imports nothing from outside `src/sim`. `route` imports only `sim`, `bots` import only `sim` and `route`. `render` reads a `Combat`
  or a `MatchState` and changes neither.
- `net` moves messages and knows nothing of the game. `session` knows rooms, seats, chat, plans, and
  time limits, and reaches the rules only through the functions above.
- `ui` never decides what is allowed; it asks `applyBuild` and `checkPlan`.
- The room (one JSON object) is broadcast to everyone, so it never contains a plan before all plans
  are in. It shows only who is ready.
- The host decides everything, but a guest does not wait to see their own doing: `client.shownRoom` (`src/session/shownRoom.ts`)
  is the host's room with this player's unanswered commands applied (Ready, colour, name, team, seat back from the bot, chat).
  A refusal drops the command, and what it showed is gone. Screens draw `shownRoom`; whatever decides or sends goes by `client.room`.
  The phase, kicks, and starts are never shown early. Bets are not in the room; `AppController.bet` shows them early itself.
- A public room (`Room.public`) goes over one relay only and has no typed chat: [public-rooms.md](public-rooms.md). `src/app/publicList.ts` keeps it in the list.

The session gets these functions as one object, `GameRules` (`src/session/rules.ts`), together with
`botPlan(state, seat, level): Plan`. The page uses
`src/session/gameRules.ts` (the simulation and the bots); `src/session/fakeRules.ts` stands in for tests. Solo
play is the same host session on an in-memory link.

## Settings and controls
- `src/settings/actions.ts` is the table of everything that can be set; `SettingsBook` (`ctrl.settings`) holds what the player has changed, and only that, under `rrr.settings`. Its four parts go to the account
  one by one ([accounts.md](accounts.md)). Whoever needs a setting reads `settings.now`; nobody keeps a copy.
- Keys, mouse, fingers, and controllers all end as the same wishes of `Pilot` (`hold`, `press`, `twice`, `aim`), each under a name of its own, so two of them never let go of what the other holds.
- **Buttons on the glass** are laid out by the page as they were made; `touchPlaces.ts` then shifts those the player has moved (`transform`), so the others never move. A place is kept in pixels from the nearest edges. The stick and
  the ring count a thumb in their own pixels, whatever their size. The screen for arranging draws the real `PilotPanel` over a battle that stands still.
- **Controllers** (`src/ui/pad/`): `reader.ts` asks the browser once a frame while there is one. In a battle `PadHands` has it. Everywhere else `PadPointer` makes the events of a mouse, so no screen has to know
  of it; they are not trusted events, so the browser does by itself neither sliders nor full screen nor the first sound. `padUse.on` says what the player uses right now: a move of the real mouse, a touch, or a key ends it.

## The pictures behind the start menu
`src/ui/backdrop.ts` shows them in the panels of `panels.ts`, while the screen is the menu or, on a large screen, the public rooms. They are fetched one by one after the menu stands there, and are not in the list for offline play: the service worker
keeps what has been seen, and without any there is the sky. Only `transform` and `opacity` move. The pictures come from `tools/menuart.mjs`: `hunt.ts` finds hard hits in matches of bots (a battle is the same every time, so a
moment is the state before it, the acts, and a tick), `shoot.ts` renders it without effects, twice as fine as needed, and `art.ts` lays drawn things over it: smoke and fire between the place and the rigs, the flash and the streaks over both. The game's picture itself is not changed.
A picture that moves slowly is always turned a little (`moves` in `panels.ts`): a quite straight one is put onto whole pixels by Firefox, and jitters.

## One round over the network
1. The host broadcasts the room: planning, deadline, `MatchState`.
2. Each client sends its plan whenever it changes (at most once a second) and "ready". The host
   checks it, keeps it to itself, and gives it back only to the device that wrote it.
3. All ready, or time is up: the host broadcasts the room with all plans in it. For a player who was
   not ready it takes the last plan they sent, also if they are away. Only when there is none does a
   bot plan the round (away players), or the rig stands there (players who are present). A bot seat
   always plays the bot plan. The host makes the bots' plans in the background while people plan
   (`src/session/botPlanner.ts`, in the short steps of `planSteps`); a reveal that comes sooner waits for the
   rest. Like every other plan they stay out of the room until then.
4. Everyone, the host included, checks the plans again, runs the battle by the host clock, and shows it.
   Someone who joins late or whose page slept steps through quickly to catch up. What players do by hand
   meanwhile is described under "Live acts".
5. Each client reports the hash of its result. The first report starts the limit for the others: the full length of
   the battle (`combatTicks`) and ten seconds, or exactly the host's own length once that is known. A page that could not
   run the battle takes the host's result and says nothing about the length. If it differs from the host page, the host sends its
   state to that client alone, which takes it over; the host keeps a record (state before, plans, both
   hashes) that can be saved as a file.
6. The next planning phase starts when everyone connected has reported or skipped, or after a limit,
   so one slow browser cannot hold up the room.
7. If the host disappears, the connected player in the lowest seat takes over the same room code from
   its copy of the room. While planning, every client sends its own plan again, and at least 30 seconds
   remain. In a battle everyone already has all plans, and the results are reported to the new host.
   A host whose page was hidden (a locked phone, another app in front) is waited for 60 seconds first.
   A page that says goodbye (`pagehide`: it is closing, or a phone puts it to sleep) is probably gone: the
   others wait 8 seconds. In a battle the clock goes on, and so does the list of live acts. A host that is back within that time carries on; one that is back later joins
   as a player.
8. After the last round the host can press Play again: everyone still there goes back to the lobby of the
   same room, with seats, colours, settings, bots, and chat kept and nobody ready.
9. A solo match pauses when its page is hidden while planning against a limit, or in a battle. Resume starts
   the planning time again in full; a battle goes on from the same tick (the host moves `BattleInfo.at` by the
   length of the pause, and lets go of what the player held). Matches with other people never pause.
   A mission of the campaign is such a solo match without a lobby: [campaign.md](campaign.md), "The session".
10. A solo match is kept on the device (`src/app/soloSave.ts`, key `rrr.solo`) at the start of every planning
   phase, with the player's plan, so that a page the phone has thrown away can go on with it from the menu. Only
   the same build does; the slot is emptied when the match is over or left on purpose.

## Live acts
Ejecting and steering the Core, and in live rounds everything, is done by hand (`LiveAct`, `ctrl.live(act)`).
There is one way for all of it (`src/session/liveHost.ts` on the host's page, `battleRun.ts` on every page).

1. A page sends `{ t: 'live', battle, acts }`, at most every 80 ms (40 ms in live rounds), several acts together.
   Of what is held (steer, drive, brace, level, auto, lean, burn, guard) only the newest waits; what happens once is never left out.
2. The host checks each act (`readLive`, a seated person with a rig in play and no bot in charge, a limit per
   seat) and gives it a tick that nobody can have run yet: the one its clock has reached, plus one. Ticks in
   the list `BattleInfo.live` never go down.
3. It sends `{ t: 'live', battle, inputs, upTo }` to every page, about every 60 ms also without acts.
   `upTo` is a promise: every act up to that tick is known to you. No page runs further, also not when it
   skips, catches up, or watches faster.
4. Every picture runs `BattleInfo.lag` ticks behind the host's clock (7, or 1 when one person plays with bots),
   so an act is there before its tick. `giveDue` in `rules.ts` hands acts to the rules, at the same moment everywhere.
5. No promise for two seconds of a page's own running time: it goes on by the clock without. If it turns out after
   a reconnect that acts were missing, the page runs the battle again from its start, quickly, like
   somebody who joins late (once per join). What still differs, the comparison after the battle puts right.
6. The room is broadcast without the list; only a welcome holds it whole, for late joiners and reloads.
   Another player who takes over as host continues list and clock (`battleMs`), 75 ticks further on, as far as a
   hidden host may have promised. Everything held (steer, drive, brace, level, lean, burn, guard) goes back to rest whenever a seat
   changes hands and at a hand-over; a player who is back presses it again. For balancing "at rest" means on. (When a solo match pauses, what fingers hold is let go, but that switch stays as it was.)
7. While the host's page is hidden its timers are slow: it then promises 75 ticks ahead, and acts take
   over a second to count.
8. Once no person can act any more (out, away on a bot, or they pressed Skip: `{ t: 'quiet' }`), the host's page may run
   ahead of its clock. If no bot acts either, everybody may.

### Ahead of the host
An act needs the way to the host and back, and `lag` on top: 0.4 s over the near relay, 0.7 s over the far one. So that nobody feels that, the own rig runs ahead of the battle on its player's page
("client-side prediction"; putting it right is "reconciliation"). Online only: with `lag` 1 (one person and bots) there is nothing to wait for. The host's own page does the same.

- **The battle stays what it was.** It runs by the promises of the host and is the only thing that is reported, compared, and kept. What runs ahead is a copy for the picture and the hands, and nothing ever goes from it into the battle.
  The worst that an error there can do is a wrong picture for a moment.
- `src/sim/ahead.ts` takes the own rig out of the running battle, with whoever is so close that it could touch them (`companyOf`), into a small world that shares the ground. There (`World.ahead`) nothing makes holes and shells stay at the muzzle.
  As long as nobody meddles it does to the last bit what the battle does later (`ahead.test.ts`).
- `src/session/aheadRun.ts` keeps it ahead: by as many ticks as an act needs to be at the host about `SPARE` ticks early, found by what the host reports. After every tick of the battle it compares (`rigMark`). If something is different (a hit, a hole,
  an act that came late or was refused), a second copy starts from the battle, catches up within a few pictures, and takes the place of the first. It is never more than `AHEAD_MOST` ticks ahead: when the host falls silent it stops as well.
- **Ticks on request.** `{ t: 'live', ..., ask: { now, from, at } }` names for each act the tick at which it counted on that page, and its number. The host grants it if nobody can have run that tick yet, else the first free one; at most `ASK_MOST` ahead, and never
  before an earlier act of the same seat. Until then it waits at the host (`LiveHost.line`), so ticks in the list still never go down. `seen: [seat, last, early]` in the host's message says up to which number everything is dealt with (in the list, or refused), and how
  early the last message was. `ClientSession.waiting` holds what is not dealt with yet. A page without `ask` is served as before.
- `src/ui/game/shown.ts` makes one picture of both. Landings, snapped beams, and the Core thrown out are told when they are shown, not once more when the battle gets there. A rig that is put right glides there. A shell leaves the gun at once and flies a little
  slower than the real one behind it, so that both meet where it will probably hit; only the real one hits. The renderer, sound, and camera get `GameScreen.seen`, the hands and gauges `own`, the log and the summary the battle itself.
- In a planned battle nothing is ahead until the Core is thrown out.
- `node tools/ahead.mjs near|far [off]` measures it between two browsers over the real relays; `?debug&ahead=off` switches it off.

In live rounds the host's page asks a `LiveBot` per bot seat once per tick of its own battle; their acts go the
same way. If that page sleeps, the bots stand still until it is back or somebody takes over.

## Names
Only other players see a name, so it is asked for in the lobby. `{ t: 'name' }` gives the player's own seat another one, in the lobby only. The host adds a number if somebody at the
table has that name already, also somebody who is away, because seats are given back by name as well. A player who has typed none is called `AppController.spareName`: "Player" and a number that
belongs to the device. It is never stored as the player's own name.

## Teams
`RoomSettings.gravity` and `.payout` go into the match when it starts; `MatchState` has them only if they are not the usual, so that all other
matches keep the state and the hash they always had. An unknown value is refused by the host, and read as the usual by a guest. Missions never have them.

`RoomSettings.teams` and `Seat.team` (0 or 1, shown as Team A and Team B) go into the match when it starts. A seat keeps its
team when who sits there changes. Who has won is asked with `wonBy`. A chat message to the team stays with
the host (`ChatEntry.team`), which remembers which seats got it (`TeamMail`), so changing sides shows nobody older
messages; after a change of host the other team's messages are lost. Allies and sight are the simulation's business.

## Measuring
- `node tools/match.mjs 72 [--seats=2,4,8] [--maps=...] [--teams] [--live]` plays whole bot matches on all processor cores and prints
  length, knock-outs, first meetings, wins, and what each weapon does. `--fuzz=300` plays random plans instead
  and checks every state.
  With `--live` it also says what bots do with their time (`--where`: the places where they are held fast), and `--old=folder` lets half of the
  seats play the bots of other sources, which shows whether new ones are better.
- `node tools/holes.mjs [--steps] [--matches=8]` drives rigs over holes of every shell and says how many get across, how long it takes, and what
  holds the others; `--steps` compares wheels, tracks, engine, and tread; `--root=folder` measures other sources for comparison.
- `node tools/routes.mjs [--stops=40] [--rigs=starter,grown,tall,flyer] [--maps=...]` works out routes to places that `reachSteps` offers, compares each with the battle, and says how
  often, how near, and how soon the rig gets there, why not, and how long the computing takes. `--air`: places in the air for a rig that flies, in the open, beside a ledge, and under
  a roof; `--several`: three stops with waits; `--anywhere`; `--gear=jets|legs`; `--list` names every miss; `--root=folder` measures other sources.
- `node tools/sim-upright.mjs [--per=8] [--list]` drives rigs off the ledges of all maps and rolls them down the slopes, with and without balancing, and says how many end on their side.
- `node tools/maps.mjs --routes` drives a rig over every map; `node tools/sim-bench.mjs` measures the physics.
