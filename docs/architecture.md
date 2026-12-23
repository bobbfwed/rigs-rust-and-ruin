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
| `stepCombat(combat): void` | One tick. Leaves what happened in `combat.events` for drawing and sound. |
| `combatDone(combat): boolean` | |
| `finishCombat(combat): MatchState` | Clean-up, money, shrinking, winner; the planning phase of the next round. |
| `hashState(state): string` | For comparing browsers. |

`Combat` is not JSON: it has the physics in typed arrays. It is never sent. A player who joins in the
middle of a battle gets the state before it and all plans, and steps through quickly to catch up.

## Rules between the parts
- `sim` imports nothing from outside `src/sim`. `bots` import only `sim`. `render` reads a `Combat`
  or a `MatchState` and changes neither.
- `net` moves messages and knows nothing of the game. `session` knows rooms, seats, chat, plans and
  time limits, and reaches the rules only through the functions above.
- `ui` never decides what is allowed; it asks `applyBuild` and `checkPlan`.
- The room (one JSON object) is broadcast to everyone, so it never contains a plan before all plans
  are in. It shows only who is ready.

The session gets these functions as one object, `GameRules` (`src/session/rules.ts`), together with
`botPlan(state, seat, level): Plan`. `src/session/fakeRules.ts` stands in for tests and, until the
simulation is connected in `src/app/main.ts`, for the page. Solo play is the same host session on an
in-memory link.

## One round over the network
1. The host broadcasts the room: planning, deadline, `MatchState`.
2. Each client sends its plan whenever it changes (at most once a second) and "ready". The host
   checks it, keeps it to itself, and gives it back only to the device that wrote it.
3. All ready, or time is up: the host broadcasts the room with all plans in it. For a player who was
   not ready it takes the last plan they sent, also if they are away. Only when there is none does a
   bot plan the round (away players), or the rig stands there (players who are present). A bot seat
   always plays the bot plan.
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
