import { describe, expect, it } from 'vitest';
import type { Found } from '../../app/publicList';
import type { ChatEntry, Room } from '../../session/room';
import { sayText } from '../../session/phrases';
import type { SayId } from '../../session/phrases';
import { EmojiPops, POP_MS } from '../emojiPops';
import { listNote, listTrouble, publicNoteText, refreshText } from '../publicText';

const found = (o: Partial<Found> = {}): Found => ({ rooms: [], others: 0, known: true, asking: false, error: null, resting: false, ...o });

describe('the words in the list of public rooms', () => {
  it('say why it is not there, and that rooms with a code work', () => {
    for (const e of ['FULL', 'OFFLINE', 'DENIED', 'FAILED'] as const) expect(listNote(found({ error: e, resting: true }))).toEqual({ text: listTrouble(e), hint: 'Rooms with a code work as always.' });
    expect(listTrouble('FULL')).toContain('until tomorrow');
  });
  it('tell an empty list from one that is not known yet and from rooms of another version', () => {
    expect(listNote(found({ known: false }))!.text).toBe('Looking for rooms…');
    expect(listNote(found())).toEqual({ text: 'No public room has a free seat at the moment.', hint: 'Open one yourself, and others can find it here.' });
    const other = listNote(found({ others: 1 }))!;
    expect(other.text).toBe('No room runs your version of the game.');
    expect(other.hint).toMatch(/^One room runs another version/);
    expect(listNote(found({ others: 3, rooms: [{} as never] }))!.text).toMatch(/^3 rooms run another version/);
    expect(listNote(found({ rooms: [{} as never] }))).toBeNull();
  });
  it('say whether it comes anew by itself', () => {
    expect(refreshText(found())).toBe('Refreshes by itself');
    expect(refreshText(found({ resting: true }))).toContain('Press Refresh');
  });
  it('tell the host, and only the host, how the room stands in the list', () => {
    expect(publicNoteText(true, 'listed', null)).toContain('is in the list');
    expect(publicNoteText(true, 'signed-out', null)).toContain('not signed in');
    expect(publicNoteText(true, 'idle', null)).toContain('taken out of the list');
    expect(publicNoteText(true, 'failed', 'DENIED')).toContain(listTrouble('DENIED'));
    expect(publicNoteText(false, null, null)).not.toContain('list');
  });
});

describe('emoji at the seat or over the rig', () => {
  const said = (id: number, seat: number | null, say?: SayId): ChatEntry => ({ id, seat, text: say ? sayText(say) : 'x', ...(say ? { say } : {}) }) as ChatEntry;
  const room = (chat: ChatEntry[], open = true): Room => ({ code: 'KQMTV', chat, ...(open ? { public: true } : {}) }) as Room;

  it('show for a moment, the newest of each seat, and phrases do not', () => {
    const p = new EmojiPops();
    p.look(room([]), false, 0);
    expect(p.look(room([said(1, 0, 'e-up'), said(2, 1, 'hello')]), false, 1000)).toBe(true);
    expect([p.of(0), p.of(1)]).toEqual([sayText('e-up'), null]);
    p.look(room([said(1, 0, 'e-up'), said(2, 1, 'hello'), said(3, 0, 'e-fire')]), false, 2000);
    expect(p.pops).toHaveLength(1);
    expect(p.of(0)).toBe(sayText('e-fire'));
    expect(p.look(room([said(3, 0, 'e-fire')]), false, 2000 + POP_MS)).toBe(true);
    expect(p.pops).toEqual([]);
  });
  it('of before this page came do not show, nor any while the chat is muted, nor in a room with a code', () => {
    const p = new EmojiPops();
    p.look(room([said(5, 0, 'e-up')]), false, 0);
    expect(p.pops).toEqual([]);
    p.look(room([said(6, 0, 'e-up')]), true, 10);
    p.look(room([said(6, 0, 'e-up')]), false, 20);
    expect(p.pops).toEqual([]);
    p.look(room([said(7, 0, 'e-up')]), false, 30);
    expect(p.pops).toHaveLength(1);
    p.look(room([said(7, 0, 'e-up')]), true, 40);
    expect(p.pops).toEqual([]);
    const c = new EmojiPops();
    c.look(room([], false), false, 0);
    c.look(room([said(1, 0, 'e-up')], false), false, 1);
    expect(c.pops).toEqual([]);
  });

  const sent = (id: number, seat: number, say: SayId, key: string): ChatEntry => ({ ...said(id, seat, say), key }) as ChatEntry;
  it('one\'s own shows when it is sent, and the host\'s copy of it is neither a second one nor a longer one', () => {
    const p = new EmojiPops();
    p.look(room([]), false, 0);
    expect(p.look(room([sent(1, 1, 'e-up', 'a')]), false, 100)).toBe(true);
    const [pop] = p.pops;
    expect(p.look(room([said(1, 0, 'e-fire'), sent(2, 1, 'e-up', 'a')]), false, 200)).toBe(true);
    expect([p.of(0), p.of(1)]).toEqual([sayText('e-fire'), sayText('e-up')]);
    expect(p.look(room([said(1, 0, 'e-fire'), said(2, 1, 'e-up')]), false, 440)).toBe(false);
    expect(p.pops).toContain(pop);
    // The same once more is another one.
    expect(p.look(room([said(1, 0, 'e-fire'), said(2, 1, 'e-up'), sent(3, 1, 'e-up', 'b')]), false, 900)).toBe(true);
    expect(p.of(1)).toBe(sayText('e-up'));
    expect(p.pops).not.toContain(pop);
  });
  it('one the host refuses goes again, and one under way when the screen changes does not start anew', () => {
    const p = new EmojiPops();
    p.look(room([]), false, 0);
    p.look(room([sent(1, 1, 'e-up', 'a')]), false, 100);
    expect(p.look(room([]), false, 440)).toBe(true);
    expect(p.pops).toEqual([]);
    const next = new EmojiPops();
    next.look(room([sent(1, 1, 'e-up', 'a')]), false, 100);
    expect(next.look(room([said(1, 1, 'e-up')]), false, 300)).toBe(false);
    expect(next.pops).toEqual([]);
  });
});
