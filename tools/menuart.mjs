// Makes the pictures behind the start menu (src/ui/menuArt/): moments of bot battles, photographed without any effect by the game's own
// renderer and left as they are, with a drawn blast, smoke, streaks and scrap laid over them (tools/menuart/art.ts). The same command gives the same pictures.
// Needs the dev server (npm run dev).
//   node tools/menuart.mjs [http://localhost:5173/]                    all pictures of tools/menuart/pictures.json, and list.ts
//   node tools/menuart.mjs <name> ... --look=<folder>                  only these, as PNG into a folder, to try a change
//   node tools/menuart.mjs --layers=<folder>                           also each picture in two sheets: <name>-back.webp (the place) and
//                                                                      <name>-front.webp (rigs and strokes, the rest see-through)
//   node tools/menuart.mjs --hunt=<map>,<seed>,<seats>,<live|plan>[,<rounds>] --look=<folder>
//                                                                      plays a match of bots and writes its hardest hits there: each a
//                                                                      moment (.json) and a plain picture of it (.jpg)
// A new picture: hunt, copy the moment you like to tools/menuart/moments/, add a line to pictures.json (`moment`, `out`: its short name,
// `view`: zoom `k` and where to look, and what art.ts calls a Recipe), try it with --look, then run it without arguments.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openHere } from './page.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const look = opt('look'), layers = opt('layers'), hunt = opt('hunt');
const names = args.filter((a) => !a.startsWith('--') && !a.startsWith('http'));
/** No picture is larger than this: they are fetched behind a menu, also on a phone. */
const MOST_BYTES = 100_000;
const PAGES = 4;

const all = JSON.parse(readFileSync(join(root, 'tools/menuart/pictures.json'), 'utf8'));
const wanted = names.length ? all.filter((r) => names.includes(r.out)) : all;
if (names.length && !look) { console.error('Single pictures only with --look=<folder>: list.ts needs them all.'); process.exit(1); }
if (hunt && !look) { console.error('--hunt needs --look=<folder> for what it finds.'); process.exit(1); }
for (const d of [look, layers]) if (d) mkdirSync(d, { recursive: true });

const bytes = (url) => Buffer.from(url.split(',')[1], 'base64');
async function page() {
  const { pages: [t], close } = await openHere({ urls: [new URL('tools/menuart/page.html', base).href], width: 960, height: 600 });
  if (!await t.until('document.title==="ready"', 30000)) { await close(); throw new Error(`no page at ${base} (is the dev server running?) ${t.errors.slice(0, 2).join(' ')}`); }
  return { t, close };
}

if (hunt) {
  const [map, seed, seats, mode, rounds = '7'] = hunt.split(','), { t, close } = await page();
  try {
    const found = await t.ev(`hunt(${JSON.stringify(map)},${Number(seed)},${Number(seats)},${mode === 'live'},${Number(rounds)})`);
    for (const m of found) {
      const shot = await t.ev(`shoot(${JSON.stringify(m.name)},{w:960,h:600,k:2.6,after:3,night:.1})`);
      writeFileSync(join(look, `${m.name}.jpg`), bytes(await t.ev('plate("full")')));
      writeFileSync(join(look, `${m.name}.json`), await t.ev(`give(${JSON.stringify(m.name)})`));
      console.log(m.name, 'score', m.score, 'other rig at', m.near, 'above ground', m.air, m.why, shot.hit.shell);
    }
  } finally { if (t.errors.length) console.log('page errors:', t.errors.slice(0, 3)); await close(); }
  process.exit(0);
}

// (Files are written only when every page is done: the dev server tells all pages to load again when something in src/ changes.)
const eyes = new Map(), files = [];
let failed = false;
await Promise.all(Array.from({ length: Math.min(PAGES, wanted.length) }, async (_, n) => {
  const { t, close } = await page();
  try {
    for (const rc of wanted.filter((_, i) => i % PAGES === n)) {
      await t.ev(`take(${JSON.stringify(readFileSync(join(root, 'tools/menuart/moments', `${rc.moment}.json`), 'utf8'))})`);
      const got = await t.ev(`art(${JSON.stringify(rc)})`);
      eyes.set(rc.out, got);
      if (look) { writeFileSync(join(look, `${rc.out}.png`), bytes(await t.ev(`made('flat','image/png')`))); console.log(rc.out, 'to', look); continue; }
      // As good as fits.
      let file = null, quality = 0.84;
      for (; quality >= 0.4; quality -= 0.04) { file = bytes(await t.ev(`made('flat','image/webp',${quality})`)); if (file.length <= MOST_BYTES) break; }
      files.push([join(root, 'src/ui/menuArt', `${rc.out}.webp`), file]);
      console.log(rc.out.padEnd(10), `${Math.round(file.length / 1024)} kB`, `quality ${quality.toFixed(2)}`, `eye ${got.x}, ${got.y}`);
      if (layers) for (const which of ['back', 'front']) files.push([join(layers, `${rc.out}-${which}.webp`), bytes(await t.ev(`made('${which}','image/webp',0.8)`))]);
    }
  } catch (e) { failed = true; console.error(String(e.message ?? e).slice(0, 600)); } finally { if (t.errors.length) { failed = true; console.log('page errors:', t.errors.slice(0, 3)); } await close(); }
}));
if (failed) process.exit(1);
for (const [name, data] of files) writeFileSync(name, data);

if (!look) {
  const lines = [
    '// The pictures behind the start menu, and where in each the eye goes. Written by tools/menuart.mjs from tools/menuart/pictures.json:',
    '// change them there, not here.',
    ...all.map((r) => `import ${r.out} from './${r.out}.webp';`),
    '',
    'export interface ArtPicture { src: string; /** Where the eye goes, as shares of width and height. */ x: number; y: number }',
    '',
    'export const ART: readonly ArtPicture[] = [',
    ...all.map((r) => `  { src: ${r.out}, x: ${eyes.get(r.out).x}, y: ${eyes.get(r.out).y} },`),
    '];',
    '',
  ];
  writeFileSync(join(root, 'src/ui/menuArt/list.ts'), lines.join('\n'));
  console.log(`${all.length} pictures, list.ts written`);
}
