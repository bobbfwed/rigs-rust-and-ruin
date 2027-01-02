# Project: Rigs, Rust, and Ruin (build a rig, plan the round, watch it all go wrong at once)

## What this is
A 2D browser game for 2 to 8 players (people or bots). Each player builds a rig out of beams and
joints around a fragile **Core**, bolts on weapons and engines, and plans up to 20 seconds of
combat on a timeline. When everyone is ready, all plans play out **at the same time** in one
physics simulation on a multi-level map whose ground can be blown apart. Last Core standing wins.

- The design, the decisions, the open questions, and the build order are in `PLAN.md`. Read it
  before changing anything and keep it up to date when something is decided.
- `rigs_rust_and_ruin_game_design_spec.md` is the owner's original specification. It is a guide,
  not a set of hard rules; where `PLAN.md` differs, `PLAN.md` counts.
- `docs/architecture.md` is the contract between the parts of the code.
- **Never name, or compare this game with, another company's game** in any file, page text,
  picture, commit message, issue, or release note. Describe what this game does in its own words.
  Nothing (names, characters, maps, sounds, looks) may be copied from another game.
- **No permanent server.** One player hosts from their browser, the others join by room code. The
  game is static files on GitHub Pages: https://bobbfwed.github.io/rigs-rust-and-ruin/

## What matters most, in order
1. **Building is free and physical.** Beams go from any joint to any grid point in reach, in any
   direction. Good bracing holds, bad bracing folds, and the player can see why (load colours).
2. **It is fun early.** An earlier game of the owner's was stopped because it only turned out in
   play that the idea did not work. Get each new idea playable quickly and roughly, before polish.
3. **A player builds more every round,** and nobody is knocked out in the first two rounds
   without a massive mistake of their own. This is measured with bot matches, not guessed.
4. **Every browser computes the same battle.** See "Determinism".
5. **Phones work.** Landscape first, touch targets of at least 44 px, nothing that needs hover.
   Performance beats effects when they conflict.

## Stack and layout
- TypeScript (strict), Vite, Vitest, ESLint. Canvas 2D for the world, plain DOM and CSS for the
  interface. No interface framework, no physics library, no game engine. Runtime
  dependencies are PeerJS and Firebase (accounts and the list of public rooms; downloaded only by players who sign in or open that list). Ask the owner before adding another.
- `src/sim/` - the rules and the physics. Pure: no DOM, no network, no clock. Tuning numbers and
  the tables of materials, parts, and maps are data in `constants.ts` and `maps.ts`.
  `types.ts` is the contract with everything else.
- `src/bots/` - computer players. They use only what a player can see and do.
- `src/net/` - the links between browsers (PeerJS, tabs of one browser, in-memory for tests).
- `src/session/` - room, host, and client sessions, chat, seats. `src/online/` - joining,
  reconnecting, handing the room to another player when the host disappears.
- `src/account/` - signing in and the same saves on every device (`docs/accounts.md`). Only `firebase.ts` knows Firebase.
  Never link a billing account to that project: it is free only as long as there is none.
- `src/profiles/` - several players on one device and in one account; `keys.ts` lists what belongs to a player (`docs/accounts.md`).
- `src/settings/` - volumes, keys, buttons: the tables of what can be set, and what the player has set. `src/stats/` - what the player has
  done, and the sums of a day for the maker (`docs/statistics.md`). Both without DOM.
- `src/render/` - draws the simulation's state and never changes it. `src/ui/` - menu, lobby,
  build screen, timeline, chat. `src/app/` - start-up and wiring.
- `tools/` - screenshots, bot matches, benchmarks. `docs/` - documents published with the game.
- `explore/` (mockups) and `.claude/` (briefs, reports) are in `.gitignore`; never commit them.

## Determinism (non-negotiable)
Only plans travel over the network; every browser then runs the battle itself. One differing bit
and the players see different battles.
- In `src/sim/` use only `+ - * /`, `Math.sqrt`, `floor`, `ceil`, `round`, `abs`, `min`, `max`,
  `imul`, and integer operators. **Never** `Math.random`, `sin`, `cos`, `tan`, `atan2`, `pow`,
  `**`, `exp`, `log`, `hypot`, `cbrt`, `Date`, or `performance`: browsers may give different last
  digits. Use the tables in `src/sim/fixed.ts`. A test scans the folder for the banned names.
- Never depend on the order of object keys or on `sort` without a full tie-break.
- Fixed tick (`TICK_RATE`). Drawing may interpolate but never feeds back into the simulation.
- The match state is plain JSON. The ground is "map + seed + list of holes", never a bitmap.
- Everything a player or bot does goes through `Plan` and is validated again by the host.

## Reuse from the owner's other games (read freely, never write there)
- `C:\Apps\Factory Spaghetti` (TypeScript, newest): lobby, room codes, chat, dropped and returning
  players, host hand-over, install, and offline play. Take the code from here first.
- `C:\Apps\No Receipt No Mercy`: the two hand-off notes of 2026-12-20 in `.claude/reports/` list
  what went wrong in real play with phones, sleeping hosts, and battery use.
- `C:\Apps\towers-and-tunnels`: dev tools, and the dusk look in `explore/looks/d-dusk/`.
- All games share the origin `bobbfwed.github.io`, so its storage is shared too. Everything this
  game stores or registers starts with **`rrr.`** or **`rrr-`** (localStorage keys, caches,
  BroadcastChannel and lock names, PeerJS ids). Never delete a cache without that prefix. The one exception, allowed by the owner: Firebase names its own
  databases (`firebaseLocalStorageDb`, `firebase-heartbeat-database`); the entries in them carry this game's app name `rrr`.

### Online rules learned the hard way
- Count another player's silence only while this page itself was running.
- A returning player is recognised by a device token and takes over the old link; the old page
  must then stop reconnecting.
- Answer every command, so no button ever looks dead. Compare the build when a player joins.
- PeerJS drops messages of about 16 kB: long ones are split (`chunk.ts`).
- Secret plans stay with the host until all are in. Each client keeps its own plan and sends it
  again when another player takes over as host.
- Test network code over the in-memory link in Vitest, and once over real links before release.

## Commands
- `npm run dev` - run locally. `npm run check` - types, lint, tests, and build, all at once.
- `node tools/realshot.mjs <url> <out.png> [waitMs] [width] [height] [--touch] [--dpr=N] [--gpu] [--eval=<js>]`
  - screenshot in headless Edge; prints page errors. Phone: `... 844 390 --touch --dpr=2`.
- `node tools/menuart.mjs` - makes the pictures behind the start menu (`src/ui/menuArt/`, never changed by hand). Needs the dev server.
- `node tools/settings.mjs` - keys, buttons on the glass, a made-up controller, and that a mission waits for its first move.
- `--phone` with controls, building, hands, or playmatch (`touch`, a page served on localhost): the same on an Android phone at the
  USB cable, in its real Chrome. In a tab it has only 750 x 298 px, in full screen 832 x 384. Never touch its other tabs or apps.
- Checking scripts should finish in about a minute; split longer runs into parts that run at once.

## Git
- One branch, `main`, one developer, no pull requests. Commit after every round of changes whose
  checks pass, with a message that is clear to a reader who has not seen the work.
- Commits are authored as `bobbfwed <bnimon@gmail.com>` (set in this repository's git config).
  The owner's work email must never appear in the history.
- **Push only when the owner asks for that specific push.** Every push to `main` puts the game
  live. Before it: everything committed, `npm run check` passes, version and notes are up to date,
  and after `git fetch origin` the remote `main` is an ancestor of the local one (if not, stop and
  say so). Then `git push --follow-tags origin main`. Never force-push, never `git pull`.
- **Check exactly what goes out.** Before a push, run the checks on a clean copy of the commit (a `git clone` in the
  scratch folder), not in the working folder: unfinished work of helpers there hides missing files.
- Never rewrite or delete history. Never move or delete a tag.
- Helpers working on parts of a task do not commit and do not touch the version.

## Version, tags, release notes
- The version is `version` in `package.json` (and the two places in `package-lock.json`), shown to
  players with a two-digit last part: 0.0.1 is "0.0.01". The first playable version is 0.1.0.
- It goes up by one at most once per push, and only if shipped code changed since the last push
  (`src/` without tests, `public/`, `index.html`, `vite.config.ts`, runtime dependencies). Before a
  commit, compare with `git show origin/main:package.json`: same number and shipped code differs,
  add one; already one higher, leave it. The owner decides when a middle or first number changes.
- Every commit message ends with the number of the release in progress, for example `(0.0.01)`.
- Tag each pushed release: `git tag -a v0.0.01 origin/main -m "Release 0.0.01"`. Before new work,
  tag the pushed commit if its tag is missing.
- Each release gets a short entry in `CHANGELOG.md` and one in `README.md`, "Release history" (a sentence and 2 to 6 points,
  the most important changes; when a new middle number starts, the version before it is folded into a `<details>` section),
  in the commit that raises the number. Written for players: what they notice, no code words.

## Ownership
You are the long-term maintainer, and the technical design is up to you. Game direction and
important decisions belong to the owner: record them in `PLAN.md` under "Decisions", and put
undecided points under "Open questions" with a recommendation instead of deciding silently.

## Conventions
- New rules need a test in the nearest `__tests__` folder. After changing balance numbers, run the
  bot matches and compare with the results noted in `PLAN.md`.
- Hot paths (physics, ground, drawing) use typed arrays and create no objects per tick or frame.
- Materials, parts, maps, and orders are rows in tables, so new ones are cheap to add.
- After any interface change, try every control on the running page, with mouse and with touch.
- **Always use the Oxford comma** ("red, white, and blue"): in the documentation, in every text of the game, in comments, commit messages, and release notes.
- Comments explain why, in plain words. Edit files with the editor tools, not PowerShell
  `Get-Content`/`Set-Content` (they corrupt special characters).
- `LICENSE.md` is the PolyForm Noncommercial License 1.0.0 with a "Required Notice" crediting
  Brandon Nimon. Do not change it, and add nothing whose licence would stop the owner from selling
  the game. List every third-party library at its end.

## Getting the owner's attention
The owner often works in another window. Play one ding on this PC just before asking a question
that needs an answer, and just before the final message of a full round of work. Never in between.
Use exactly `[console]::beep(880,400)` in PowerShell; other sounds stay silent on this PC.
