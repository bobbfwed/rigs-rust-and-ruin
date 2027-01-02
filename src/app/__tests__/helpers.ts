// Devices for the controller tests: an app controller on the in-memory hub, with memory storage and a
// virtual clock. No DOM.

import type { Transport } from '../../net/conn';
import type { MemoryTransport } from '../../net/memory';
import { fakeRules } from '../../session/fakeRules';
import type { KeyStore } from '../../session/store';
import { memoryStore } from '../../session/store';
import type { World } from '../../online/__tests__/helpers';
import { newWorld, pump, settled } from '../../online/__tests__/helpers';
import type { MemoryHubOptions } from '../../net/memory';
import type { AppDeps, TransportKind } from '../controller';
import { AppController } from '../controller';
import type { FullScreen } from '../fullScreen';

export type AppWorld = Pick<World, 'hub' | 'clock'>;

export function world(hubOpts: MemoryHubOptions = {}): AppWorld {
  const { hub, clock } = newWorld(hubOpts);
  return { hub, clock };
}

export interface Device {
  ctrl: AppController;
  identity: KeyStore;
  transports: MemoryTransport[];
  asked: TransportKind[];
  copied: string[];
  saved: { name: string; text: string }[];
}

let seed = 11;

export function device(w: AppWorld, o: {
  name?: string; search?: string; identity?: KeyStore; app?: string; offline?: boolean; clipboard?: boolean; fullScreen?: FullScreen; rules?: AppDeps['rules']; missions?: readonly string[]; account?: AppDeps['account']; profiles?: AppDeps['profiles']; reload?: () => void;
  transport?: (kind: TransportKind) => Transport; serverNow?: () => Promise<number>; visit?: AppDeps['visit']; report?: AppDeps['report'];
} = {}): Device {
  const d: Omit<Device, 'ctrl'> = { identity: o.identity ?? memoryStore(), transports: [], asked: [], copied: [], saved: [] };
  const deps: AppDeps = {
    transport: (kind): Transport => {
      d.asked.push(kind);
      if (o.transport) return o.transport(kind);
      const t = w.hub.transport();
      d.transports.push(t);
      return t;
    },
    identity: d.identity,
    rules: o.rules ?? fakeRules,
    ...(o.missions ? { missions: o.missions } : {}),
    location: { search: o.search ?? '', base: 'https://example.test/rigs/' },
    appVersion: o.app ?? 'test',
    scheduler: w.clock,
    isOffline: () => o.offline === true,
    download: (name, text) => { d.saved.push({ name, text }); },
    online: { randomSeed: (): number => seed++, workClock: (): number => 0, retries: 4, retryMs: 500, rejoinDelayMs: 200, welcomeTimeoutMs: 5000 },
    ...(o.fullScreen ? { fullScreen: o.fullScreen } : {}),
    ...(o.account ? { account: o.account } : {}),
    ...(o.visit ? { visit: o.visit } : {}),
    ...(o.report ? { report: o.report } : {}),
    ...(o.profiles ? { profiles: o.profiles } : {}),
    ...(o.reload ? { reload: o.reload } : {}),
    ...(o.serverNow ? { serverNow: o.serverNow } : {}),
    ...(o.clipboard === false ? {} : { clipboard: async (text: string): Promise<void> => { d.copied.push(text); } }),
  };
  const ctrl = new AppController(deps);
  if (o.name !== undefined) ctrl.setName(o.name);
  return { ...d, ctrl };
}

export const until = (w: AppWorld, cond: () => boolean): Promise<void> => pump(w.hub, w.clock, cond);
export const run = <T>(w: AppWorld, p: Promise<T>): Promise<T> => settled(w, p);
export const codeOf = (d: Device): string => d.ctrl.state.online!.code;

/** The players join the first one's room, everyone is ready, and the match starts. */
export async function match(w: AppWorld, ...ds: Device[]): Promise<void> {
  const host = ds[0]!.ctrl;
  await run(w, host.host());
  await run(w, host.configure({ playerCount: ds.length, planMs: 0 }));
  for (const d of ds.slice(1)) await run(w, d.ctrl.join(codeOf(ds[0]!)));
  for (const d of ds) await run(w, d.ctrl.setReady(true));
  if (!await run(w, host.start())) throw new Error(host.state.error ?? 'not started');
  await until(w, () => ds.every(d => d.ctrl.screen === 'game'));
}
