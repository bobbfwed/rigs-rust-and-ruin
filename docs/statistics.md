# Statistics: of a player, and of the game as a whole

Two things that have nothing to do with each other: what one player has done (on the device, and in the account), and what the maker of the game learns about how it is played, without names:
sums for each day, a record of each visit, and the problems that players report.

## Of a player (`src/stats/`)
- `count.ts` reads a battle after each tick and counts for every seat: shots, hits, Cores destroyed, and so on. It never changes the battle. As every browser computes the same
  battle, every browser gets the same numbers, also for the other players.
- `desk.ts` decides what counts, and that nothing counts twice: a battle is known by its match and round, whoever reloads the page or comes back later.
- `book.ts` keeps it, `rrr.stats`: counters for each device under an id made for this alone. Several devices of one account are merged by the greater number of each device and field
  (docs/accounts.md), so the same game never counts twice there either.
- `awards.ts` has the remarks at the end of a match.

## How much is played: the sums of a day (`src/stats/days.ts`)
For the maker of the game. One document for each day, `days/2027-01-05`, by the clock of UTC, to which every device adds:

| Field | |
|---|---|
| `players` | devices on which somebody finished a battle that day |
| `fresh` | of these, for the first time ever |
| `phones` | of these, phones and tablets |
| `minutes` | in battles |
| `tries`, `missionWon` | solo missions played (every try counts), and how many of these tries completed the mission |
| `cogs` | cogs collected, each only the first time a player gets it. A player without an account who plays on two devices gets them twice |
| `solo`, `code`, `open` | matches begun against bots, in a room with a code, in a public room (each player counts) |
| `won`, `rounds` | matches won, and rounds, for each player |

- **Nothing in it says who.** There is no name, no account, and no id; the device only remembers that it has been counted today (`rrr.days`). So one person cannot be followed from
  day to day, and a player with two devices counts twice. Google sees the internet address of the request, as every server does.
- **It can be switched off** in the settings, under "Statistics" (`rrr.days.off`, on this device), together with the records of visits. What was waiting is thrown away then.
- It is one request by the plain interface of Firestore, so nobody has to download Firebase for it. At most one in ten minutes for each device, and a last one when the page is hidden.
  Only the published page counts, never a page under development (`main.ts`).
- If the rules are not in force, or the free limit is used up, the device rests for six hours and keeps what it has, for three days at most; then it is
  too late to count it. The game notices nothing.
- **It costs writes of the free plan** (20,000 a day for everything together): an hour of play takes about 6. So some 1,500 to 3,000 players a day are possible before the accounts and the public
  rooms have to wait until the next day. Long before that `DAYS_GAP_MS` should be made larger. It never costs money, as long as no billing account is linked.
- **A new field needs the rules first.** The rules refuse a message with a field they do not know, all of it. So whenever `DAY_FIELDS` grows, `firestore.rules` is published in the
  console before the game that sends it. Older versions of the game get along with the newer rules.
- **The numbers can be falsified.** Anybody can send "one more" by hand, again and again; the rules only limit how much at a time, and allow nothing but adding to the last days. They are an
  estimate for its maker, and fit for nothing else.

## A record of each visit (`src/stats/visit.ts`)
The sums say how much is played. The records say on what, how well it runs, where people stop, and whether they come back. One document for each, `visits/2027-01-05-0417`: the day on which the visit began
(UTC) and a place from 0000 to 2999, taken at random. It has two fields, `v` (the version of the format) and `data`, which is JSON text. The service would make index entries for every field
otherwise, and a new value needs no new rules this way. What may be in it stands in `VISIT_NUMBERS` and `VISIT_TEXTS`; `tidyVisit` holds to it when writing and again when reading. What is 0 or empty is left out.

| In `data` | |
|---|---|
| `app`, `hour` | the version of the game, and the hour on the clock of the device at which the visit began |
| `kind`, `model`, `sys`, `web` | `phone`, `tablet`, or `computer`; the model where the browser tells it; system and browser with the main version |
| `view`, `ratio`, `mem`, `cores` | size of the page in CSS pixels (in steps of 10, on a computer 50), pixel density, gigabytes, and processor cores. The last three are left out if an Android model is known: it says them already |
| `lang`, `inst`, `acc` | language without the country, installed as an app, signed in (not as whom) |
| `saves`, `calm`, `art` | the device asks to save data; it asks for less movement; the pictures behind the menu: 1 shown, 2 not shown, left out if the menu was never there |
| `by`, `set` | `touch`, `mouse`, `keys`, `pad`, in the order of their first use; the parts of the settings that were changed (not to what) |
| `from` | `direct`, `invite`, or the host name of another site |
| `age`, `been`, `gap` | how long ago the device first played (`first`, `1d`, `2-6d`, `1-4w`, `4w+`), which visit this is (`1`, `2-3`, `4-10`, `11-30`, `31+`), and how long after the one before |
| `min`, `build`, `battle`, `menu` | minutes in all, and where they went. Five minutes without a tap are not counted any more, in a battle thirty |
| `solo`, `code`, `open`, with `End` and `Left`; `rounds` | matches begun, finished, and left early, by kind; rounds |
| `tries`, `won`, `unwon`, `cogs` | missions: tries, tries that won, missions that stayed unfinished, new cogs |
| `map`, `last` | the missions of this visit, like `s1m03:4/1/2` (tries, wins, new cogs; a + behind it: won in an earlier visit already), and the last one played |
| `ms`, `slow`, `stalls` | milliseconds between two pictures in battles: the usual, and what only one in twenty is slower than; stops of half a second or more |
| `errs`, `err`, `fail` | errors of the program, the first one in words without addresses, and why a room could not be reached |
| `like` | "Do you like the game?": 3 yes, 2 so-so, 1 no |
| `more`, `had` | this record goes on with a visit that was told before, and how many minutes of it were |

- **When.** A visit begins with the first tap or key and is over after 30 minutes without one. Nobody knows when a page is seen for the last time, and a phone drops a hidden page without a word. So a phone or tablet
  sends the record as soon as the page is hidden, a computer after five minutes hidden or when the page is closed. Who comes back within the 30 minutes goes on with the same visit; what happens then is another record with
  `more` and `had`, at least five minutes later, and at most 8 for one visit. So most visits are one write, and lengths and numbers can still be counted right.
- **What gets lost.** The last minutes on a phone that hides the page again within five minutes of a record: they wait in `rrr.visit` and go at the next start, or never if there is none. And a record that is refused while the page closes waits
  in `rrr.visit.wait` until the next start; 77 hours after the beginning of its day it is thrown away, because the rules take it no more.
- **Nothing links two visits.** There is no id, and the steps are worked out on the device, from `rrr.visits` (first day, last day, number, seconds, finished games, and whether the question was asked). None of that is sent. With few players, a rare
  phone with a rare language can look like the same person again. That cannot be avoided if the model is to be known; the sizes, the language, and the steps are coarse for this reason.
- The switch, and when nothing is sent at all (a page under development, a browser run by a program, Global Privacy Control), are the same as for the sums.
- Several tabs of one browser: only the one that is seen counts (the lock `rrr-visit`). Several players on one device are one device here.
- **The question** comes once for each device, on the start menu, after 30 minutes of play in all and three missions or matches finished. It never comes up over a game.

## Reports of problems (`src/stats/reports.ts`)
"Report a problem" is on the start menu, in the settings, and in the menu of a running game. One document for each, `reports/2027-01-05-42`, with 100 places a day: `v`, `data` (JSON text, up to 16,000 characters), `pic`
(the picture as text, up to 160,000, only if the player turned it on), and `done`, which only the maker sets.
- In `data`: the kind, the text (10 to 1000 characters), the version, the time to the minute, what was being played (mission or map, gravity, seed, phase, round, how many players and bots, host or not), the rig or the plan
  if it has at most 4000 characters, the device as in a visit, how fast it ran, the connection, and the last four errors. The player can read all of it under "What else is sent".
- **Not in it:** names, the account, the room code, and the chat. So nobody can be answered.
- **The picture** is made on the device (`src/ui/snapshot.ts`) of the game as it was before the form covered it, at most 1280 pixels wide. Names, chat, and codes are taken out. In a room with others it is the battlefield alone, without the interface and
  without names over the rigs; in the lobby of such a room and in the list of public rooms there is none. What the player sees in the form is what is sent.
- It works with the counting switched off, because the player does it on purpose, but also only from the published page. What cannot go out waits in `rrr.reports`: three at most, 30 days at most.

## What it costs, and the most that can be stored
Anybody can write there with the public key, so the rules bound it: a fixed number of places for each day, only days from 6 hours ahead to 78 hours back, nothing ever written over, and a limit for each document.

| | places a day | most for one, about | most a day, about |
|---|---|---|---|
| `visits` | 3,000 | 5.5 kB with its index entries | 16.5 MB |
| `reports` | 100 | 180 kB | 18 MB |

- A real visit takes about 1 kB, so a thousand visits a day are about 1 MB a day, and 120 MB in 120 days. The free plan stores **1 GiB in all**. If somebody fills every place on purpose, it takes about a month until it is
  full. Then no account could save any more until something is deleted, so a look at `numbers.html` every week or two is wise.
- Filling all places of a day takes 3,100 of the 20,000 free writes. Once they are taken, real visits and reports of that day wait on the device like those without a network. Nothing else is touched.
- A taken place and rules that are not in force look the same to a device. It tries 3 places (6 for a report), then rests for six hours. The game notices nothing; only the form of a report says that it waits.
- **Nothing is deleted by itself.** `numbers.html` has a button for visits older than 120 days, and one at each report. The privacy page promises both, so please use them.
- As with the sums, all of it can be falsified.

## Reading it (`numbers.html`)
Three parts: **Days** (the sums), **Visits**, and **Reports**. Only who is in `admins` can read them.
- **Visits** of the last 7, 30, or 90 days, by version and kind of device: play time, who comes back, devices, browsers, speed by model with the slowest first, missions (tried, won, cogs, tries for each win, where people stopped), controls, answers to
  the question, and errors by version. Every record is one of the 50,000 free reads of a day. They are loaded in pages, the page says how many it has read, and after 6,000 it asks before it reads on.
- **Reports**, newest first, 30 days at a time, with the picture, by version and kind, with a mark for those that are dealt with.

## Putting it in force (for the owner, by hand)
Until this is done nothing is counted, no visit and no report arrives, and everything else works as before. If the sums are in force already, **only step 1 is needed**, for the visits and the reports.
1. Put the rules in force: [public-rooms.md](public-rooms.md), "Putting the rules in force", with the file `firestore.rules` as it is now. It contains the older rules unchanged.
2. Open `numbers.html` beside the game (https://bobbfwed.github.io/rigs-rust-and-ruin/numbers.html) and sign in. It says that this account may not read the numbers, and shows its **user number**.
3. In the Firebase console: **Firestore Database**, **Data**, **Start collection**. Collection ID `admins`, document ID: that user number. Add one field of any kind, for example `is` = `true`
   (boolean). **Save**.
4. Reload `numbers.html`: a row for each day on which somebody played. (Right after the release it says that nobody has been counted yet.)

To stop counting at once: delete the block `match /days/{day} { ... }` in the console and publish. For the visits it is `match /visits/{id} { ... }`, and for the reports `match /reports/{id} { ... }`.

## A leader board, later
Nothing of it exists yet. The totals of players with an account are in their own saves already, so a later version of the game can send them on without anybody having lost anything. What it would need:
- A collection of its own, one document for each player with the name and a few numbers, readable by everybody. That makes a name and results public, so a player has to agree to it, and the privacy page has to
  say so. The word filter of public rooms (`nameFilter.ts`) is there for the names.
- **It can only ever be as honest as the players.** There is no server that sees the games; each browser reports about itself, and whoever can program can report anything. Limits in the rules catch
  only silly numbers. Fit for it are numbers that a cheat gains little by, like cogs of the campaign or best times with the plan that made them: a mission can be computed again from the plan and the acts, exactly,
  so a time could be checked by any browser. That would be the one honest kind of list.

## Checking it
`node tools/account-rules.mjs` tries the rules with the game's own requests against Firebase's stand-in on this computer. With `--keep` the stand-in goes on running, and a page of `npm run dev` with `?account=emulator` writes there, never to the real project:
- `node tools/reports.mjs` reports problems as a player does, with a mouse and by touch, and looks at what arrived.
- `node tools/numbers.mjs` puts made-up visits and reports there, and tries the page of numbers with them.
