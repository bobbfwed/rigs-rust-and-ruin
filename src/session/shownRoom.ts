// What a guest's page shows while the host's answer is on its way: the room as the host last sent it, with this player's own unanswered
// commands applied to it. The host stays the only authority. Once it has answered, the command is taken out of here: either its room
// holds the change by now, or the host refused it and the page is back at the host's word.
//
// The checks are those of hostSession.ts (`command`, `onReady`, `onChat`), so that what is shown early is nearly always what the host
// will say. What it would refuse is not shown at all. The phase never changes here, and nothing in a room given to this file is changed.

import { cleanChatName, cleanChatText, nextChatId } from './chat';
import { sayText } from './phrases';
import type { ClientMsg } from './protocol';
import { cleanPublicName } from './publicRoom';
import type { ChatEntry, Room, Seat } from './room';
import { NAME_MAX, cleanName, sameName, stillIn } from './room';
import { dedupeName, namesInUse, unreadyOthers } from './seating';

/** A chat message of this page's player that the host has not answered yet. It stands after all others, under an id that may still change; `key` stays. */
export interface ChatOnTheWay extends ChatEntry { key: string }

/** (The host's messages never have a key: normalizeChat makes each of them anew.) */
export const onTheWay = (e: ChatEntry): e is ChatOnTheWay => 'key' in e;

/** What the host itself has in the chat. */
export const saidIn = (chat: readonly ChatEntry[]): ChatEntry[] => chat.filter(e => !onTheWay(e));

/**
 * Which of the messages that are no longer on the way (`gone`) the host's new ones (`fresh`) are: by sender and text, in order. One that
 * is missing in the answer was refused.
 */
export function landed(gone: readonly ChatOnTheWay[], fresh: readonly ChatEntry[]): Map<ChatEntry, ChatOnTheWay> {
  const open = [...gone], out = new Map<ChatEntry, ChatOnTheWay>();
  for (const e of fresh) {
    const i = open.findIndex(g => g.seat === e.seat && g.text === e.text && g.team === e.team);
    if (i >= 0) out.set(e, open.splice(i, 1)[0]!);
  }
  return out;
}

/** A command that waits for its answer. `at`: the host's clock when it was sent. */
export interface Waiting { msg: ClientMsg; at: number }
/** Who sent it. `name` counts for a visitor without a seat. */
export interface Sender { seat: number | null; name: string }

/** `room` with one command of this player applied as the host will do it; `room` itself when that changes nothing. */
export function applyOwn(room: Room, me: Sender, { msg, at }: Waiting): Room {
  const mine = me.seat === null ? undefined : room.seats[me.seat];
  const own = mine?.kind === 'human' ? mine : null, lobby = room.phase === 'lobby';
  switch (msg.t) {
    case 'ready': {
      if (!own || own.ready === msg.ready) return room;
      if (!lobby) {
        if (room.phase !== 'planning' || msg.round !== room.match?.round || !stillIn(room, own.index) || room.paused) return room;
        if (msg.ready && (!msg.plan || own.autopilot)) return room;
      }
      return patched(room, own, { ready: msg.ready });
    }
    case 'color': {
      if (!own || !lobby || own.color === msg.color) return room;
      const holder = room.seats.find(s => s.color === msg.color);
      if (holder?.kind === 'human') return room;
      // (An open seat or a bot takes the old colour in exchange.)
      return { ...room, seats: room.seats.map(s => (s === own ? { ...s, color: msg.color } : s === holder ? { ...s, color: own.color } : s)) };
    }
    case 'name': {
      const wanted = (room.public ? cleanPublicName : cleanName)(msg.name).slice(0, NAME_MAX).trim();
      if (!own || !lobby || !wanted) return room;
      const name = dedupeName(wanted, namesInUse(room, own.index));
      return name === own.name ? room : patched(room, own, { name });
    }
    case 'team': {
      if (!own || !lobby || !room.settings.teams || msg.seat !== own.index || own.team === msg.team) return room;
      return { ...room, seats: unreadyOthers(room.seats, room.hostSeat, own.index).map(s => (s.index === own.index ? { ...s, team: msg.team } : s)) };
    }
    case 'autopilot':
      if (!own || msg.seat !== own.index || msg.on || !own.autopilot) return room;
      return patched(room, own, { autopilot: false, botId: null });
    case 'chat':
    case 'say': {
      if ((msg.t === 'say') !== (room.public === true) || msg.id === undefined) return room;
      const text = msg.t === 'say' ? sayText(msg.say) : cleanChatText(msg.text);
      const toTeam = msg.team === true;
      if (!text || (me.seat !== null && !own) || (toTeam && (!own || !room.settings.teams))) return room;
      const name = own ? own.name : room.waiting.find(w => sameName(w.name, me.name))?.name ?? me.name;
      const entry: ChatOnTheWay = {
        id: nextChatId(room.chat), seat: own ? own.index : null, name: cleanChatName(name) || (own ? `Seat ${own.index + 1}` : 'Guest'), text,
        // (Never before the message above it: this page's idea of the host's clock is a moment behind.)
        at: Math.max(Math.round(at), room.chat.at(-1)?.at ?? 0), ...(toTeam ? { team: own!.team } : {}), ...(msg.t === 'say' ? { say: msg.say } : {}), key: msg.id,
      };
      // (None of the oldest goes for it yet: it would have to come back after a refusal.)
      return { ...room, chat: [...room.chat, entry] };
    }
    default:
      return room;
  }
}

function patched(room: Room, seat: Seat, patch: Partial<Seat>): Room {
  return { ...room, seats: room.seats.map(s => (s === seat ? { ...s, ...patch } : s)) };
}

/** The commands `applyOwn` knows. (A plan, a bet or a result changes nothing in the room that others may see.) */
const SHOWN: ReadonlySet<ClientMsg['t']> = new Set(['ready', 'color', 'name', 'team', 'autopilot', 'chat', 'say']);

/** This player's commands without an answer, in the order they were sent, and the room with them. */
export class OwnWaiting {
  private readonly list = new Map<string, Waiting>();
  private made: { from: Room; seat: number | null; room: Room } | null = null;

  add(id: string, msg: ClientMsg, at: number): void { if (SHOWN.has(msg.t)) { this.list.set(id, { msg, at }); this.made = null; } }
  /** Answered, or never to be answered. */
  drop(id: string): void { if (this.list.delete(id)) this.made = null; }

  /** `room` itself while nothing changes it, else an object that is made once for every change. */
  over(room: Room, me: Sender): Room {
    if (this.list.size === 0) return room;
    if (this.made?.from !== room || this.made.seat !== me.seat) {
      let out = room;
      for (const w of this.list.values()) out = applyOwn(out, me, w);
      this.made = { from: room, seat: me.seat, room: out };
    }
    return this.made.room;
  }
}
