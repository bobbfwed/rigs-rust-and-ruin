// The chat's "Mute" switch: off by default, remembered on the device under rrr.chatMute, a flip
// heard at once by every listener; storage that fails never throws.

import { afterEach, describe, it, expect, vi } from 'vitest';

function memory(init: Record<string, string> = {}): { getItem(k: string): string | null; setItem(k: string, v: string): void; data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k: string): string | null => data[k] ?? null, setItem: (k: string, v: string): void => { data[k] = v; } };
}
const broken = { getItem(): string | null { throw new Error('blocked'); }, setItem(): void { throw new Error('blocked'); } };

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('the chat mute preference', () => {
  it('is off by default, and off when storage fails', async () => {
    const { loadChatMute, saveChatMute } = await import('../chat/mutePref');
    expect(loadChatMute(memory())).toBe(false);
    expect(loadChatMute(null)).toBe(false);
    expect(loadChatMute(broken)).toBe(false);
    expect(loadChatMute(memory({ 'rrr.chatMute': 'maybe' }))).toBe(false);
    expect(() => saveChatMute(broken, true)).not.toThrow();
  });

  it('remembers the choice under rrr.chatMute', async () => {
    const { CHAT_MUTE_KEY, loadChatMute, saveChatMute } = await import('../chat/mutePref');
    const m = memory();
    saveChatMute(m, true);
    expect(m.data[CHAT_MUTE_KEY]).toBe('on');
    expect(loadChatMute(m)).toBe(true);
    saveChatMute(m, false);
    expect(m.data[CHAT_MUTE_KEY]).toBe('off');
    expect(loadChatMute(m)).toBe(false);
  });

  it('on this device: follows the stored choice, and a flip takes effect at once for every listener', async () => {
    const store = memory({ 'rrr.chatMute': 'on' });
    vi.stubGlobal('localStorage', store);
    const pref = await import('../chat/mutePref');
    expect(pref.chatMuted()).toBe(true);
    let heard = 0;
    const off = pref.onChatMuteChange(() => { heard++; });
    pref.setChatMuted(false);
    expect(pref.chatMuted()).toBe(false);
    expect(store.data['rrr.chatMute']).toBe('off');
    expect(heard).toBe(1);
    off();
    pref.setChatMuted(true);
    expect(heard).toBe(1);
    expect(pref.chatMuted()).toBe(true);
  });
});
