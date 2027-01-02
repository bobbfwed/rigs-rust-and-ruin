# Public rooms: strangers find each other

A public room stands in a list that anybody can read, and is joined from there or by an invite link (`?open=CODE`). A room with a code is something
else and does not know the list. What is different in a public room:

| | Room with a code | Public room |
|---|---|---|
| Found | by its code, `rrr-v1-CODE` at PeerJS | in the list, `rrr-o1-CODE` |
| Way between the browsers | direct where possible, else our relay, else the spare ones | ExpressTURN (`SPARE_RELAY` in `src/net/relay.ts`) and nothing else |
| Chat | typed | phrases and emoji of `src/session/phrases.ts` |
| A removed player | may come back with the code | stays out |
| Host | anybody | signed in, because the list needs to know whose entry it is |

`Room.public` says which kind it is. It never changes, also not when another player takes the room over.

## The way between the browsers
Strangers must not learn each other's internet address. So a page gives the browser one relay and `iceTransportPolicy: 'relay'`, on both sides, also at a
reconnect and for whoever takes over: they all use the one transport that `peerTransport({ publicRooms: true })` makes. Some browsers write their own address behind that of
the relay (`raddr`); `hideAddresses` in `peer.ts` takes it out of what is sent to the other side.

If ExpressTURN does not answer, the page says so and offers a room with a code. It never takes another way. The relay is slow: a message there and back took about 340 ms
(Edge, two browsers on one computer, 2026-12-31). The own rig answers at once all the same (architecture.md, "Ahead of the host"); the others
are seen later than over a near link. (The page does not explain this; the privacy page, linked at its foot, does say what the others learn.)

## What strangers can say
A page sends the id of a phrase or an emoji (`{ t: 'say' }`), never text. The host refuses typed text and unknown ids, with the rate limit of the chat. As the host is
a stranger, too, a page takes no words from it: `acceptRoom` puts in its own words for the ids, and drops everything else, also sentences of the log that the game does not write.
Names are the one thing that players write. Direction controls, characters that cannot be seen, and towers of accents are taken out of them (`cleanPublicName`), by the host and by every page.

Offensive words in names become cute ones: "Big<bad>99" is shown as "BigBunny99" (`src/session/nameFilter.ts`, called by `cleanPublicName`). Every page does this itself, so a stranger's changed
program cannot get around it for anybody else, and the same name gives the same cute word everywhere. Rooms with a code are not filtered.
- The name is folded first, so accents, look-alike letters of other scripts, styled letters, digits and signs used as letters, repeated letters, and gaps between letters do not hide a word.
- One list of words is looked for anywhere, the other only as whole words, because innocent names contain them. A third list holds innocent words that contain one of the first two. The lists are
  turned by 13 letters, because this repository is public; the head of the file says how to add a word.
- Mild words (damn, hell, crap, butt) stay. So do neutral words for groups of people, and two-digit numbers, which may be a year of birth.
- No list catches everything: new spellings, words written backwards, insults made of harmless words, and most other languages (only the plainest words of a few are in it). Now and then it hits
  an innocent name, such as a real surname that is also a rude word. The host can still remove a player.

## Who is who
A device has a token (`rrr.token`) that opens its player's seats, in rooms with a code as well. In a public room it never leaves the page. The page sends a hash (SHA-256) of the token and
the room code instead (`roomToken`): the same at every return into this room, and of no use anywhere else. A host does learn the ones of its own room, so after a hand-over it could
take another player's seat there; it could have done anything to that room before as well.

Each taken seat carries a mark, a hash of that room token (`Seat.mark`, `seatMark`), which goes with the room to everybody. By it the next host knows whose seat it is. Nobody can work out a token that fits a
mark: it has 160 bits. A seat is given back by its mark alone, never by the name, because anybody can call themselves anything. Who comes back from another device or has cleared the storage of the
browser waits until the host gives them the seat. `Room.barred` holds the marks of removed players: exactly the device that had the seat, also if it was away.

Who clears the storage of the browser is somebody new, also after having been removed. The same goes for a room that somebody hosts again from a copy under a new code; that happens only if the old code
is taken, because the marks belong to the code.

## The list
Firestore, in the project of the accounts, one document `rooms/{uid}` for each host. **Never link a billing account to that project.**

| Field | |
|---|---|
| `code`, `host` | the room code, and the player name of the host |
| `app` | the version. Rooms of another one are only counted, because the battle would differ |
| `map`, `live`, `teams`, `gravity`, `payout`, `seats`, `taken` | what the list shows |
| `at` | the last sign of life, by the clock of the service |

- A room is in it only in the lobby and with a free seat. It goes out when it is full, started, closed, or left, and comes back when a seat is free again.
- The host writes when something changes (at most every 5 s, also if the room was taken out in between) and as a sign of life every 90 s. After 4 minutes without one nobody is shown the room.
- When the service refuses or the limit is used up, the page waits 10 minutes, whatever happens to the room meanwhile.
- When nothing has changed in the lobby for an hour, the page takes the room out and says so, with a button to list it again: a forgotten page would write all day.
- Two entries with one code are both shown. After a hand-over there may be one of each host for a few minutes, and somebody may have written down another's room falsely: which one is right
  cannot be told, both lead into the real room, and to leave one out could hide it.
- Looking and joining need no account. The list is asked for while it is on the screen: at once, by the button, and by itself: every 20 s, after 15 times every 60 s,
  and an hour after the last press (or after the page was opened) no more until somebody presses the button. A hidden page does not ask. At most 30 rooms at a time.
- A room that is shown keeps its place when the list comes anew, so that no Join button changes hands under a finger. New ones are added at the end.
- Firebase is downloaded only by players who sign in or open the list. An invite link does without.
- "Now" is the time of the server the page comes from (`serverNow` in `main.ts`), so a wrong clock on a device does no harm.
- What a page leaves behind when it dies (`rrr.listed` remembers it) is deleted by the next page of that device that is signed in.
- After a hand-over the new host lists the room under its own account. Without one the room goes on, and the lobby says that it is not in the list.

The free plan has 50,000 reads and 20,000 writes a day for all players together, accounts included. Looking at a list of 10 rooms for five minutes takes about 150 reads, for a whole hour about 700. A lobby open for
an hour costs about 40 writes. When it is used up the list says that it is closed until tomorrow; open rooms, invite links, and rooms with a code go on working. The rules (`firestore.rules`) check every field, let a
host write only its own document, and give out at most 30 at a time.

**What the rules cannot prevent.** The 2 s between two writes hold only for changing an entry: somebody with a program of their own can delete and create theirs as often as they like. And anybody, also
without an account, can ask for the list again and again and so use up the free reads of the day. Then the list is closed until the next day, and **the accounts do not sync until then either**, because they share
the limit. The saves on each device stay, and sync later. It never costs money, as long as no billing account is linked. If somebody does it on purpose, close the list (below), so that
a request no longer reads up to 30 documents.

## Putting the rules in force (for the owner, by hand)
Until this is done, the list says that it is not available, and everything else works as before. Nothing else has to be set up: no index, no new service, no payment method.

1. Open https://console.firebase.google.com and choose the project of the game. (Its name is the `projectId` in `src/account/config.ts`.)
2. On the left: **Build**, **Firestore Database**, then the tab **Rules** at the top. (The console may group or name the entries on the left a little differently.)
3. For safety, copy what stands there into a file of your own. It should be the older `firestore.rules`.
4. Mark everything in the box and delete it. Paste the whole content of the file `firestore.rules` of this repository.
5. Press **Publish**. If the console marks a line in red, nothing has changed: compare with the file, or paste the old text back.
6. Wait about a minute. Then open the game, sign in, and choose **Public rooms**: "No public room has a free seat at the moment" means that it works, "The list of public rooms is
   not available" that it does not yet. Open a public room there, and look at the list on a second device: the room must be in it. Leave the room: it must be gone.
7. On the first device open the account and see that the saves still sync: the same file holds their rules.

The order does not matter for players: the new rules contain the old ones unchanged, so they may be published before the game is.

To close the list at once, should that ever be needed: delete the block `match /rooms/{uid} { ... }` in the console and publish. The page then says that the list is not available. A single
entry can be deleted under the tab **Data**, collection `rooms`.

## Checking it
- `node tools/account-rules.mjs`: the rules and the page's part, against Firebase's stand-ins on this computer.
- `node tools/account-rules.mjs --keep` and `npm run dev`, then `node tools/public-links.mjs mouse` or `touch`: three real browsers find each other in the list of the stand-in, play over the real
  relay, and lose their host. It asks the browsers which way the bytes go and fails if one of them is not the relay.
- `net-check.html` says whether the relay of public rooms answers from this device, and how fast.
