# Rigs, Rust, and Ruin

A game for 2 to 8 players in the browser: build a rig out of beams, plan the round in secret, and
watch every plan play out at the same moment.

**Status: in development, not playable yet.** It will be published at
https://bobbfwed.github.io/rigs-rust-and-ruin/.

## The idea

- **Build.** Your rig is made of beams and joints around a fragile Core. Put them wherever you
  like: tall, wide, lopsided. Triangles hold, squares fold, and the beams change colour to show
  what they are carrying. Every round brings more to build with.
- **Plan.** Aim your weapons, choose where to drive and jump, and lay it all out on a timeline.
- **Ruin.** When everyone is ready, all plans run at once: crossfire, recoil, collisions,
  collapsing towers. Whatever is still attached to your Core afterwards is yours to rebuild.
- **The ground goes too.** Maps have several levels, with caves, ledges and bridges, and every
  weapon damages the ground in its own way. On some maps the safe area shrinks each round and
  drives everyone toward the middle.

The last Core standing wins.

There is no account and no server: one player hosts from the browser, and friends join with a room
code. Empty seats can be filled with bots. It is being made for desktop and for phones held
sideways.

The design and the build order are in [PLAN.md](PLAN.md).

## Release history

No release yet.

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
