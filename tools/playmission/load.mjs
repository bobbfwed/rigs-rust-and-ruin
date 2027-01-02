// Loads the game's own TypeScript sources for the mission player: one bundle in a temporary file, for this program and its workers.
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const entry = `
export * as sim from './src/sim/index';
export * as phys from './src/sim/physics';
export * as terrain from './src/sim/terrain';
export { hash3, makeRng, rngFloat, sinDeg, cosDeg } from './src/sim/fixed';
export { piece, slab } from './src/sim/pieces';
export { mindFor } from './src/bots/minds';
export { Pilot, gauges, gunNow, surgeOf } from './src/ui/game/pilot';
export { beamOps, partOps, mirrorKey, braced, legsOf, sits, bentBy, FOLDED, flightWords } from './src/ui/game/building';
export { comesDown, fallsHard } from './src/ui/game/flightSigns';
export { fly, bodyOf } from './src/ui/game/hopAim';
export { AIM_SECONDS } from './src/ui/game/liveAim';
export { isGuard, isWeapon } from './src/ui/game/timelineMath';
`;

/** Bundles the sources below `root`. Call `drop` when nothing needs the file any more. */
export async function bundle(root = ROOT) {
  const dir = mkdtempSync(join(tmpdir(), 'rrr-play-'));
  const file = join(dir, 'game.mjs');
  await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: file, logLevel: 'error' });
  return { file, drop: () => rmSync(dir, { recursive: true, force: true }) };
}

export const load = (file) => import(pathToFileURL(file).href);
