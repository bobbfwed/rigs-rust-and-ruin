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

## One round over the network
1. The host broadcasts the room: planning, deadline, `MatchState`.
2. Each client sends its plan whenever it changes (at most once a second) and "ready". The host
   checks it, keeps it to itself and answers.
3. All ready, or time is up: the host broadcasts all plans in one message. A missing plan is the
   last one that player sent; for an away player, the stand-in bot's.
4. Everyone, the host included, runs the battle and shows it.
5. Each client sends the hash of its result. If it differs from the host's, the host's state wins
   and the difference is logged with everything needed to repeat it.
6. If the host disappears while planning, its successor starts from its copy of the room, and every
   client sends its own plan again. If it disappears during a battle, everyone already has all plans.
