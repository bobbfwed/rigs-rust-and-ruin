# Rigs, Rust, and Ruin

A game for 1 to 8 players in the browser: build a rig out of beams, then drive it into battle
yourself, or plan the round in secret and watch every plan play out at the same moment.

**Play it now: https://bobbfwed.github.io/rigs-rust-and-ruin/**

![Building: the rig hangs from a crane, with new legs under its Core](docs/screens/building.png)

**Status: first playable version, in development.** Whole matches can be played alone against bots or
online with a room code. Sound and balance are rough, and it has been tried on only one real phone
so far. There is also a [test page for the physics](https://bobbfwed.github.io/rigs-rust-and-ruin/sandbox.html).

## The idea

- **Build.** Your rig is made of beams and joints around a fragile Core. Put them wherever you
  like: tall, wide, lopsided. Triangles hold, squares fold, and the beams change colour to show
  what they are carrying. Every round brings more to build with.
- **Fight.** Drive, hop, fly, aim and fire yourself, all at the same time. Or choose planned battles: click
  where your rig should go, set your shots on a timeline of 20 seconds, and watch all plans
  play out at once.
- **Ruin.** Crossfire, recoil, collisions, collapsing towers. Whatever is still attached to your Core afterwards is yours to rebuild.
- **The ground goes too.** Maps have several levels, with caves, ledges and bridges, and every
  weapon damages the ground in its own way. On some maps the safe area shrinks each round and
  drives everyone toward the middle.

The last Core standing wins, or the last team with a Core.

**Alone:** a campaign of thirty missions. Each has its own money, parts and trouble, more than one
way out of it, and four cogs to earn. The title is all the instruction there is, or nearly.

![The campaign: thirty missions in three sections, and the cogs earned so far](docs/screens/campaign.png)

![A mission: Pilgrim has to reach the flag, so the way is cleared for it, under the eyes of a gun on a floating rock](docs/screens/mission.png)

![A mission on a phone: three seconds of fuel left, and the next can stands on the next pillar](docs/screens/mission-phone.png)

![A battle: eight rigs on several levels, with the storm closing in](docs/screens/battle.png)

![A live battle: the arrow at the cannon shows direction and power](docs/screens/live.png)

![Flying: the rig leans to the right on two thrusters, with 13 seconds of fuel left](docs/screens/flying.png)

![Planning a round instead: two stops with their times of arrival, and a shot fired on the way](docs/screens/planning.png)

![The same on a phone: tap where the rig should go](docs/screens/phone-route.png)

There is no account and no server: one player hosts from the browser, and friends join with a room
code. Empty seats can be filled with bots. It is being made for desktop and for phones held
sideways.

The design and the build order are in [PLAN.md](PLAN.md).

## Release history

- **0.2.01** (not yet published): sign in with Google or GitHub, if you like, and find your progress and your rigs on every device.
- **0.2.00** (29 December 2026): a campaign of thirty missions for one player, designs to save, a file to keep your progress, a Core that can really escape once it is ejected, and phone controls that stay where they are.
- **0.1.09** (26 December 2026): every hit on a Core counts, rigs right themselves, all weapons fire together while you hold Fire, and much faster online games on one wifi.
- **0.1.08** (24 December 2026): made for real phones: full screen, a pause when you are called away, and matches against bots that can be continued.
- **0.1.07** (24 December 2026): rigs that fly, fuel that comes back, fuel tanks, and planned battles where you click where to go.
- **0.1.06** (24 December 2026): live battles by default with new controls, rigs that cross shell holes, bigger wheels and tracks, three ways to get level, longer beams with joints anywhere.
- **0.1.05** (23 December 2026): live rounds, teams, a rehearsal on the timeline, hops set by dragging, and a Core you can eject and steer.
- **0.1.04** (23 December 2026): those who hide stay hidden; several faults in planning and hosting fixed; fairer starts.
- **0.1.03** (23 December 2026): you have to look for the others; clearer aiming on a phone and clearer warnings.
- **0.1.02** (23 December 2026): three ways to get back on your feet, to try on the test page.
- **0.1.01** (23 December 2026): help with aiming, warnings about the storm, rigs that can stay upright, and much better bots.
- **0.1.00** (22 December 2026): the first real matches, alone against bots or online, on four large maps.
- **0.0.02** (22 December 2026): the test page has proper touch controls: a stick to drive, a stick to aim and fire.
- **0.0.01** (22 December 2026): a first look: menu, lobby, chat, and a test page for the physics.

## Running it locally

With Node 22 or newer:

```
npm install
npm run dev
```

`npm run check` runs the type check, the linter, the tests and a build.

## License

[PolyForm Noncommercial License 1.0.0](LICENSE.md). You may play, study, change and share the game
for any noncommercial purpose, as long as you credit Brandon Nimon. Selling it or using it
commercially is not allowed without permission.
