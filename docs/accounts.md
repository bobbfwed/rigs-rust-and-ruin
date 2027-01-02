# Accounts: the same progress on every device

A player may sign in (Google or GitHub) and then finds progress and rigs on every device. Nobody has to: without an account, and without a
network, the game is the same as before, and the device always has its own copy. The service is Firebase on its free plan: no payment method, and
at its limit it stops instead of costing money. **Never link a billing account to the project.**

The code is in `src/account/`: `ledger.ts` (what has changed here), `merge.ts` (every decision about the saves, pure), `sync.ts` (when, and what the page is told),
`firebase.ts` (the service), `memoryCloud.ts` (a stand-in for tests).

The same project holds the list of public rooms (`roomList.ts`, [public-rooms.md](public-rooms.md)). Opening one needs an account, looking and joining do not; whoever opens the list
downloads Firebase, too. The free plan is shared by both. Deleting the account also deletes the player's room in the list.

## What is synced
| Document `players/{uid}/saves/{kind}` | What is in it | When two devices differ |
|---|---|---|
| `progress` | `missions`: for each cogs, best time, least money, tries, fails | the better of both, always (as `mergeProgress`) |
| `builds` | `builds`: for each mission the last `build`, and when it was changed (`at`) | the newer one |
| `designs` | `designs`: a list of `{ at, from, design }`, or `{ at, from, gone: name }` for a deleted one | the newer version of a rig, a deletion counts as one; two different rigs of one name both stay |
| `profile`: name | the player's `name`, and `at` | the newer one |
| `profile`: settings | `settings`: for each part that was ever changed (`sound`: the volumes, `keys`, `pad`: the controller, `touch`: the buttons on the glass) `{ at, v }` | of each part the newer one, as a whole |
| `profile`: statistics | `stats`: `{ devices }`, for each device its counters under a random id | of every counter of every device the greater number |

## Several players in one account
A device may have up to six profiles (`src/profiles`), for a family: each with a name, progress, rigs, statistics, settings, hints, and a waiting match of their own. There is no password between them.
- **On the device** the first profile has the plain keys (`rrr.campaign`), the others have the number of their place in them (`rrr.2.campaign`). `keys.ts` lists what belongs to a player; everything else belongs to the device
  (its token, what is counted for the maker of the game, sound off, full screen). Who uses a store never notices: the names are changed on the way. `rrr.profiles` says who is in which place, and who plays.
  Changing over syncs what there is, and loads the page anew. So nothing of one player can stay in the page of another.
- **In the account** every profile has the same four documents: `progress` for the first, `progress-2` for the one in place 2. Each syncs by itself, by all the rules below, while it plays; its ledger is its own.
  A fifth document, `people`, says who is in which place. It is read and written in the same request (`people.ts`), so a sync reads five documents.
- **Two devices may put somebody into the same place** while they have no network. Every profile has a mark made by chance (`born`), and a place belongs to the mark that the account knows. Whoever comes second moves to a free place,
  before anything is mixed, and counts as new there. In the first place there is always the same person, as before.
- **Deleting a profile** deletes its documents and remembers its mark (`gone`), so that other devices take it off as well. It needs the account to answer. The first one and the one that plays cannot be deleted.
- **Signing out** syncs every profile of the account on this device and takes all of them off; if one of them cannot be synced, it asks first. Deleting the account leaves all of them here, without an account.
- Older versions of the game know only the first profile and leave the others alone.

Never synced: `rrr.token` (it says which *device* a player in a room is; two devices with the same one would take each other's place), `rrr.solo`
(goes on only with the same build of the game), whether the sound is muted, full screen, the hints that were seen, `rrr.balance` (whether the rig balances itself), `rrr.stats.here`
(the id under which this device counts, and what it has counted already), and what is for the maker of the game: `rrr.days`, `rrr.days.off`, `rrr.visit`, `rrr.visits`, `rrr.visit.wait`, and `rrr.reports`
([statistics.md](statistics.md)). These stay on the device when somebody signs out, and are the same for all its players.

A document is `{ v, data }`, `data` being JSON text: the service would need an index entry for every beam otherwise. Everything read is checked
field by field. What this version does not understand stays in the document as it was found. A document with a higher `v` is neither read nor written, and the other
three sync without it; a malformed one reaches us as one with the highest `v` there is. Only documents that really differ are written.
So version 0.2.03, which knows neither settings nor statistics, leaves them alone in the account; it also leaves them on the device when it signs out.
(One small fault is accepted: if a tab with 0.2.03 is still open beside the new version in the same browser, it writes the ledger without the settings, and the new tab then takes its own for changed. A volume that was set on
another device just before can so be replaced by the older one of this device. Saves and statistics are not touched by it, and it ends when the old tab is reloaded.)
In the same way this version keeps what it does not know: another part, a key for an action that is not there yet, another counter.

A document has at most `DOC_MAX` characters. If the last builds do not fit, the oldest are left out. If the rigs do not fit (some 60 of the largest kind), the
new ones stay on the device. Neither counts as deleted, and as they are not in the account, `dirty` stays true and signing out warns.

## How a change is noticed
`rrr.campaign`, `rrr.designs`, `rrr.settings`, `rrr.stats`, and `rrr.name` stay as they are and know nothing of accounts. Beside them lies `rrr.account`, the ledger: whose copy
this is (`uid`), and for each build, design, part of the settings, and the name the mark (a hash) and the time under which this device last knew it. What differs from its mark has been changed here;
a design that is in the ledger but not on the device has been deleted here. So changes are also found when they were made offline, or in a tab with an older version.
- A change is written down with its time soon after it is made (3 s, or when the page is hidden), also without a network, and is `due` until the account has it. So
  what was made offline on Monday does not beat what was made elsewhere on Tuesday.
- What is not `due` never goes against the account: whatever the account has came later.
- The time of a change is the clock of the device, but always later than the time in the ledger, so that whoever changes something after having seen
  another version wins, even with a clock that is wrong. For things the account has but the device does not (deleted, waiting, not readable) the ledger keeps the time alone (`seen`).
- A time from the future is taken as it is. (To count it as "now" would break the rule above: "now" is later at every sync, so the old version would beat
  every change made after seeing it.) A clock that is ahead therefore wins only against changes by devices that have not synced since.
- Same time: the greater hash wins. All devices must come to the same result, in whatever order they sync.
- Setting a part back to the defaults is a change like any other, and travels. A part that was never touched has no entry and beats nothing.
- Results and statistics need no times. The ledger only has one mark for each, of what the account is known to have, to see whether anything is to be sent.
- Deleted designs stay in the document as a name and a time, the newest 200 of them.

## Statistics
`src/stats/` counts; the account only brings the counters together. Each device adds to its own counters alone, and these only grow. So the greater number is always the later one:
it does not matter who syncs when, in which order, or how often, and nothing counts twice. What the player sees is the sum over the devices.
- Signing out takes the counters off the device. What is counted after that gets a new id; under the old one the small new numbers would be lost behind the great old ones in the account.
- With a full store the page knows what came from the account, and the device has it again after the next sync.
- They are numbers a browser says about itself, so they are good for the player's own page, and no proof of anything.

## Two rigs of one name
"The newer one" is meant for versions of one rig. Two rigs that never knew of each other are not versions, even if they have the same name: both stay, and the one of the device that
syncs later gets a number ("Tower 2"). The same rig under the same name stays one. A rig is new, and not a version, if the ledger has none of that name that is not deleted: never
had, or deleted before, or waiting in the account for room, or only readable by a newer version.
- So that the other side is known, too, each rig has a mark of where it comes from (`from`): all its versions keep it, one made anew gets another. If a device
  has changed a rig that was meanwhile deleted elsewhere and made anew, both stay as well; and deleting the old one does not delete the new one.
- A deletion in the account is simply replaced by a new rig of that name, whatever the clocks say.
- What the player does to a rig during the request that gives it a number is done to the one with the number. Afterwards the device knows the account's rig: who saves under the old name
  then changes that one.
- Deleted and saved again under the same name within the 3 s before it is written down is the same as changed.

## Nothing is taken for a deletion that is none
- If the list of designs is missing, broken, or from a newer version, nothing in it was deleted. A last build and a name are never deleted at all.
- Bringing something onto the device takes three steps: the ledger says what may be there soon (`next`), then the saves are written, then the ledger says that they are there (`is`). A page
  closed in between, or a store that is full, is so recognised. If the ledger cannot be written, the device is not changed.
- What only the page has because the store is full does go to the account.
- While the store is full a design cannot be deleted for good: the old list is still stored. (That is so without an account, too.)

## The first time on a device
With no ledger there is nothing to tell what is new, so nothing of the device is lost: progress is merged, a rig that the account has under the same name
gets a number (as in `mergeDesigns`), and a deletion in the account does not touch rigs of the device. Last builds, the name, and each part of the settings: those of the account, where it has one. Statistics of both are kept.

The saves may arrive although the answer is lost. So before it asks, the device writes down what it has (`rrr.account.asked`; later, too, the rigs that were changed). If the account then has just
that, it is the device's own: no second copy, no number, and what the player has changed since is a change. One case is left: if *another* device has replaced or deleted
that very rig before this one asks again, the old rig stays, with a number if its name is taken. The same goes later for a new rig whose first answer was lost.

## During a request
The request is made with the copy as it was at its start. When the answer is there the same rules are applied once more to the copy as it is then, so
what the player did meanwhile stays, and follows 3 s later.

## More rigs than places
A device shows `DESIGNS_MAX` designs. Those of the account beyond that stay in it and appear when there is room, the newest first; the page says how many wait. They never
count as deleted. A device keeps those it shows, so with more than `DESIGNS_MAX` in the account two devices may show different ones.

## Somebody else's copy
If the ledger is another person's, nothing is merged: the page asks whether the copy on this device shall be replaced by the account's (it is touched only once the account's is
here). Signing out syncs a last time and takes the copy off the device. If that sync fails the page says what would be lost and asks. Only that empties a device: when the
sign-in has only run out, all stays, and goes on after signing in again. If no save of the account has come onto the device yet, the copy is nobody's and stays. Other tabs notice that the ledger is gone
and forget what they knew, also what the store had not taken.

The sync at signing out is made even if nothing is `due`: the account may have been deleted elsewhere, and then this copy is the only one and stays. If it fails for any reason, for example without
a network, or if nobody is signed in, `signOut()` refuses with `UNCHECKED`, and the player decides: `{ keep: true }` leaves the copy here as that of a player without an account,
`{ lose: true }` takes it off.

With somebody else's copy there are three ways: `leaveForeign` (all stays, signed out again), `replaceForeign`, and `adoptForeign`: the saves on this device go into the account that is signed in, by the
rules of the first time. That one is for a player who has deleted the account and made a new one: to the service that is another person. An account without any result, build, or rig
does not replace anything (`EMPTY`).

**Whose copy it is stands on the device before the first save does.** At the first sync the whole ledger is written ahead, marked `first`: it names the owner and holds the room for the
ledger to come. If it cannot be stored for good, nothing of the account is put onto the device, and the page says that it does not work. (So there are no accounts in a browser that stores nothing at all.) For the rules such a
ledger is none; at signing out and signing in it counts.

Deleting the account leaves the copy on the device, as that of a player without one. Before anything is deleted the ledger gets the mark `erased`: from then on no tab sends anything, until the player
deletes once more, keeps the account (`keepAccount`: the saves are sent again) or signs out. A device that finds an account without any documents, though there were some at its last sync, sets the same mark: so
the player's other devices do not bring the saves back either.

## When it syncs
The free plan has 50,000 reads a day for all players together, and a sync reads four documents. So:
- At the start, when the page is shown again (at most every 30 s), and when the network is back.
- 3 s after the last change of results, designs, or the name. Last builds and settings change many times in a row: they are written into the ledger after 3 s as well, but for them alone it asks 60 s after the last request at the earliest.
- Statistics change with every battle and never ask by themselves. They go with the next request, whatever it is for, and count for the next line. `dirty` does not speak of them; signing out does wait for them.
- At once when the page is hidden, a mission or a match is over (`missionOver`), or the player signs out, if anything is `due`.
- One tab at a time (the lock `rrr-account`). Whose turn it is asks nothing if another tab has synced since it began to wait and nothing is `due`.

Building without a break takes about 60 requests an hour, however many tabs are open; a page nobody uses takes none.

A tab that is told of a change by another writes nothing into the ledger about what only it has (the store being full), or two such tabs would wake each other for ever.
 What comes from the account never changes the mission being played; it does so when the page has said that the mission is over. After an error: again after 1, 2, 5, 15 minutes; when the free limit is used up, after an hour and not before.
What cannot be sent for lack of room is not tried again until something changes.
