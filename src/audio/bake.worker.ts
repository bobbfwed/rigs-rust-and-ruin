// Makes the sounds beside the game, so that the picture does not stutter while it happens.

import { bake, bakeOrder } from './sounds';

const send = self as unknown as { postMessage: (m: unknown, give: Transferable[]) => void };
for (const { sound, take } of bakeOrder()) {
  const samples = bake(sound, take);
  send.postMessage({ sound, take, samples }, [samples.buffer]);
}
send.postMessage(null, []);
