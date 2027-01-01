# Statistics: of a player, and of the game as a whole

Two things that have nothing to do with each other: what one player has done (on the device, and in the account), and how much the game is played by everybody
(sums for each day, without names).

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

- **Nothing in it says who.** There is no name, no account and no id; the device only remembers that it has been counted today (`rrr.days`). So one person cannot be followed from
  day to day, and a player with two devices counts twice. Google sees the internet address of the request, as every server does.
- **It can be switched off** in the settings, under "Statistics" (`rrr.days.off`, on this device). What was waiting is thrown away then.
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

### Putting it in force (for the owner, by hand)
Until this is done nothing is counted, and everything else works as before.
1. Put the rules in force: [public-rooms.md](public-rooms.md), "Putting the rules in force", with the file `firestore.rules` as it is now. It contains the older rules unchanged.
2. Open `numbers.html` beside the game (https://bobbfwed.github.io/rigs-rust-and-ruin/numbers.html) and sign in. It says that this account may not read the numbers, and shows its **user number**.
3. In the Firebase console: **Firestore Database**, **Data**, **Start collection**. Collection ID `admins`, document ID: that user number. Add one field of any kind, for example `is` = `true`
   (boolean). **Save**.
4. Reload `numbers.html`: a row for each day on which somebody played. (Right after the release it says that nobody has been counted yet.)

To stop counting at once: delete the block `match /days/{day} { ... }` in the console and publish.

## A leader board, later
Nothing of it exists yet. The totals of players with an account are in their own saves already, so a later version of the game can send them on without anybody having lost anything. What it would need:
- A collection of its own, one document for each player with the name and a few numbers, readable by everybody. That makes a name and results public, so a player has to agree to it, and the privacy page has to
  say so. The word filter of public rooms (`nameFilter.ts`) is there for the names.
- **It can only ever be as honest as the players.** There is no server that sees the games; each browser reports about itself, and whoever can program can report anything. Limits in the rules catch
  only silly numbers. Fit for it are numbers that a cheat gains little by, like cogs of the campaign or best times with the plan that made them: a mission can be computed again from the plan and the acts, exactly,
  so a time could be checked by any browser. That would be the one honest kind of list.

## Checking it
`node tools/account-rules.mjs` tries the rules with the game's own request against Firebase's stand-in on this computer.
