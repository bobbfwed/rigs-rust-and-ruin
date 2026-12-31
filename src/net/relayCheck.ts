// Does our relay (relay.ts) answer right now?
//
// While it does, it is the only relay the game uses: the spare ones are far away, and beside it one of them would sometimes
// win and make the whole game slow. While it does not (its free amount is used up, the network blocks it), the spare ones are
// used instead (iceServers in peer.ts). A browser never says why a link failed, so the page asks the relay for an address
// beforehand, quietly, while the menu is on the screen. No game data is sent, and nothing is ever logged.

import { OWN_RELAY, SPARE } from './relay';

/** Hosting or joining waits this long at most to learn whether the relay answers. (Normally it takes a fifth of a second.) */
export const RELAY_WAIT_MS = 1_500;
/** A relay that has given no address after this long does not answer. */
export const ANSWER_MS = 7_000;
/** The background asks again when an answer is this old, and when no answer came this long ago. */
export const ANSWER_LASTS_MS = 30 * 60_000;
export const NO_ANSWER_LASTS_MS = 60_000;
/** The same for public rooms, which have no other relay: a "no" that lasted longer would use up the tries of a player who wants back into the room. */
export const PUBLIC_NO_ANSWER_LASTS_MS = 2_500;
/** Whoever hosts or joins wants to know it no older than this. */
export const FRESH_MS = 60_000;
/** After a link through the relay failed although it answers, the spare ones are used for this long. */
export const DOUBT_MS = 10 * 60_000;
/** An open page looks this often (a room can be open for days). */
const LOOK_MS = 10 * 60_000;

export interface RelayCheckDeps {
  /** Whether the relay gives this browser an address. Null: no relay is set up, and nothing is ever asked. */
  ask: (() => Promise<boolean>) | null;
  now(): number;
  offline(): boolean;
  /** How long a "no" counts; without it NO_ANSWER_LASTS_MS. */
  noLastsMs?: number;
}

export class RelayCheck {
  private last: { yes: boolean; at: number; until: number } | null = null;
  private asking: { done: Promise<void>; since: number } | null = null;
  /** Goes up when an answer under way no longer counts (another network, a link that failed). */
  private round = 0;

  constructor(private readonly deps: RelayCheckDeps) {}

  /** Whether the relay answered when it was last asked. Asks again in the background when that is long ago. */
  answers(): boolean {
    this.look();
    return this.last?.yes === true;
  }

  /** Asks in the background if it is time to. Never throws. */
  look(): void {
    if (!this.deps.ask || this.deps.offline() || (this.last && this.deps.now() < this.last.until)) return;
    void this.ask();
  }

  /** Before hosting or joining: resolves as soon as it is known whether the relay answers, after `waitMs` at the latest. */
  async ready(waitMs: number = RELAY_WAIT_MS): Promise<void> {
    const now = this.deps.now();
    if (!this.deps.ask || this.deps.offline()) return;
    if (this.last && now < this.last.until && (!this.last.yes || now - this.last.at < FRESH_MS)) return;
    const done = this.ask();
    // (A question that already hangs is not waited for a second time.)
    const left = Math.max(0, waitMs - (now - (this.asking?.since ?? now)));
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([done, new Promise<void>(resolve => { timer = setTimeout(resolve, left); })]);
    clearTimeout(timer);
  }

  /** Two browsers found no way to each other: perhaps the relay gives addresses but carries nothing. The next try takes the spare ones. */
  linkFailed(): void {
    if (this.last?.yes) this.note(false, DOUBT_MS);
  }

  /** The device is on another network, where the relay may be blocked, or no longer be. */
  networkChanged(): void {
    this.forget();
    this.look();
  }

  /** Whatever is known no longer counts, but nothing is asked before somebody wants to know. */
  forget(): void {
    this.round++;
    this.last = null;
    this.asking = null;
  }

  private note(yes: boolean, lasts: number): void {
    const at = this.deps.now();
    this.round++;
    this.last = { yes, at, until: at + lasts };
    this.asking = null;
  }

  private ask(): Promise<void> {
    if (this.asking) return this.asking.done;
    const round = this.round;
    const done = this.deps.ask!().catch(() => false).then(yes => {
      if (round === this.round) this.note(yes, yes ? ANSWER_LASTS_MS : this.deps.noLastsMs ?? NO_ANSWER_LASTS_MS);
    });
    this.asking = { done, since: this.deps.now() };
    return done;
  }
}

/** Asks a relay for an address in this browser: true with the first one, false if none comes. */
export async function relayAnswers(server: RTCIceServer, waitMs: number = ANSWER_MS): Promise<boolean> {
  if (typeof RTCPeerConnection === 'undefined') return false;
  const pc = new RTCPeerConnection({ iceServers: [server], iceTransportPolicy: 'relay' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = new Promise<boolean>(resolve => {
      timer = setTimeout(() => resolve(false), waitMs);
      // (With the policy 'relay' every address found is one on the relay.)
      pc.onicecandidate = (e): void => { if (e.candidate?.candidate) resolve(true); };
      pc.onicegatheringstatechange = (): void => { if (pc.iceGatheringState === 'complete') resolve(false); };
    });
    pc.createDataChannel('relay');
    await pc.setLocalDescription(await pc.createOffer());
    return await answer;
  } finally {
    clearTimeout(timer);
    pc.close();
  }
}

/** Our relay as this page sees it. */
export const relayCheck = new RelayCheck({
  ask: OWN_RELAY ? (): Promise<boolean> => relayAnswers(OWN_RELAY!) : null,
  now: (): number => Date.now(),
  offline: (): boolean => globalThis.navigator?.onLine === false,
});

/**
 * The one relay of public rooms (ExpressTURN). It is asked only when somebody hosts or joins such a room, never in the background:
 * most pages never need it.
 */
export const publicRelayCheck = new RelayCheck({
  ask: SPARE ? (): Promise<boolean> => relayAnswers(SPARE!) : null,
  noLastsMs: PUBLIC_NO_ANSWER_LASTS_MS,
  now: (): number => Date.now(),
  offline: (): boolean => globalThis.navigator?.onLine === false,
});

/** Called once by the page: from the menu on it is known whether our relay answers, for as long as the page is open. */
export function keepRelayChecked(): void {
  relayCheck.look();
  setInterval(() => relayCheck.look(), LOOK_MS);
  window.addEventListener('online', () => { relayCheck.networkChanged(); publicRelayCheck.forget(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') relayCheck.look(); });
}
