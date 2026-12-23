// "Mute" in the chat panel, remembered on this device. While muted, a chat message from someone
// else shows no line on the screen and no unread count on the chat button; messages still arrive and can be read
// by opening the chat. Default: not muted.

export const CHAT_MUTE_KEY = 'rrr.chatMute';

interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** The stored choice, or "not muted" when there is none (or storage fails). */
export function loadChatMute(storage: KeyValue | null | undefined): boolean {
  try {
    return storage?.getItem(CHAT_MUTE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveChatMute(storage: KeyValue | null | undefined, on: boolean): void {
  try { storage?.setItem(CHAT_MUTE_KEY, on ? 'on' : 'off'); } catch { /* private mode, quota: this visit only */ }
}

// ── This device ──────────────────────────────────────────────────────────────────────────────────

let chosen: boolean | null = null;
const listeners = new Set<() => void>();

function storage(): KeyValue | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

/** Whether chat is muted on this device now. */
export function chatMuted(): boolean {
  return chosen ?? loadChatMute(storage());
}

/** The player flipped the switch: remember it and tell every listener at once. */
export function setChatMuted(on: boolean): void {
  chosen = on;
  saveChatMute(storage(), on);
  for (const fn of [...listeners]) fn();
}

export function onChatMuteChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
