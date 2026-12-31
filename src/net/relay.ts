// The relay servers ("TURN servers"), for when two players cannot reach each other directly.
//
// Why: browsers in two houses usually find each other with the free public helper servers listed
// in peer.ts. Two players on the SAME wifi (an in-person game night), or behind strict routers,
// office or mobile networks, need a relay to pass their traffic along. A direct link is always
// preferred: a relay carries traffic only where there is none.
//
//   RELAY        our relay, near the players. While it answers it is the only one in use.
//   SPARE_RELAY  free, but its servers are far away (five times slower). It is used, with the public
//                relays in peer.ts, only while ours gives no answer (relayCheck.ts finds that out).
//                Public rooms use this one alone, always, and never a direct link (docs/public-rooms.md).
//
// Our relay is a free account with Metered (metered.ca), made by the owner on 2026-12-26 and shared by
// all his games. Its free amount is small, probably 500 MB a month, and both directions count. There
// is no payment card in the account, so it cannot cost anything: when the amount is used up it stops
// until the next month, and the spare takes over. How much is used: https://dashboard.metered.ca
//
// To replace it: any provider with a fixed user name and password will do. Its dashboard has a page
// "ICE servers" or "TURN credentials". Paste below ONE address that starts with turn: (UDP, the
// quickest), ONE that starts with turns: on port 443 (it gets through networks that let only web
// pages pass), the user name and the password (often called "credential"). No more addresses than that:
// from five helper servers on, browsers take longer to link. If anything is missing or malformed the game
// leaves the relay out, because a browser would refuse every other helper server along with it.
// Then open net-check.html (on the dev server or the published site): it says which relay answers, and how fast.
//
// BE AWARE: anything put in this file ships to every player's browser, so anyone who plays can
// read these details. Take a plan that stops at its limit, so nobody can run up a bill. These are the
// relays' own logins; the login of the provider's account must never be put in this file.

export interface RelaySettings {
  urls: string[];
  username: string;
  credential: string;
}

// (Metered also lists turn:global.relay.metered.ca:80?transport=tcp and turn:global.relay.metered.ca:443: equally fast.)
export const RELAY: RelaySettings = {
  urls: ['turn:global.relay.metered.ca:80', 'turns:global.relay.metered.ca:443?transport=tcp'],
  username: '26a4cb1f3b0d3df68b0f5686',
  credential: 'CiC6jq3fTZ5oulih',
};

// The spare, filled in 2026-11-29: the free relay of ExpressTURN (expressturn.com). The user name and
// password below are the relay's own, from the provider's dashboard; they are not the login of the
// ExpressTURN account, which must never be put in this file.
export const SPARE_RELAY: RelaySettings = {
  urls: ['turn:free.expressturn.com:3478', 'turn:free.expressturn.com:3478?transport=tcp'],
  username: '000000002111429644',
  credential: 'QPOb5LI6ymObLx9riR6npebv3yg=',
};

/**
 * What is wrong with relay settings: null if they are complete, 'empty' if nothing is filled in,
 * otherwise a sentence for the network check page.
 */
export function relayProblem(r: Partial<RelaySettings> | null | undefined): string | null {
  const urls = relayUrls(r);
  const username = String(r?.username ?? '').trim();
  const credential = String(r?.credential ?? '').trim();
  if (urls.length === 0 && !username && !credential) return 'empty';
  if (urls.length === 0) return 'There is a user name or password but no addresses (urls).';
  const odd = urls.find(u => !/^turns?:/i.test(u));
  if (odd) return `"${odd}" is not a relay address: each one starts with turn: or turns:`;
  if (!username) return 'The user name is missing.';
  if (!credential) return 'The password (credential) is missing.';
  return null;
}

function relayUrls(r: Partial<RelaySettings> | null | undefined): string[] {
  const list: unknown[] = Array.isArray(r?.urls) ? r.urls : r?.urls ? [r.urls] : [];
  return list.map(u => String(u).trim()).filter(Boolean);
}

/** The relay as a browser ICE server entry, or null unless it is completely filled in. */
export function relayIceServer(r: Partial<RelaySettings> | null | undefined): RTCIceServer | null {
  if (relayProblem(r) !== null) return null;
  return { urls: relayUrls(r), username: String(r!.username).trim(), credential: String(r!.credential).trim() };
}

export const OWN_RELAY_PROBLEM: string | null = relayProblem(RELAY);
export const OWN_RELAY: RTCIceServer | null = relayIceServer(RELAY);
export const SPARE: RTCIceServer | null = relayIceServer(SPARE_RELAY);
