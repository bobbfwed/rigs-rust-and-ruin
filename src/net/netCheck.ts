// The network check page (net-check.html): asks each helper server the game uses for a way to
// reach this device, and says in plain words whether an internet game is likely to work here,
// which relay the game would take, and how fast that relay is.
//
// Candidate types a browser can find:
//   host   an address on this device's own network (only useful to players in the same house)
//   srflx  this network's public address, found through a STUN server (works with most routers)
//   relay  an address on a TURN relay (works through almost anything, while the relay is up)
//
// User names and passwords of the relays are never shown: players send pictures of this page around.

import { PUBLIC_ICE_SERVERS, iceServers } from './peer';
import { OWN_RELAY, OWN_RELAY_PROBLEM, SPARE } from './relay';

const GATHER_MS = 7000;
const TRIP_MS = 5000;
const PINGS = 5;

type Tone = 'ok' | 'bad' | 'warn' | 'plain';

const out = document.getElementById('out');

function say(text: string, tone: Tone = 'plain'): void {
  if (!out) return;
  const line = document.createElement('div');
  line.className = `line ${tone}`;
  line.textContent = text;
  out.appendChild(line);
}

function heading(text: string): void {
  if (!out) return;
  const h = document.createElement('h2');
  h.textContent = text;
  out.appendChild(h);
}

const typeOf = (c: RTCIceCandidate): string | undefined => c.type ?? / typ (\w+)/.exec(c.candidate)?.[1];
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Gather ICE candidates for up to 7 seconds; returns the candidate types found. */
async function probe(servers: RTCIceServer[]): Promise<{ found: Set<string>; error: string | null }> {
  const found = new Set<string>();
  let pc: RTCPeerConnection | null = null;
  try {
    pc = new RTCPeerConnection({ iceServers: servers });
    pc.createDataChannel('probe');
    const conn = pc;
    conn.onicecandidate = (e): void => {
      const type = e.candidate?.candidate ? typeOf(e.candidate) : undefined;
      if (type) found.add(type);
    };
    await conn.setLocalDescription(await conn.createOffer());
    await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, GATHER_MS);
      conn.onicegatheringstatechange = (): void => {
        if (conn.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
      };
    });
    return { found, error: null };
  } catch (e) {
    return { found, error: messageOf(e) };
  } finally {
    pc?.close();
  }
}

/** Waits until the connection has an address on the relay (true), or has none after 7 seconds (false). */
function onRelay(pc: RTCPeerConnection): Promise<boolean> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), GATHER_MS);
    const end = (yes: boolean): void => { clearTimeout(timer); resolve(yes); };
    pc.addEventListener('icecandidate', e => { if (e.candidate?.candidate && typeOf(e.candidate) === 'relay') end(true); });
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') end(false); });
  });
}

/**
 * Links this page with itself through the relay and sends a few messages round. Each goes to the relay and back twice, so half
 * of the quickest is the way from here to the relay and back in ms. `ms` is null if the relay answers but links nothing.
 */
async function tryRelay(server: RTCIceServer): Promise<{ answers: boolean; ms: number | null; error: string | null }> {
  const both: RTCPeerConnection[] = [];
  let answers = false;
  try {
    const config: RTCConfiguration = { iceServers: [server], iceTransportPolicy: 'relay' };
    const one = new RTCPeerConnection(config);
    const two = new RTCPeerConnection(config);
    both.push(one, two);
    const channel = one.createDataChannel('trip');
    two.ondatachannel = (e): void => { e.channel.onmessage = (m): void => e.channel.send(m.data as string); };

    const first = onRelay(one);
    await one.setLocalDescription(await one.createOffer());
    if (!(await first)) return { answers, ms: null, error: null };
    answers = true;
    const second = onRelay(two);
    await two.setRemoteDescription(one.localDescription!);
    await two.setLocalDescription(await two.createAnswer());
    if (!(await second)) return { answers, ms: null, error: null };
    await one.setRemoteDescription(two.localDescription!);

    const ms = await new Promise<number | null>(resolve => {
      let best = Infinity;
      let sent = 0;
      let at = 0;
      const send = (): void => { sent++; at = performance.now(); channel.send(String(sent)); };
      const timer = setTimeout(() => resolve(Number.isFinite(best) ? best / 2 : null), TRIP_MS);
      channel.onmessage = (): void => {
        best = Math.min(best, performance.now() - at);
        if (sent < PINGS) send(); else { clearTimeout(timer); resolve(best / 2); }
      };
      channel.onopen = send;
    });
    return { answers, ms, error: null };
  } catch (e) {
    return { answers, ms: null, error: messageOf(e) };
  } finally {
    for (const pc of both) pc.close();
  }
}

const describeFound = (found: Set<string>): string => (found.size ? [...found].sort().join(', ') : 'nothing');
const urlsOf = (s: RTCIceServer): string[] => [s.urls].flat();
const isTurn = (s: RTCIceServer): boolean => urlsOf(s).some(u => /^turns?:/i.test(u));

/** Tries every address of these relays at the same time and writes a line for each; returns the fastest one's time. */
async function relayLines(label: string, servers: readonly RTCIceServer[]): Promise<{ answers: boolean; ms: number | null }> {
  const each = servers.filter(isTurn).flatMap(s => urlsOf(s).map(url => ({ url, result: tryRelay({ ...s, urls: [url] }) })));
  let answers = false;
  let ms: number | null = null;
  for (const { url, result } of each) {
    const r = await result;
    const text = r.ms !== null ? `${Math.round(r.ms)} ms from here to the relay and back`
      : r.answers ? 'answers, but its speed could not be measured' : 'no answer';
    say(`${label}  ${url}: ${text}${r.error ? ` (error: ${r.error})` : ''}`, r.answers ? 'ok' : 'bad');
    answers ||= r.answers;
    if (r.ms !== null) ms = Math.min(ms ?? Infinity, r.ms);
  }
  return { answers, ms };
}

async function run(): Promise<void> {
  if (!out) return;
  out.textContent = '';
  say(`Browser: ${navigator.userAgent}`);
  if (typeof RTCPeerConnection === 'undefined') {
    say('This browser cannot make direct browser-to-browser connections (WebRTC is missing or turned off). Online play will not work in it.', 'bad');
    return;
  }

  heading('Our own relay');
  if (OWN_RELAY_PROBLEM === 'empty') say('Not set up. The instructions are at the top of src/net/relay.ts.', 'warn');
  else if (OWN_RELAY_PROBLEM) say(`Filled in, but NOT USED because something is wrong: ${OWN_RELAY_PROBLEM}`, 'bad');
  const own = await relayLines('our relay', OWN_RELAY ? [OWN_RELAY] : []);

  heading('The spare relays');
  say(own.answers ? 'Used only while our own relay does not answer.' : 'In use now.');
  const spare = await relayLines('spare relay', iceServers(false));

  heading('Public rooms');
  // (They use this one and nothing else, whatever the other lines say: docs/public-rooms.md.)
  const open = await relayLines('relay of public rooms', SPARE ? [SPARE] : []);
  say(open.answers ? 'Public rooms work from this device.' : 'Public rooms do not work at the moment: they go over this relay and nothing else. Rooms with a code do not need it.', open.answers ? 'ok' : 'warn');

  heading('This network');
  const servers = iceServers(own.answers);
  const all = await probe(servers);
  say(`Everything the game uses together: ${describeFound(all.found)}${all.error ? ` (error: ${all.error})` : ''}`,
    all.found.has('relay') || all.found.has('srflx') ? 'ok' : 'bad');
  for (const s of (own.answers ? servers : PUBLIC_ICE_SERVERS).filter(x => !isTurn(x))) {
    const r = await probe([s]);
    say(`address finder (STUN)  ${urlsOf(s).join(', ')}: ${describeFound(r.found)}${r.error ? ` (error: ${r.error})` : ''}`, r.found.has('srflx') ? 'ok' : 'bad');
  }

  heading('Result');
  const used = own.answers ? own : spare;
  if (used.answers) {
    const speed = used.ms === null ? '' : ` A message from one player to another in this house takes about ${Math.round(used.ms)} ms through it.`;
    say(`The game uses ${own.answers ? 'our own relay' : 'a spare relay'} where there is no direct link, and it answers.${speed}`, 'ok');
    say('An internet game with a room code should work from this device, even on the same wifi as other players.', 'ok');
  } else if (all.found.has('srflx')) {
    say('Direct connections only: this network\'s public address was found, but no relay answered. An internet game works with most other players, but may fail between players on the same wifi or behind strict routers.', 'warn');
  } else {
    say('Local addresses only. An internet game will not work from this network: a firewall, VPN, or browser setting is blocking it. Try another network, such as a phone on mobile data.', 'bad');
  }
}

const again = document.getElementById('again') as HTMLButtonElement | null;
async function runOnce(): Promise<void> {
  if (again?.disabled) return;
  if (again) again.disabled = true;
  try { await run(); } finally { if (again) again.disabled = false; }
}
again?.addEventListener('click', () => { void runOnce(); });
void runOnce();
