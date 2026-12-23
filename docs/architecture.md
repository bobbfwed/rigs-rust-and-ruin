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
| `finishCombat(combat): MatchState` | Clean-up, money, shrinking, winner; the planning phase of the next round. |
| `hashState(state): string` | For comparing browsers. |
| `canBeam`, `beamTargets`, `mendOps`, `coreMendCost`, `rigWorth` | For the build screen: may this beam be built and what does it cost, every point a beam can reach, mending. `Draft` makes many changes one by one without starting over each time. |
| `standing(state, rig)` | Where a rig that looks like this will stand when the battle starts: it may have to be lifted or shifted. |
| `rehearse(state, seat, plan)` | The battle with this rig alone: where its Core and its guns are, and how it lies (`tilt`), at every tick. `startRehearsal` gives the same as a `Combat` to step and draw. |
| `aimPath(state, seat, plan, aim, rehearsal)` | The path of a shot fired at a moment of the plan, exactly as it will fly, and the `pose` of the rig then. Keep the rehearsal while only the aim changes. |
| `standUp(state, seat, plan, at)` | The `tilt` order that puts a rig lying on its side at that moment back on its wheels, with the right length; or null. |
| `fuelTank(rig)`, `fuelCost(order)`, `fuelLeft(rig, orders, at)`, `fuelNow(combat, seat)` | Jump fuel: of a plan at any moment, and in a running battle. |
| `incomeForecast(state, seat)` | What comes in after the round if the rigs stay as they are. What came is in `Rig.earned`. |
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
ground does not block sight. Whoever fires, hops or is hit is seen from `GLOW_SIGHT` times as far for `GLOW_TICKS`.
From beyond that a player only learns the side and roughly how far: `state.heard[viewer]`, a list without seats, for
the last battle only (`noise` and `heardAfter` in `sight.ts`). After a battle
`state.known[viewer][seat]` holds the place and the round of the last sighting, or null. Players who are out
see everybody, and from round 10 on everybody does. This is for the picture and for fair bots, not a secret:
every browser holds the whole state. `state.crates` lie on the ground for whoever's Core comes near first
(`EV.CRATE`). Pictures of a planning phase show only rigs for which `seesNow` holds, and a marker for the rest
of `whereabouts`. In a running battle `combat.heard[viewer][seat]` has the seat too: never show whose noise it was.

Who begins in a poor place gets extra money (`MapDef.extra`, `Rig.extra`); the interface tells everybody.

### Moving
- **Jump fuel** is a budget for one battle: a tank of 100 and 50 more per thruster. A hop costs its power (20 at
  least), leaning one unit for every `FUEL_TILT_TICKS`. A hop needs ground under the rig (now or within the last
  ten ticks); with a thruster there is
  one push in the air. Otherwise nothing happens and nothing is spent.
- `hop` takes a `spin` (-100 to 100, clockwise above 0). The order `tilt` leans the rig, also while it drives or
  flies. In `physics.ts` these are `hop(world, rig, angle, power, spin)` and `tilt(world, rig, dir)`; `tilt` is a
  control like `setControls` and holds until it is set to 0.
- **Nobody is stuck for good.** A rig that drove for two seconds and got nowhere is winched a little way on
  between the rounds; whoever falls off the map in the first two rounds is hauled back up and loses a quarter
  of the Core. Both set `Rig.winched` for the next round.

### Ground
The ground of a state is the map, the seed and `carves`. `groundOf(state)` builds it once and keeps it: read only.
The carve shape `fall` is a whole side that has broken off (`x` to `x2`, all heights).

The Core's protection (seal of the first rounds, the most that one hit may take, the seal after heavy losses in one
battle) is in `physics.ts` and `combat.ts`, its numbers in `constants.ts`.

## Rules between the parts
- `sim` imports nothing from outside `src/sim`. `bots` import only `sim`. `render` reads a `Combat`
  or a `MatchState` and changes neither.
- `net` moves messages and knows nothing of the game. `session` knows rooms, seats, chat, plans and
  time limits, and reaches the rules only through the functions above.
- `ui` never decides what is allowed; it asks `applyBuild` and `checkPlan`.
- The room (one JSON object) is broadcast to everyone, so it never contains a plan before all plans
  are in. It shows only who is ready.

The session gets these functions as one object, `GameRules` (`src/session/rules.ts`), together with
`botPlan(state, seat, level): Plan`. The page uses
`src/session/gameRules.ts` (the simulation and the bots); `src/session/fakeRules.ts` stands in for tests. Solo
play is the same host session on an in-memory link.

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
4. Everyone, the host included, checks the plans again, runs the battle by the host clock and shows it.
   Someone who joins late or whose page slept steps through quickly to catch up.
5. Each client reports the hash of its result. If it differs from the host page, the host sends its
   state to that client alone, which takes it over; the host keeps a record (state before, plans, both
   hashes) that can be saved as a file.
6. The next planning phase starts when everyone connected has reported or skipped, or after a limit,
   so one slow browser cannot hold up the room.
7. If the host disappears, the connected player in the lowest seat takes over the same room code from
   its copy of the room. While planning, every client sends its own plan again, and at least 30 seconds
   remain. In a battle everyone already has all plans, and the results are reported to the new host.
   A host whose page was hidden (a locked phone, another app in front) is waited for 60 seconds first.
   A page that says goodbye (`pagehide`: it is closing, or a phone puts it to sleep) is probably gone: the
   others wait 8 seconds. A host that is back within that time carries on; one that is back later joins
   as a player.
8. After the last round the host can press Play again: everyone still there goes back to the lobby of the
   same room, with seats, colours, settings, bots and chat kept and nobody ready.
9. A solo match with a time limit pauses when its page is hidden while planning. Resume starts the
   planning time again in full. Matches with other people never pause.

## Measuring
- `node tools/match.mjs 72 [--seats=2,4,8] [--maps=...]` plays whole bot matches on all processor cores and prints
  length, knock-outs, first meetings, wins and what each weapon does. `--fuzz=300` plays random plans instead
  and checks every state.
- `node tools/maps.mjs --routes` drives a rig over every map; `node tools/sim-bench.mjs` measures the physics.
