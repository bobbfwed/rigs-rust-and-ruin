# Plan

This file holds the decisions, the design as it now stands, the open questions, and the build
order. Read it first and update it first.

- **Decisions** are the owner's and stay fixed until he changes them.
- **Design** is the maintainer's reading of the owner's specification
  (`rigs_rust_and_ruin_game_design_spec.md`), changed where a decision or the freer building asks
  for it. Every number is a starting value, to be tuned in play and in bot matches.
- **Open questions** each carry a recommendation, and work goes on with that until answered.

## 1. Decisions

| Date | Decision |
|---|---|
| 2026-12-22 | The specification is a general guide, not a set of hard rules. |
| 2026-12-22 | Build it like the owner's other recent games: static files on GitHub Pages, and the same lobby, chat, and handling of dropped players wherever possible. Same licence. |
| 2026-12-22 | The look starts from "silhouettes at dusk"; the final look may differ. The owner chooses from mockups. |
| 2026-12-22 | Building is joint-and-beam engineering and extremely flexible. A player builds more and more every round. |
| 2026-12-22 | Nobody can win in the first couple of rounds without a massive mistake by the others. |
| 2026-12-22 | On some maps the playable area shrinks from round to round and forces the players together in the middle. |
| 2026-12-22 | Maps have several levels, and the ground can be destroyed, in different ways by different weapons. |
| 2026-12-22 | The look is **"Blue hour"** (mockup C, `explore/looks/c-blue-hour/`): the sun has just set, a cold dark world lit by the rigs' lamps, their weapons, and the fires. |
| 2026-12-22 | The planning screen is **"One screen"** (mockup 1, `explore/planning/1-one-screen.html`): parts at the side, rig in the middle, timeline always at the bottom. On a phone the timeline slides away while aiming; tapping a beam offers the materials to swap to. |
| 2026-12-22 | Planning takes 90 seconds, 3 minutes in round 1. The host can choose 45 seconds to 5 minutes or no limit. "Ready" ends it early. |
| 2026-12-22 | Aiming shows the whole path of the shot, wind included. |
| 2026-12-22 | A knocked-out player watches, chats, and **bets on the winner** each round for bragging points. Bets have no effect on the match. |
| 2026-12-22 | **It gets darker each round,** from the last ember of sunset in round 1 to deep night, with moonlight so rigs stay visible. |
| 2026-12-22 | The game's own words have a **dry, rusty humour**: short, deadpan, fine for any age ("Marrow's tower has reconsidered."). Buttons, prices, and warnings stay plain and clear. |
| 2026-12-22 | **Maps are much bigger** than in the first pictures, players move more, and there is a small amount of exploring before they find each other. |
| 2026-12-22 | After trying the physics on a phone: it feels pretty good. **Hopping must be limited** (it was unlimited and far too strong); **rotation must be controllable** as well as direction; movement needs a stick; every weapon can be aimed. |
| 2026-12-22 | **Tilt must be strong:** enough to lean one of the big rigs nearly all the way over. Its main use is against rolling down hills and stopping too quickly, and to get up after a fall. |
| 2026-12-23 | After playing 0.1.4: the edges close in more slowly, **one or two more rounds** until the last area. |
| 2026-12-23 | **Hop and Brace have rows of their own** on the timeline, apart from Move. |
| 2026-12-23 | **Rehearsing happens on the timeline:** a play button there, fast forward, and a playhead to drag, so one sees where the rig will be at any second. |
| 2026-12-23 | **Eject is a button during the battle,** not part of the plan, and an ejected Core is **steered live** by its player. |
| 2026-12-23 | Working on the timeline never moves or zooms the picture the player has set. |
| 2026-12-23 | **Teams:** several people can play together against another team. |
| 2026-12-23 | Hopping needs another way of being set than angle, power, and spin. |
| 2026-12-23 | **Live rounds** as a choice in the lobby beside planned rounds: the player moves and fires by button presses, and the planning phase is only for building. |
| 2026-12-23 | **Live rounds are the default,** and the choice stands first in the lobby. Move with the keyboard or a stick on the screen, aim with the mouse (direction and power, not the place where the shell lands), fire with a key. |
| 2026-12-23 | **Longer beams.** Much greater lengths; the price grows exponentially with the length and stands at the cursor; long beams are weaker, which is the player's choice. A beam can be attached anywhere on another one, and a joint appears. The rig can be lifted off the ground while building. |
| 2026-12-23 | **Shots hurt team-mates.** Damage in live rounds is good so far; the owner goes on testing. |
| 2026-12-23 | **Getting level again** is a device the player chooses, each with trade-offs, and one button: "level with the ground". |
| 2026-12-23 | **Small shell holes must not stop a rig.** Bigger wheels, tracks, and upgrades for speed and traction are the way across bigger ones. |
| 2026-12-24 | **Jump fuel comes back** during a battle. The plain hop keeps its cooldown. **Fuel tanks** are parts: every battle starts with more fuel; with enough of them a rig can fly for the whole battle. |
| 2026-12-24 | **Flying:** with thrusters there is no hop and no cooldown. W burns them for as long as it is held. They always point down on the rig, and Q and E angle the rig in the air to steer. |
| 2026-12-24 | **Side jets** stay a choice for the whole rig (not parts to place). They use a little fuel while they work and turn even large rigs well. |
| 2026-12-24 | **A destroyed fuel tank explodes,** stronger the fuller it is, but cannot kill a healthy Core by itself. |
| 2026-12-24 | **Planned rounds are moved by clicking** the places to go to, several in a row with waits. The game works out how to get there. The rows Move, Hop, and Balance leave the timeline; shots and Brace stay. |
| 2026-12-24 | First full test on the owner's phone (Android, Chrome). Faults found are fixed and released; changes to how the game plays go to the owner first. |
| 2026-12-26 | **No limit on what a Core can lose in a battle.** The more it has lost in this battle, the less the next damage takes, but it always takes some. The same in every round: nobody is easier to hurt only because it is later. (Replaces the seal of rounds 1 and 2 and the shutters.) |
| 2026-12-26 | **All weapons fire by default,** and holding Fire goes on firing them all as they load. |
| 2026-12-26 | **Rigs right themselves** beyond about 45 degrees. On by default, with a button to switch it off. |
| 2026-12-26 | **The relay for online play is Metered** (free, no payment method on file), the same in all of the owner's games; the older ones are the spare. A service that can cost money is not wanted. |
| 2026-12-28 | **Campaign for one player:** 30 missions in 3 sections of 10, each distinct and harder than those before; new skills, flying above all, come in gradually. Most missions have several solutions. All of it is played live, by hand. |
| 2026-12-28 | **Every mission starts fresh** with its own money, parts, and rig. The player can save designs and load them wherever money and parts allow it. |
| 2026-12-28 | **Four cogs for each mission:** one for winning, three for challenges (fetching, shooting, time, money). They add up over several tries. Section 2 needs 25 of the 40 cogs of section 1, section 3 needs 25 of section 2. The next two unfinished missions are always open. |
| 2026-12-28 | **A mission explains next to nothing:** a suggestive title is the direction ("Leap of Faith", "Cerberus", "The Best Defense is Defense"). The first missions can be won at the first try; later ones may take 3 or 4 before one knows how. |
| 2026-12-28 | Where a kind of mission needs it, one brief line of instruction stands under the title: what to do, never how. |
| 2026-12-28 | Missions are tested by players who do not know the solution and have human hands (slow reactions, unsteady aim, two directions, and one fire button): two for each mission, and two new ones after changes. |
| 2026-12-28 | Progress is kept in the browser and can be saved to a file and loaded from it. |
| 2026-12-28 | **The aiming ring on a phone fires, too,** when it is pulled right to its rim, everywhere in the game. A switch on the screen turns that on and off during play. |
| 2026-12-22 | First push as soon as there is something to see, so the owner can set up Pages. Later pushes wait for the owner. |
| 2026-12-29 | **After the owner played the first ten missions (37 of 40 cogs):** the difficulty of section 1 is good, and it teaches a fair bit. After a try, and in the middle of one, there are two ways on: change the rig, or drive the same rig again without the building screen. A button beside Mirror builds the first rig again. The first look at the map has to run smoothly and stay long enough to be read. |
| 2026-12-29 | **Section 2 of the campaign is made harder,** and Don't Look Down (mission 29) has to be beatable on a phone with normal reactions. Section 1 stays as it is. |
| 2026-12-29 | **The controls on a phone never move** (the owner: wandering pads "don't look correct"). The driving stick stays in its place, and every button keeps the width of the longest words it can show. |
| 2026-12-29 | **A Core that is out can get away from anything** (the owner: "being trapped by another player's rig is not serving that"). It jumps about three times as high and far, again the moment it lands, rolls faster than any wheel, and passes through every rig and all wreckage without touching them. It stays as breakable as it was. |
| 2026-12-29 | (Because of that:) a mission of the kind "hold out" asks for the Core in its cradle, as "reach the flag" does: it is lost three seconds after the Core came out. Else throwing it out and hopping away won The Best Defense is Defense in 60% of the tries, for nothing. |
| 2026-12-29 | **Accounts, if a player wants one:** sign in with Google or GitHub and find campaign progress, last builds, saved rigs, and the name on every device. An unfinished solo match and all settings stay on their device. The game works as before without an account. How: `docs/accounts.md`. |
| 2026-12-29 | **Firebase keeps the accounts,** on its free plan without a payment method: at its limit it stops until the next day instead of costing money. **Never link a billing account to that project.** Its library is the second runtime dependency (approved by the owner), downloaded only by players who use sign-in. Facebook and Microsoft can follow if players ask; Apple would cost a yearly fee. |
| 2026-12-29 | **The campaign offers to sign in** as long as the progress goes into no account, and makes two things obvious: it is not required, and without it the progress is not guaranteed to be saved. |
| 2026-12-29 | **The account sits in the corner of the menu,** not beside the volume: "Sign in", and then a round profile button. The profile has the player's name to change, the cogs of each section, and signing out. |
| 2026-12-29 | **The name is asked for in the lobby,** not in the menu: only other players ever see it. Beside its field one can sign in instead. Nothing waits for a name: without one a player is "Player" with a number of their device. |
| 2026-12-29 | **The README shows real play,** no concept pictures. Each release says there what players notice, in a sentence and a few points; the releases of older versions (0.1, 0.0) are folded away. |
| 2026-12-30 | **Wheels that wedge at a rim and crumbs that hang in the air get fixed,** although missions were built around them: bot matches and all missions are measured before and after, and missions that got worse are repaired. A fix that harms the balance is taken out again. |
| 2026-12-30 | **Section 3 of the campaign stays hard:** the best known solution of Glass Cannon and Look Out Below wins about 45 to 50% of the tool's tries (average hands), not the 60% asked of other missions. The two cogs of Things That Go Bump come in at least 20%. |
| 2026-12-30 | (By measurement, as the owner asked:) **Thread the Needle comes directly before Glass Cannon.** Its best solution wins 81%, that of Glass Cannon 44 to 45%. Look Out Below stays after Glass Cannon, which teaches the Overcharge it needs. |
| 2026-12-30 | (Maintainer, after blind players missed it:) on a phone **Overcharge stands at the edge above "Rim fires"**, not at the end of the row behind all the guns, where no finger could get while another one aimed. If the Core is too weak for it (19% or less), the button says so instead of "Used up". |
| 2026-12-31 | **Balancing is one button.** Level and Auto become one switch, "Auto": it balances the rig all the time, in missions and matches, and is on when a mission starts. In the air it holds the rig upright, on the ground at the angle of the ground under it, and between the two it turns gradually, so that a rig does not come down on one wheel. (Replaces "Rigs right themselves beyond 45 degrees" and the Level button of 2026-12-23.) |
| 2026-12-31 | **The host chooses the payout** (a multiplier for what the rounds pay) **and the gravity** in the lobby. (By the maintainer, as asked:) the gravities are normal, low (half), heavy (one and a half), fickle (another one every round), and fading (from 1.3 down to 0.4); the payouts 0.5, 1, 1.5, 2, and 3 times. |
| 2026-12-31 | **Public rooms** that strangers can join, beside the rooms with a code, which stay as they are (typed chat, near relay). In a public room all traffic goes through the relay with the larger allowance (ExpressTURN) and never directly, so nobody learns the internet address of a stranger. |
| 2026-12-31 | **In a public room nobody can type:** players choose from fixed phrases and a few emoji. They appear under their own names. |
| 2026-12-31 | **Online, what a player does shows at once,** also for guests, and is taken back if the host does not take it ("client-side prediction"). The host's order stays the only one that counts. It was tried on both relays: from the key to the picture about 10 ms instead of 0.4 s (near) and 0.7 s (far). |
| 2026-12-31 | (Maintainer:) only the own rig, its guns, and its Core run ahead. Hits, damage, holes, and everybody else are shown when the host has confirmed them: nobody sees a hit that is taken back. So opponents are still seen as late as before. |
| 2027-01-01 | **Settings are a part of the menu, and follow the account** (replaces "all settings stay on their device" of 2026-12-29): volumes by kind of sound, keys, buttons of a controller, and place and size of the buttons on a phone. (Maintainer:) each of the four parts counts by itself, the newer one wins; mute, full screen, and the first hints stay on the device. |
| 2027-01-01 | **No music for now.** There are sliders only for the sounds that exist. One for music comes with the music. |
| 2027-01-01 | **Controllers work for everything:** directly in a battle, and as a pointer in the menus and while building. |
| 2027-01-01 | **A mission waits for its player's first move:** neither the clock nor anybody else in it starts before. (Maintainer:) driving, hopping, firing, choosing a gun, and every other button count; moving the mouse, aiming, and zooming do not, so one can aim in peace. |
| 2027-01-01 | **The start menu is Single Player, Multiplayer, Settings.** The ways to play with others are inside Multiplayer. |
| 2027-01-01 | **Rude words in the names of players are replaced by cute ones, in public rooms only** (bunny, cupcake ...). How: `docs/public-rooms.md`. |
| 2027-01-01 | The public rooms page says nothing of the relay any more; the link to the privacy page stays. |
| 2027-01-01 | **Behind the start menu stand drawn moments of battles** instead of the sky: hits from real matches of bots, close by. **The game's own picture stays as it is** (the owner, after a first set that was redrawn in ink: "the actual images, but with overlays of 2D elements"); only blast, smoke, the way of the shell, sparks, and scrap are drawn over it. Three to five at a time on a desktop, one or two on a phone; each moves slowly, and every few seconds one changes. (Maintainer:) they are made by a tool, so more or others are cheap: `node tools/menuart.mjs`. Lobby and campaign keep the calm sky. |
| 2027-01-01 | **Statistics of the player,** shown after a round and at the end of a match. **How much the game is played is counted for everybody, without names,** as sums for each day; players can switch it off. Also missions played and completed, and cogs collected (each the first time a player gets it). The totals of players with an account are kept for a leader board that may come later. How, and what the owner has to do once: `docs/statistics.md`. |
| 2027-01-01 | **Menus hold the game** in missions and in matches against bots, and in a battle the menu button is a pause button. Nothing tells players any more that a mission waits for their first move; it still does. |
| 2027-01-01 | **Landscape only.** The installed app is fixed to it; in a browser a phone held upright gets a cover that asks to turn it, with a button that turns the screen where the browser allows that. Nothing is made or tested for upright phones any more. |
| 2027-01-01 | **Fifteen missions a section, and one or two cogs in most of them that take several tries and another rig.** Two or three cogs stay as easy as before. In section 1 only a few missions get harder, from section 2 on all of them. Some of the new missions are larger and lead up and down. |
| 2027-01-01 | **Sections open with 38 of the 60 cogs of the one before,** also for players who were further already. (Maintainer: the same share as 25 of 40.) **A cog whose challenge has become harder has to be earned again.** |
| 2027-01-01 | The campaign shows its sections first, with the cogs and the completed missions of each. |
| 2027-01-01 | **Buttons on the glass can be removed,** and brought back where they are arranged. |
| 2027-01-01 | **One record for each visit, without any id** (version, kind of device, time played, missions, speed, how long ago the first visit was), beside the sums of the day. Players can report a problem, with a picture of the game only if they want. Only the maker reads both. `docs/statistics.md`. |
| 2027-01-01 | **A fourth section of the campaign,** fifteen missions that are harder than the others and about engineering: the right rig for the task, also uncommon ones, is what wins. |
| 2027-01-01 | **Two more maps** for matches. |
| 2027-01-01 | **Several players in one login:** up to six profiles on a device and in an account, each with a name, progress, rigs, statistics, and settings of their own, so that a child can play on a parent's phone. (Maintainer:) no password between them; changing over is in the corner of the start menu. |
| 2027-01-01 | **The Oxford comma everywhere,** in the documentation and in the game. |

## 2. The game

### 2.1 A match
2 to 8 seats, people or bots. A round has two parts:

1. **Planning.** Everyone builds and plans in secret at the same time. "Ready" ends it early.
   Wind and the next safe area are shown to all.
2. **Combat, 20 seconds.** All plans run at once. Nobody steers a rig. Only the Core is live: its player can
   eject it at any moment, and steers it by hand once it is out of its cradle. It ends early when nothing is
   moving and no order is left.

**Live rounds** are the default, planned ones the other choice in the lobby. The first part is then only for building, and in the
battle, which lasts longer, everybody drives, hops, aims, and fires by hand. The same rules hold in both (reload, jump
fuel, arcs). Bots fight live too; the host's browser thinks for them.

**Teams.** Everyone for themselves, or two teams of any size. A team starts on the same side of the map, sees what
any of its members sees, and wins when the other team has no Core left. Shots hurt team-mates too, but earn nothing.

Then the crews clean up. What is no longer connected to a Core is lost (its owner gets a little
salvage money). Each rig is **jacked upright** where its Core came to rest, in the shape it was
designed in, minus whatever broke. This one rule keeps building on the grid easy after a crash,
means a rig is never upside down or stuck in a hole, and keeps the saved state small. Damage stays
until it is mended.

Aim: 5 to 8 rounds, 10 to 20 minutes.

### 2.2 Building
- A rig is **beams between joints**, on a fine grid (10 units; the Core's cradle is 40 wide). A
  beam goes from a joint to any grid point within the material's reach, at any angle. It may also start or end on another
  beam (exactly on a grid point, or up to half a step beside it): that beam becomes two, with a joint.
- **Length is a choice.** Up to its sound length a beam has its full strength at a price that grows in step with the length. Beyond
  it, up to three times as far, the price grows exponentially (about six times as much per unit at the end), and what it carries when squeezed
  falls with the square of the length. A brace in the middle makes it strong again. The price stands at the hand while a beam is pulled.
- The rig can be **lifted** off the ground in the build screen (a view only) and built down to 260 units below the Core.
  If there is no room for what was built, the rig is set down elsewhere, up to about 350 units to the side, and the price box says so.
- **Mirror** builds both sides at once. It never sells or replaces a different part on the other side, except a wheel for a wheel.
- Structure and armour are the same thing, so nothing limits the shape: a beam holds, protects, and
  weighs something. What it does best depends on the material:

| Material | Sound length | Character |
|---|---|---|
| Timber | medium | Light, cheap, weak. Splinters. |
| Steel | long | Strong both ways, heavy, dearer. |
| Stone | short | Very strong when squeezed, weak when pulled. Heavy, cheap, shatters under explosives. |
| Cable | very long | Holds only when pulled. Almost no weight, hard to hit. |
| Plate | short | Armour: soaks up hits, poor as structure. |
| Reactive plate | short | Swallows one explosion, then it is spent. |

- Joints turn freely, so squares fold and triangles hold. Overloaded beams creak, crack, and snap,
  and what they carried comes down.
- **Load colours** while building, from a live test under the rig's own weight. **Rehearse** runs
  the player's own plan alone on the real ground, so they see recoil shake a tower down before it
  matters. It leaves out everybody else, which is where the surprises come from.
- Parts bolt onto joints: wheels, thrusters, weapons, defences. The Core's cradle has a weak drive
  and jump jets of its own, so a rig that lost everything can still move.
- Every player starts with the same small working rig and the money to change it.

**Wheels.** Three sizes and tracks: a wheel is cheap and small; a big wheel crosses more; a giant wheel nearly everything, but it is
dear and a large target; a track climbs best and is slow. Engine (speed, pull) and tread (grip, climbing) have three steps each for the
whole rig and stay with the Core. No single small hole may hold up even the first rig for longer than about a second.

**Balance.** One button, "Auto" (G), on by default; every mission begins with it on. It balances the rig all the time: upright high in the air, at the angle of the ground on it, and in the last
0.7 seconds before touching down it turns from one to the other, so that a rig comes down on all its wheels. The ground's angle is the one at which the rig's own two feet stand. A rig that drives is
free near that angle, or the balancing would hold a wheel in the air; one that hangs half over an edge tips as its weight wants. What the player does by hand (Q, E) goes first.
The device chosen while building makes the difference: the gyro is free, but slow in the air for large rigs; side jets right and lean even the largest at once, for a little fuel; push-off legs have a button of their own (T) that
lifts the rig out of a hole (no fuel, only from the ground, heavy, 5 s to load). In a live battle guns swing over to the side that is aimed at.

**Fuel.** A rig holds 160, and 120 more for every **fuel tank**. Every battle starts full. Fuel comes back (8 a second) once neither hop
nor thruster has used any for a second. A destroyed tank explodes by how much was in it; all tanks together take at most 30% of a Core in one battle.

**Moving.** A rig without enough thrusters **hops**: it costs its power in fuel (a full hop 100), needs firm ground and 2 seconds from one hop to the next. A
live hop asked for a moment too soon is kept for half a second.

**Flying.** A rig flies if its thrusters lift at least 1.15 times its weight (240 each). It then burns them for as long as wanted (18 fuel a second each)
and has no hop. Thrusters push toward the top of the rig, each at its own joint, so a lopsided rig leans. In the air every rig can be angled (Q, E); let go,
it comes upright. Large rigs pay for it: tanks and thrusters are heavy, so size remains a trade-off.

**Planned rounds** are moved by clicking up to 8 places, each with a wait. The game finds the way (drive, drop, hop, fly), tries it out alone on the real
ground, and shows the route, the times of arrival, what breaks on the way, and why a place cannot be reached.

### 2.3 Weapons and what they do to the ground

| Weapon | From round | In the air | To the ground |
|---|---|---|---|
| Cannon | 1 | Arc, medium | Round crater |
| Scattergun | 1 | Short cone of pellets | Pits and scuffs |
| Mortar | 2 | High arc, over walls | Wide crater; brings down thin bridges |
| Drill shell | 3 | Arc, then bores in and goes off deep | Narrow shaft and a chamber: undermines whatever stands above |
| Cluster shell | 3 | Splits above the target | A row of small craters |
| EMP shell | 3 | Arc | None; switches off defences and weapons for some seconds |
| Railgun | 4 | Straight line, enormous recoil | Thin slot straight through a ridge |
| Howitzer | 5 | Very far, inaccurate | Huge crater |

Defence: flak gun (shoots down shells), dome (shield toward one side), repair bay (mends beams
nearby between rounds).

### 2.4 Maps
Tall and in **several levels**: ground at the bottom, ledges, caves, overhangs, floating slabs,
natural and riveted bridges between them. Rigs start on different levels. All of it can be
destroyed, except a few anchored bits that keep a map playable. What is cut loose from everything
falls. Falling off the bottom, or into deep water, destroys the Core.

Maps are much larger than the screen (about 12000 x 2800 units for 8 players, 5000 wide for 2; a wheeled
rig drives about 1800 units in one combat). It is dark: everyone sees the ground, but another rig only
within sight range (about 1000 units) or, up to two and a half times as far, when it gives itself away by
firing, hopping, or being hit. From farther away one only learns the direction and roughly how far ("shots
from the east, far away"). A marker shows where a rig was last seen. In sudden death everyone sees everyone.

Each map says how it shrinks:

- **Storm:** a wall of rust closes in from both sides. Beams outside it corrode, then the Core does.
- **Crumble:** the outer ground breaks off and falls, round after round.
- **Flood:** the water rises and drives everyone to the upper levels in the middle.
- **Slow storm:** a large open map (Long Gorge) where the storm closes slowly, from the ends of the gorge to the open canyon beside the pillar.

The six maps: Terraces (storm), The Shelf (crumble), Drowned Quarry (flood), Long Gorge (slow storm), and since 0.2.05:
- **Hanging Yard** (crumble, 11300 x 2760): six towers of open storeys hang over nothing, joined by bridges that climb one storey inward. The outer towers fall first; the last fight is on an arch in the well between the middle two. The map for wheels and hops.
- **Hollow Flats** (flood, 10600 x 2900): nearly level land on a thin crust over three caverns, and one hill. The water fills the caverns first; at the end only the hilltop and one island are dry.

Bot matches on the two (medium bots, 2 / 4 / 8 players): median 5 to 8 rounds live and 6 to 11 planned, nobody out in rounds 1 and 2. No start wins more than 23% of the live matches with 8 players on Hollow Flats, and about the same on Hanging Yard (samples of 48 to 108; Long Gorge has 30%). Bots look for the others at the hill of Hollow Flats, which is not halfway between its borders (`MapDef.middle`). Weak point: planned matches of 4 against 4 on Hollow Flats, which the east wins 17 of 24; curing it means redrawing the dip before the hill.
The edge never moves faster than a wheeled rig can drive.

The next safe area is drawn during planning, so being caught is a mistake and not bad luck. A
nice side effect: with 8 players the middle gets crossfire from both sides, while the edges get
the ruin first.

The light is the blue hour just after sunset. Explosions, muzzle flashes, and fresh craters light up the
ground around them. The mockup's weak point has to be solved in the game: rigs must stay easy to see
and tell apart in the wide view (thicker beams when zoomed out, stronger rims, team lamps).

### 2.5 Money: more every round
- Income **rises every round** (start 600, then 300, 380, 460 ... in round 2, 3, 4 ...), so rigs
  grow. Extra for damage done, a little salvage for own losses.
- Rubber band, gentler than in the specification: an upkeep share for the heaviest rigs and up to
  +35% for a player with almost nothing left. It may slow a leader's growth, never reverse it.
- Unspent money carries over up to two rounds' income.
- **The host's payout** multiplies the income, the pay for damage and its limit, crates, and with the income the extra for small rigs, the upkeep, and the savings limit. It does not multiply the starting money, the extra
  for a poor start, scrap, or what is sold. Missions always pay as usual.
- **Gravity** (`GRAVITIES` in `constants.ts`) changes only what pulls: beams, engines, jets, and thrusters stay as strong as they are. So low gravity means long hops and cheap flight, heavy gravity means that structure counts.

### 2.6 No early knock-outs
Four things together, none of which looks at the number of the round when a Core is hit:
1. Rigs start far apart and usually on different levels.
2. Heavy weapons only appear from round 3 on.
3. **The more a Core has lost in one battle, the less the next hit takes,** but it always takes something that can be seen. The same curve in every
   round, live and planned, for any number of players (`damageCore` in `src/sim/physics.ts`). A single hit takes at most about a quarter.
4. The starting rig already protects its Core properly.

What still kills early is a massive mistake: driving into the abyss, or stripping the Core bare in front of several guns that keep hitting it.

**Measured target:** in 500 matches of competent bots, fewer than 3% have a knock-out in round 1
or 2, and the median match lasts 5 to 8 rounds.

### 2.7 The Core
When its cradle breaks it rolls free, tough no longer. From then on its player steers it live, and it is made for getting away: it rolls
faster than any wheel, climbs steep slopes, and jumps high and far, again as soon as it has landed (held, the button jumps at every landing), but never
in the air. Rigs and wreckage are not there for it, nor it for them: it rolls through, nobody can trap or ram it, and it moves nobody. Ground, girders, the ruin,
water, mines, shells, and blasts count as before. Until the player takes over (and for bots) it rolls to safety by itself. A button ejects it on purpose. A bare Core that survives the round gets the full rubber-band money and a new cradle.
Overcharge (a one-off beam from the Core itself) is powerful and damages the Core.

Draw at the end: more Core left, then more rig left, then more damage dealt.

### 2.8 The campaign
Sixty missions for one player, in four sections of fifteen; the rules and the code are in `docs/campaign.md`, how to play and test them without the page in `docs/playtesting.md`.
- A mission is one live battle with a world, a shop, and a goal of its own (reach, destroy, survive, bring, escort), tried as often as one likes.
- **Skills in order:** section 1 building, hopping, climbing, shooting, defence; section 2 leaps, first flight, moving foes, mines, water, a friend, digging, fuel;
  section 3 everything together. No thrusters in any shop of section 1.
- **Hard cogs** (since 0.2.05). Two or three cogs of a mission come nearly by themselves, one or two take about 5 to 15 tries in all and another rig. Two kinds: a "curve" depends on the hands, and the best known rig gets it in 20 to 45% of the tries (section 3: 15 to 35%); a "rig cog" is
  0% with the obvious rigs and near 100% with the right one, so what is hard is to find it. Section 4 has mostly the second kind. Time and money that only need driving are always of the second kind: the same line takes the same time.
- **The bare cradle on two wheels** is free and strong. It must not take a hard cog, and in section 4 it wins nothing (`bring`, ballast, heights, and widths keep it out).
- Two challenges were added for this: `spare` (glass lamps that have to stay whole) and `whole` (no beam and no part lost before the win).
- **What was learned about missions** (three rounds of blind players, `node tools/playmission.mjs table`):
  - Title, signs, and picture were enough: nearly every goal was guessed right before the first try. One line of instruction only where the goal is of a new kind.
  - Missions that were only fair became good when something in the world could give way: a pillar, a roof, a tongue of earth, a fence on a thin foot.
  - What spoils one: standing still and firing the same shot, a wait for fuel (`refuel`), a sharp edge that hooks the wheels, crumbs of dirt that hold a rig, a way that ends in
    waiting for the clock, a cog that needs one exact hop, and a foe that never matters.
  - Moving a mission changes only the list `MISSIONS`, never an id: progress is saved under it.

## 3. How it is built
`docs/architecture.md` has the contract; `src/sim/types.ts` the data.

- **Only plans and live acts of a Core travel.** An act (eject, steer, jump) gets a tick from the host, and every
  browser applies it at that tick; the pictures run a moment behind the host's clock so that it arrives in time.
- **Plans.** Clients send a plan to the host. When all are in, the host sends all of
  them to everyone, and each browser runs the same simulation. Afterwards the results are compared
  by a hash; a browser that differs takes the host's state.
- **Physics of our own:** joints are point masses, beams are stiff links solved in many small steps
  per tick. This gives the load on each beam, which is what building is about, and it is exact on
  every browser. A physics library would give neither.
- **Ground:** a grid of 2-unit cells, rebuilt from map, seed, and the list of holes.
- **Dropped players:** as in the owner's last game. Their seat is held, a bot takes over after a
  grace time, they can come back at any moment (the battle is caught up at high speed), and if the
  host vanishes another player's browser takes over the room.

## 4. Build order

| # | Milestone | Done when |
|---|---|---|
| 0 | Repository, licence, plan, build, and publishing set-up | Checks pass. **Done 2026-12-22.** |
| 1 | Look: mockups for the owner to choose from | **Done 2026-12-22.** |
| 2 | Physics core: beams, breaking, ground, holes, contact, hashing. **Done 2026-12-22.** On the owner's phone about 3 ms per tick, worst 13.9 ms in a pile of big rigs (16 ms available) | Tests; 8 large rigs in real time on a phone; same hash in different engines |
| 3 | Sandbox: build, rehearse, and shoot at a dummy, rough drawing | **The owner has built something and enjoyed breaking it.** First check of the idea. The physics test page was tried on 2026-12-22: "feels pretty good" |
| 4 | Online: lobby, chat, dropped players, host hand-over | Tests over the in-memory link; two real devices play a round. **Built 2026-12-22 on stand-in rules; two real devices still to do** |
| 5 | The rules: rounds, money, all weapons, first three maps, shrinking | A whole match runs without the page  **Done 2026-12-22** |
| 6 | Bots and bulk matches | Targets of 2.6 measured and met. **Done 2026-12-23,** numbers below |
| 7 | The chosen look, planning screen, timeline, on desktop and phone | Every control checked with mouse and touch  **Done 2026-12-22** |
| 8 | **0.1.0, first playable:** solo against bots and online. **Published 2026-12-23** | The owner plays it with friends |
| 9 | Sound, more maps, balance, install, and offline play | |
| 10 | **0.1.5:** live rounds, teams, rehearsal on the timeline, hops by dragging, a Core steered by hand | **Done 2026-12-23:** live rounds lead |
| 11 | **0.1.6:** live by default with new controls, wheels, tracks and tuning, getting level, longer beams, joints anywhere, lifting | **Published 2026-12-24.** The owner no longer gets stuck in small holes and finds building fun |
| 12 | **0.2.0:** a campaign of thirty missions, designs, progress in a file; the aiming ring fires | Final version of every mission played blind by at least two players and won on the page with mouse and touch (`tools/playpage.mjs`), all checks pass. **Published 2026-12-29,** after the owner had played the first ten missions |

2 and 4 do not depend on each other and run at the same time.

### Balance as measured on 2026-12-23 (144 matches of Medium bots; `tools/match.mjs`)
- Knocked out in rounds 1 and 2: in 0.7% of matches (one, by 14 to 17 hits from close by). Median length 8 rounds;
  with 8 players Terraces 8, Long Gorge 8, Quarry 7, The Shelf 7.
- Knocked out by a shot: 59%, the rest by the ruin and falls. The cannon deals 33% of all damage.
- A Core above 80% that is gone in the same round: 12% of knock-outs (49% at first).
- Exploring: 2 players see each other first in round 2 or 3 in 85% of matches; with 4 players one knows 1, 2, 2 others
  after rounds 1, 2, 4; with 8 players 2 after round 1.
- Wins by start, 80 matches of 8 on each map (a fair share is 10): Quarry 7 4 23 2 23 7 6 7, The Shelf 3 4 10 11 16 5 28 3,
  Long Gorge 5 24 5 10 12 5 6 13, Terraces 21 5 6 6 8 7 21 6. Poorer starts get extra money, shown to all; it does
  not count toward the savings limit until the end of round 3.
- Hard beats Medium 80 to 40, Medium beats Easy 93 to 27 (measured before the exploring).
- Beams per rig in rounds 1 to 8: 26, 33, 41, 45, 55, 61, 70, 85 (the same).
- Known weak points: some starts still win two to three times their share (The Shelf 7, Long Gorge 2, Quarry 3 and 5);
  the Quarry's hall start has no clear road out.

### Balance as measured for 0.1.5 (Medium bots; the numbers above are from 0.1.3)
| | Matches | Median rounds (10% to 90%) | Knocked out in rounds 1 and 2 |
|---|---|---|---|
| Planned, 0.1.4 | 360 | 8 (6 to 10) | 0% |
| Planned, slower edges | 360 | 9 (5 to 10) | 0% |
| Planned, slower edges and the larger tank | 360 | 8 (5 to 10) | 0% |
| Teams 2 v 2 and 4 v 4, planned (before the larger tank) | 60 each | 8 and 9 | 0% |
| Live | 132 | 8 (4 to 13) | 0% |
| Live teams (before the larger tank) | 48 | 7 (4 to 12) | 0% |

- A live battle lasts 40 seconds and shells do 0.6 of their damage; a Core that has lost 65% in one battle (35% up to round 3)
  takes no more shell damage until the next. Without that, 45% of live matches had a knock-out in the first two rounds.
- Larger tank (100 to 160): 8.4% of bot plans have two hops (1.8% before), 0.6% three. Knocked out by shots 74%, ruin 15%, falls 11%.
- Team sides: on a mirrored flat map west and east win equally often (planned 464 to 436 in 900, live 519 to 481 in 1000); on the
  real maps the halves are uneven. Every player of the weaker half gets extra money (`MapDef.teams`). Afterwards west to east 111 to 129
  planned and 111 to 129 live (240 each).
- Known weak points: live 4 v 4 on Long Gorge with bots, west to east 4 to 26: bots from the westernmost starts get stuck at a shaft and a
  steep step. More money did not cure it; the driving of the live bots has to get better. Two players on Terraces and The
  Shelf, planned: the eastern start still wins about 60%.
- Everybody sees everybody from round 10; sudden death begins in round 12; round 17 is the last.
- A loose Core rolls 220 units a second on the flat (wheels 140 to 160; 130 before 0.2.0) and is at it in 0.4 s, climbs up to about 60 degrees (45 to 50 before), jumps 211 high
  and 423 far at 45 degrees (73 and 149 before, every 1.5 s) and as often as it lands. Eject throws it 257 high, whatever its rig was doing (94 before).

### Balance as measured for 0.1.6 (Medium bots)
| | Matches | Median rounds | Knocked out in rounds 1 and 2 |
|---|---|---|---|
| Live, 2 / 4 / 8 players | 240 | 6 / 7 / 8 | 0% |
| Planned, 2 / 4 / 8 players | 180 | 6 / 9 / 10 | 0% |
| Live teams, 2 v 2 / 4 v 4 | 160 each | 6 / 7 | 0% |
| Planned teams, 2 v 2 / 4 v 4 | 160 / 120 | 8 / 10 | 0% |

- Hard beats Medium 48 to 32 live and 61 to 19 planned; Medium beats Easy 63 to 17 and 57 to 22.
- The live bots drive and shoot better, which made live matches shorter (median 6 instead of 8). So a Core loses less in one live battle
  before it is sealed (see 2.6). The damage of a shell is as before.
- Small shell holes (`tools/holes.mjs`, first rig, no upgrades): 99% across, 95% in under a second; before 81% and 58%.
- Long Gorge, live 4 v 4, west to east: 21 to 19 (was 2 to 22 in the same measurement).
- Known weak points: Quarry, live 4 v 4, the east wins about twice as often; money does not cure it, other starts would. A tall rig set level by jets
  or legs falls again on a slope: legs that stay out as a prop until the rig drives would help.

### Balance as measured for 0.1.7 (Medium bots, one live seat in five flies)
| | Matches | Median rounds | Knocked out in rounds 1 and 2 |
|---|---|---|---|
| Live, 2 / 4 / 8 players | 96 | 6 / 7 / 8 | 0% |
| Planned, 2 / 4 / 8 players | 60 | 5 / 9 / 10 | 0% |
| Live teams, 2 v 2 / 4 v 4 | 40 | 8 / 8 | 0% |

- Fliers win 1.16 times their share (340 live matches): flying is good, not the only thing to do. If people get more out of it, the smallest cure is a dearer tank
  or less fuel per tank.
- Easy against Medium, live: 62 of 320, as in 0.1.6. The free gyro had made Medium steadier; Easy aims a little better since.
- Routes (`tools/routes.mjs`): 98 to 99% of the places offered are reached by the first, the tall, and the flying rig, 88% by grown bot rigs; none tips over.
- Known weak points: planned duels are short (median 5; 6 before), about half of it unexplained. Quarry, live with 8 players: the starts 3810 and 5890
  won about half of all matches with the higher spire; other places for them would help. (Side jets without fuel do not hold a rig on the ground: since 0.1.9 only with Auto off.)

### Balance as measured for 0.1.9 (Medium bots; no limit on Core damage, auto-upright on)
| | Matches | Median rounds (0.1.8) | Knocked out in rounds 1 and 2 |
|---|---|---|---|
| Live, 2 / 4 / 8 players | 96 | 6 / 8 / 9 (6 / 8 / 8) | 0% (1.4% of 144 more with 8 players) |
| Planned, 2 / 4 / 8 players | 60 | 7 / 10 / 11 (5 / 9 / 10) | 0% (0 of 96 more with 8 players) |
| Live teams, 2 v 2 / 4 v 4 | 40 | 8 / 9 (6 / 7) | 0% |

- One direct cannon shell on a bare Core, live: 8.4% at first, 3.4% at a quarter lost, 2.1% at half, 1.5% at three quarters; planned 32.8 / 15.7 / 10.1 / 7.4%
  (`node tools/sim-core.mjs`).
- Rigs that end on their side (`tools/sim-upright.mjs`): off ledges 1.2% instead of 42%, down slopes 2.8% instead of 47 to 52%.
- The rehearsal of a plan is now the same as the battle for every seat, until the rig meets another one. Up to 0.1.8 only for the first seat.
- Known weak points: planned matches with 4 or more players are long (10 to 11). A grown rig on the Quarry was thrown up at the start of a battle, probably because it
  begins partly in the ground (old, seen once).

### The nimble Core as measured for 0.2.0 (2026-12-29, Medium bots, the same matches with the old rules and the new)
| | Matches | Median rounds, old / new | Knocked out in rounds 1 and 2 | Cores that came out alive and were destroyed in the same battle |
|---|---|---|---|---|
| Live, 2 / 4 / 8 players | 144 | 8 / 8 / 9, both | 0% / 0% | 26% / 31% |
| Planned, 2 / 4 / 8 players | 108 | 9 / 10 / 11, both | 0% / 0% | bots' Cores hardly ever come out there |

- So nothing changes where nobody steers the Core. Steered away from the nearest rig, jumping all the time, among Hard bots (72 live battles): it loses 2 / 8 / 17 points
  in a battle with 2 / 4 / 8 players instead of 11 / 20 / 41, and is lost in 10 of 72 battles (7 of them by falling) instead of 19 (all by falling).

### Wheels at a rim and falling crumbs as measured for 0.2.2 (2026-12-30, Medium bots, the same matches with the old rules and the new)

| | Before | Now |
|---|---|---|
| Live, 144 matches: median rounds (2 / 4 / 8 players) | 8 (7/9/9) | 8 (7/8/9) |
| Planned, 108 matches | 9 (7/10/10) | 10 (7/10/11) |
| Live in teams, 40 matches | 8 | 8 |
| Knocked out in round 1 or 2, all three | 0% | 0% |
| Live bots held fast, share of the time they drive (teams) | 20.1% (23.8%) | 18.0% (20.6%) |
| Held for 20 s at a bank, a gap, and a floating slab, of 320: wheel, big, giant, track | 108, 118, 121, 105 | 61, 82, 53, 70 |
| Physics per tick, mean (worst second; the limit is 3 ms) | 1.13 ms (1.4) | 1.24 ms (1.5) |

- Commands: `node tools/match.mjs 144 --live`, `108`, and `40 --live --teams --seats=4,8`.
- Planned matches of 4 and 8 players last longer than the 5 to 8 rounds aimed at, before and now.
- With auto-upright, big wheels, giant wheels, and tracks now get up vertical walls of 120 to 220 units. No mission can be won without thinking because of it (each wheel its shop sells, old rules against new).
- Tracks on the first rig of Leap of Faith (s2m01) hang in its gap more often than before; one hop back frees them.
- Small changes of the physics moved Look Out Below and Glass Cannon by 30 points and more, so they were tuned last, and each was measured with the start or a foe shifted by 1 to 3 units as well.

### The three weak missions of section 3 as measured for 0.2.2 (2026-12-30, average hands with the mouse, 200 tries; touch 60)

| | Best solution before | Now (touch) | Challenges now |
|---|---|---|---|
| Glass Cannon (s3m05) | 35% (72% after the wheels were changed) | 45% (50%) | 36 to 44% |
| Look Out Below (s3m04) | 98%, with an Overcharge nobody had tried | 54% (52%) | 27 to 48% |
| Things That Go Bump (s3m06), only the stored solution is new | 90%, both cogs 10% | 88% (93%), both cogs 72% | 49 to 72% |

- `rules.json` beside the solutions of the first two asks for 40 to 60% instead of at least 60%.
- Good hands win hardly more often than average ones there: what decides is the idea and the timing.
- In Look Out Below most tries that fail end by the clock (0:35, since 0.2.3 0:33).

### Balancing all the time, gravity, and payout as measured for 0.2.3 (2026-12-31, Medium bots)

| | Released (0.2.2) | Now |
|---|---|---|
| First rig, a wheel in the air on slopes of 12 to 45 degrees: held level / held upright / balanced | 16% / 46% | 3% |
| Off ledges, 288 rigs: end on their side; beams broken by landing | 1.0%; 3.6% | 0%; 1.7% |
| Steps the first rig climbs; big wheels | 8; 40 (7 of 8 tries) | 32; 40 (all) |
| Live, 144 matches: median rounds; share of driving time held fast | 8; 18.0% | 8; 15.9% |
| Planned, 108 matches; live in teams, 40 matches: median rounds | 10; 8 | 9; 8 |
| Knocked out in round 1 or 2, all of them | 0% | 0% |
| Physics per tick, mean | 1.10 to 1.16 ms | 1.11 to 1.12 ms |

| Live, a third each with 2, 4, and 8 players | Matches | Median rounds | Battles without a shot |
|---|---|---|---|
| Low / heavy (after the balancing was merged) | 48 each | 8 / 8 | 10% / 24% |
| Fickle / fading (with the old balancing) | 96 each | 8 / 9 | 15% / 18% |
| Payout 0.5 / 2 / 3 (with the old balancing) | 48 each | 9 / 8 / 8 | 25% / 13% / 12% |

- Nobody is knocked out in rounds 1 and 2 under any gravity or payout. Under heavy gravity players meet less often (The Shelf with 2 players above all); under low gravity flying bots win 1.7 times their share.
- All thirty missions were measured before and after. Adjusted: Leap of Faith (a larger stone: a balanced rig slipped past it without a run-up) and Special Delivery (clock 0:27 instead of 0:22, earned in 50%, before 60%),
  Look Out Below (a roofed rig won 90%: Mole 7 hits, 0:33, lamp and cog moved; best way now 53%, 60 tries, touch 57%, 30 tries; challenges 27 to 53%) and What Goes Up (Buzzard shoots every 2 s, clock 0:20; best way 85%, clock 50%).
- **Look Out Below stays sensitive:** the foe moved by 2 units or the start by 3 changes its ways by up to 23 points, and one second more on the clock lifts one of them from 47 to 73%. Measure it after every change of the physics.

## 5. Open questions
1. **Where does the aiming path start when a rig drives first and fires later?** Recommendation, and
   what is being built: from where the rig will be at that second, found by rehearsing its own plan.
2. **Are side jets and push-off legs still worth their price?** Since 2026-12-31 every rig is balanced for nothing, whatever it is fitted with. Side jets still turn large rigs much faster, legs still lift a rig out of a hole.
   Recommendation: play some rounds first; if nobody buys them, make them cheaper.
3. **How long may large rigs fly?** Small ones can stay up for a whole battle with 8 tanks, large ones for 10 to 15 seconds with the same money per weight.
   Recommendation: leave it so.
4. **Less data online.** The host says "you may run up to tick N" about twice as often as meant (`flushLive`). Only at the pulse would save about a third (an estimate), but leaves slow links
   less reserve: try it on a slow link first. The free relay carries probably 500 MB a month for all games.
5. **Live rounds:** 40 seconds and weaker shells were set by bot matches. "Good so far" (owner, 2026-12-23); more play to come.
6. **How good are the tool's hands?** The missions were tuned with hands that see late and aim unsteadily, but no person has been compared with them yet. If the owner needs clearly more or fewer
   tries than the players in `.claude/playtests/`, the hands (`tools/playmission/hands.mjs`) should be set to that first, and the missions after them.
7. (Settled in 0.2.2, numbers in section 4: wheels no longer wedge at a rim, and crumbs of fewer than 400 cells always fall.) What is left: a rig that dives nose first under the lip of a gap of
   30 to 50 units in a thin plate has to hop back once. Recommendation: leave it so.
8. **Does the campaign get harder evenly?** Tries to the first win, blind players who knew no solution (2026-12-29, two for each mission of section 2 in its new form): section 1 1.6 on average, section 2 2.5 (1.3 before it was changed), section 3 3.3.
   Within section 2 it is 1 to 2 at first and 3 to 4 at the end; Right Behind You (17) swings most: 1 and 7. Section 1 and most of section 3 were played with a tool that was a little quicker than the page (see 10). Glass Cannon and Look Out Below were changed on 2026-12-30: Glass Cannon was then won at try 1 and 5, Look Out Below at try 2 and 5 by two new players (its first new form at try 2, and not at all in 8: one shell in the shaft left too little Core for an Overcharge). (Settled: Thread the Needle comes before Glass Cannon.)
9. (Settled in 0.2.2: the guardian of the last mission stays in the picture beside the own rig while it lives, `FoeDef.inView`.)
10. (Settled.) **The test tool was a little kinder than the page.** In `playmission.mjs` an action counts at the next tick; on the page it counts 35 to 50 ms later with a mouse and 70 to 85 ms later with touch (measured 2026-12-29).
   With that delay the best solution for a challenge earns it in 71% (mouse) and 67% (touch) of 20 tries on average, not 78%. All 90 challenge cogs were earned on the page with the mouse, and 89 with touch: the clock of 0:22 in
   Don't Look Down (s3m09) came only when the hands were made 50 ms quicker. The win in Glass Cannon (s3m05) falls from 90% to 35 to 45%.
   The tool counts actions as late as the page since then (3 ticks, with `--touch` 5), and Don't Look Down is rebuilt. The three missions that were still below the limits of the tool (Glass Cannon, Look Out Below,
   Things That Go Bump) were done on 2026-12-30; numbers in section 4.
11. **Who can use up the free limits of the accounts?** The rules of the database keep every player to their own saves, but cannot count requests: one hostile player could use up a day, and nobody would sync until
   the next. It can never cost money. Recommendation: limit the project's key to the game's address in the Google console, and do more (App Check) only if it ever happens.
12. (Built in 0.2.3, `docs/public-rooms.md`: public rooms.) What is left: **is a delay of about a third of a second good enough for live battles between strangers?** (Measured: 320 to 370 ms there and back over ExpressTURN.) Since 0.2.3 the own rig answers at once all the same; what still comes late are the others, by about 0.7 s, so one has to aim further ahead of them. Recommendation: play some matches first. If not,
   planned battles could be the default there, or direct links could be allowed for players who agree to it. The list shares the free limits of Firebase with the accounts (question 11).
13. **The groove of the beam behind solid ground.** A beam (Overcharge) that strikes an anchor still cuts its groove, 180 long, into the rock behind it: seen under the floor of Look Out Below. It can only be seen, nobody gets there.
   Recommendation: end the groove at the first anchor, together with the next change of the physics, because all missions are measured again then.
14. **A leader board?** (Asked by the owner on 2027-01-01, for later.) Each browser reports about itself, so a list of shots or wins can be faked by anybody who can program. Recommendation: make it one of best times and cogs of the campaign, where a time
   can be proved: with the plan and the acts of the try, any browser can compute the mission again. Names on it are public, so players have to agree first. What it needs: `docs/statistics.md`.
15. **How do the controller's defaults feel?** They were tried with a made-up controller in a browser, never with a real one in a hand. Power is on the shoulder buttons because the right stick springs back and could not hold a half pull. Recommendation: the owner plays some battles with one and says what is in the wrong place.
16. **The balancing leans a rig that overhangs.** (Found by two builders of section 4, 2027-01-02.) `slopeUnder` in `src/sim/physics.ts` takes the ground straight below the Core as its measure. A tall rig that holds its Core over a high ledge is so leaned back, and a long one over a gap
   leaned down. The missions are laid out so that winning rigs hardly meet it. Recommendation: a foot that really stands on ground uses its own ground. That changes every battle, so it goes together with the next change of the physics, and all missions and bot matches are measured again then.
