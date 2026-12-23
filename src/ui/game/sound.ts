// The game's sound (src/audio), once per page. Whatever goes wrong with it, the game goes on without it.

import { createAudio } from '../../audio/index';
import type { GameAudio } from '../../audio/index';

/** The same sound, but the first failure turns it off for good instead of reaching the game. */
export function guarded(make: () => GameAudio): GameAudio {
  let a: GameAudio | null = null;
  const off = (): void => { const was = a; a = null; try { was?.dispose(); } catch { /* it is off anyway */ } };
  const run = (f: (x: GameAudio) => void): void => { if (a) try { f(a); } catch { off(); } };
  try { a = make(); } catch { off(); }
  return {
    unlock: () => run(x => x.unlock()),
    onEvents: (world, ear, ruin, unseen) => run(x => x.onEvents(world, ear, ruin, unseen)),
    aim: (world, rig, part) => run(x => x.aim(world, rig, part)),
    ui: name => run(x => x.ui(name)),
    ambience: on => run(x => x.ambience(on)),
    setLevel: level => run(x => x.setLevel(level)),
    get level(): number { return a?.level ?? 0; },
    mute: on => run(x => x.mute(on)),
    get muted(): boolean { return a?.muted ?? true; },
    suspend: () => run(x => x.suspend()),
    resume: () => run(x => x.resume()),
    dispose: () => run(x => x.dispose()),
  };
}

export const sound = guarded(() => createAudio());
