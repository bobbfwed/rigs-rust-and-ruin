# Rigs, Rust, and Ruin

A game for 1 to 8 players in the browser: build a rig out of beams, then drive it into battle
yourself, or plan the round in secret and watch every plan play out at the same moment.

**Play it now: https://bobbfwed.github.io/rigs-rust-and-ruin/**

![Building: the rig hangs from a crane, on big wheels, while two crossed steel braces are pulled between its new legs; a tag at the hand shows their price](docs/screens/building.png)

**Status: in development.** There is a campaign for one player, and whole matches can be played
alone against bots or online with friends. Sound and balance are still rough, and the game has been
tried on only one real phone so far. There is also a
[test page for the physics](https://bobbfwed.github.io/rigs-rust-and-ruin/sandbox.html).

## The idea

- **Build.** Your rig is made of beams and joints around a fragile Core. Put them wherever you
  like: tall, wide, lopsided. Triangles hold, squares fold, and the beams change color to show
  what they are carrying. Every round brings more to build with.
- **Fight.** Drive, hop, fly, aim, and fire yourself, all at the same time. Or choose planned battles: click
  where your rig should go, set your shots on a timeline of 20 seconds, and watch all plans
  play out at once.
- **Ruin.** Crossfire, recoil, collisions, collapsing towers. Whatever is still attached to your Core afterwards is yours to rebuild.
- **The ground goes too.** Maps have several levels, with caves, ledges, and bridges, and every
  weapon damages the ground in its own way. On some maps the safe area shrinks each round and
  drives everyone toward the middle.

The last Core standing wins, or the last team with a Core.

![Battle 6 of a match that began with eight rigs: the five that are left fight on the floor of a gorge, with shells in the air and explosions at two of the rigs, while a knocked-out player watches and bets on the winner](docs/screens/battle.png)

![A live battle between two teams: the arrow at the blue rig's cannon shows direction and power, and shells burst around a teammate on the slope](docs/screens/live.png)

![Flying: the rig leans to the right on its thrusters, with 5.7 seconds of fuel left](docs/screens/flying.png)

![Planning a round instead: two flags with their times of arrival, and a cannon shot fired on the way](docs/screens/planning.png)

![The same on a phone: tap where the rig should go, and the line shows how it gets there](docs/screens/phone-route.png)

**Alone:** a campaign of sixty missions. Each has its own money, parts, and trouble, more than one
way out of it, and four cogs to earn, one or two of them hard. The last section is for engineers. The title is all the instruction there is, or nearly.

![The campaign: sixty missions in four sections, with the cogs and the completed missions of each](docs/screens/campaign.png)

![A mission: Pilgrim has to reach the flag, so the way is cleared for it, under the eyes of a gun on a floating rock](docs/screens/mission.png)

![A mission on a phone: three seconds of fuel left, and the next can stands on the next pillar](docs/screens/mission-phone.png)

**Together:** nobody needs an account to play, and matches need no game server. One player hosts from
the browser, and friends join with a room code. Empty seats can be filled with bots.

**On every device:** if you like, sign in with Google or GitHub, and your progress and your rigs are
the same wherever you play. Several players can share a device and a login, each with a profile. Without signing in they stay in your browser. The game is being made
for desktop and for phones held sideways.

The design and the build order are in [PLAN.md](PLAN.md).

## Release history

The most important changes of each release, newest first. Everything else is in the
[changelog](CHANGELOG.md).

### Version 0.2
A campaign for one player, and progress that can follow you from one device to another.

- **0.2.05** (2 January 2027): Sixty missions with cogs that are worth a fight, two new maps, and a profile for everybody in the family.
  - Thirty new missions: five more in each of the three sections, some of them large and with ways up and down, and a fourth section in which the right rig is the answer.
  - One or two cogs in most missions take several tries and another rig. The campaign opens with its sections, and shows how far you are in each.
  - Two new maps for matches: Hanging Yard, towers and bridges over nothing, and Hollow Flats, a thin crust of land over flooding caverns.
  - Several players on one device and in one login, each with their own name, progress, rigs, statistics, and settings.
  - Menus pause a mission and a match against bots, phones are held sideways, and buttons you never use can be removed.
  - "Report a problem" tells the maker of the game what went wrong, with a picture if you want.
- **0.2.04** (1 January 2027): Make the controls your own, play with a controller, and let a mission wait until you are ready.
  - Settings: move and resize the buttons on a phone, choose your own keys, and set a volume for each kind of sound. With an account they are the same on all your devices.
  - Handheld controllers work in battles, in the menus, and while building.
  - A mission stands still until your first move: time to look around and aim.
  - Shots, hits, and destroyed Cores are counted, and shown after each round and at the end of a match. The settings have all your numbers, also of missions and cogs.
  - A new start menu, in front of moments from real battles. It is shorter, too. The list of public rooms is a proper table, and the lobby shows two teams as two teams.
- **0.2.03** (31 December 2026): Public rooms, other gravities, and a rig that keeps its balance by itself.
  - Public rooms: find a game with other players in a list and join it, no code and no account needed. You talk with phrases and emoji there.
  - "Auto" holds your rig upright in the air and along the ground when it lands and drives, instead of balancing it on one wheel.
  - "Level" and "Auto" are one button now, on by default and at the start of every mission.
  - Online your rig drives and fires the moment you press, also when somebody else hosts.
  - The host chooses the gravity: low, heavy, another one every round, or fading until everything nearly floats.
  - The host chooses what a round pays, from half to three times the usual.
- **0.2.02** (30 December 2026): Wheels no longer get caught at the edge of a gap, and the last mission shows whom you are fighting.
  - Rigs climb over the rim of a gap instead of hanging there, and big wheels and tracks even get up walls.
  - "Last Core Standing" keeps your rig and the Warden in the picture together for as long as it lives.
  - Small crumbs of ground that a shot cuts loose fall now, instead of hanging in the air and getting in your way.
  - "Glass Cannon" and "Look Out Below" are largely new: one shot across an abyss, and a quicker, fairer fight at the bottom of the well.
  - On a phone "Overcharge" has a place of its own in reach of your aiming thumb, and the power of your shot stays readable when you aim steeply.
- **0.2.01** (29 December 2026): Start on one device, go on with another.
  - Sign in with Google or GitHub if you like, and your cogs, best results, saved rigs, and name are the same on every device.
  - Nobody has to: without an account everything works as before and stays on your device.
  - What you have already done is added to your account the first time. If two devices know the same mission, the better result counts.
  - It works offline, too, and catches up when you are back.
  - Nobody has to type a name before playing any more. Names are for online games, so yours is now set in the lobby.
  - "Delete my account" removes everything that is stored for you.
- **0.2.00** (29 December 2026): A campaign for one player: thirty missions, and hardly a word of explanation.
  - Three sections of ten missions: cross gaps and mines, blow doors open, escort, outrun a storm, learn to fly, and meet a guardian with three heads.
  - Four cogs to earn in every mission: one for winning, three for doing it fast, cheaply, or with something fetched or shot on the way.
  - Save the rigs you like as designs and build them again wherever money and parts allow it.
  - "Save to file" keeps your progress for longer or takes it to another device.
  - On a phone the aiming ring fires, too, and the controls stay where they are.
  - A Core that is out of its rig can really get away now: it jumps higher and farther, and rolls straight through rigs and wreckage.

<details>
<summary><b>Version 0.1</b>: The first real matches, alone against bots or online, and then battles you drive yourself, teams, rigs that fly, and controls that fit a real phone. (10 releases)</summary>

- **0.1.09** (26 December 2026): Every hit counts, and rigs get up by themselves.
  - A Core loses something with every hit, and the rule is the same in every round.
  - Rigs right themselves when they lean too far: off a cliff, down a slope, or knocked over.
  - All your weapons fire together by default, and go on firing for as long as you hold Fire.
  - In planned battles, the preview of your route shows exactly what the battle will do, until you run into somebody.
  - Online games between players on the same wifi answer about five times faster.
- **0.1.08** (24 December 2026): Tried on a real phone, and made to fit.
  - On a phone the game fills the whole screen and turns sideways by itself when you start.
  - A match against bots stands still when you leave the page, for a call for example, and goes on when you press Resume.
  - "Continue your match": a match against bots is still there after the page was closed or reloaded.
  - The Back button of the phone no longer throws you out of a match.
- **0.1.07** (24 December 2026): Build it light enough and it flies.
  - With enough thrusters for its weight, a rig takes off for as long as you hold W, and leans to fly left or right.
  - Fuel comes back during a battle, a moment after you last used some.
  - New fuel tanks keep you in the air for longer. They explode when they are shot.
  - While you build, you see whether your rig flies and for how long.
  - Planned battles: click where your rig should go, and the game works out how to drive, hop, or fly there.
  - Some bots fly, too.
- **0.1.06** (24 December 2026): Drive over the holes, build longer, and take the wheel yourself.
  - Live battles are the default: you drive, aim, and fire yourself, with new keys, or with a stick on a phone.
  - Big wheels, giant wheels, and tracks are new, and small shell holes no longer stop a rig.
  - Getting level with the ground is one button, with a choice of gyro, side jets, or push-off legs.
  - Beams can be up to three times as long, and a joint can go anywhere on a beam.
  - Lift the rig off the ground to build under the Core, and use "Mirror" to build both sides at once.
- **0.1.05** (23 December 2026): Live rounds, teams, and a timeline that shows you the future.
  - Live rounds: drive, hop, aim, and fire by hand. Planning is then only for building.
  - Two teams of any size, with bots too. Teammates share what they see and have a chat of their own.
  - Rehearse on the timeline: press play, or drag the marker to see your rig at any second.
  - Set a hop by dragging the outline of your rig to where it should land.
  - Eject your Core during the battle and steer it yourself.
- **0.1.04** (23 December 2026): Those who hide stay hidden, and some traps in the planning are gone.
  - A far shot in the dark shows only a dim flash in its direction, no longer the place it came from.
  - A battle goes on smoothly when another player takes over as host in the middle of it.
  - An aim that is being dragged when the time runs out counts.
  - Drowned Quarry and The Shelf have gentler roads for big rigs and fairer starts.
- **0.1.03** (23 December 2026): You have to look for the others, and the game tells you more plainly what your plan will do.
  - You see less far, and a shot far away only tells you the direction it came from. Bots have to look for you, too.
  - Aiming on a phone: a small window shows the target and where the shot lands, while your rig stays in view.
  - Moves say when they end in the storm, in the water, or over the edge, and what gets you out.
  - The last round gets its summary, too, with what knocked you out.
  - Big rigs fit through the main tunnels.
- **0.1.02** (23 December 2026): Three ways to get back on your feet, to try on the test page.
  - Rigs with side jets, tracks, and push-off legs, a button that knocks a rig over, and a hill to climb.
- **0.1.01** (23 December 2026): You can learn to hit something, stay on your wheels, and meet bots with a character of their own.
  - Aiming shows where the shot lands and by how much it misses.
  - A rig can hold an angle or stay upright, on slopes, when braking, and after a fall.
  - Clear warnings before the storm, the crumbling edge, or the water reaches you.
  - Rebuild puts back what the last battle took, in one tap.
  - Seven kinds of bots with their own way of building and fighting, on three levels.
  - A healthy Core is rarely lost in a single round any more.
- **0.1.00** (22 December 2026): The first real matches: build, plan, and watch it all happen at once, alone against bots or online.
  - Build freely from six materials, with colors that show what each beam carries.
  - Eight weapons, a dome, a flak gun, and a repair bay; the heavier ones arrive in later rounds.
  - Lay out driving, jumps, and every shot on a 20-second timeline, and rehearse it before you commit.
  - Four large maps with caves, islands, and tunnels, which shrink in different ways.
  - Knocked-out players watch, chat, and bet on the winner.
  - First sound effects.

</details>

<details>
<summary><b>Version 0.0</b>: A first look, before there were matches: the menu, the lobby, and a test page for trying out the physics. (2 releases)</summary>

- **0.0.02** (22 December 2026): The physics test page has proper touch controls.
  - A stick to drive and to point a hop, and a stick to aim: pull, see the path, let go to fire.
  - Fire all guns at once, or choose one.
  - Hops use up jump fuel, so a rig can no longer fly forever.
- **0.0.01** (22 December 2026): A first look: menu, lobby, chat, and a test page for the physics.
  - Host a room or join one with a code, up to 8 seats, with bots and chat. There is no real match to play yet.
  - The test page has rigs that stand, drive, hop, shoot, and fall apart on ground that can be blown to pieces.

</details>

## Running it locally

With Node 22 or newer:

```
npm install
npm run dev
```

`npm run check` runs the type check, the linter, the tests, and a build.

## License

[PolyForm Noncommercial License 1.0.0](LICENSE.md). You may play, study, change, and share the game
for any noncommercial purpose, as long as you credit Brandon Nimon. Selling it or using it
commercially is not allowed without permission.
