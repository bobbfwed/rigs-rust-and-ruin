// Which Firebase project keeps the accounts. With null instead of one the game knows no accounts and shows nothing of them.

export interface AccountConfig { apiKey: string; authDomain: string; projectId: string; appId: string }

/**
 * To use another project, put the four values here that the Firebase console shows under Project settings, General, Your apps
 * (there is more in `firebaseConfig` there; only these four are used):
 *   { apiKey: '...', authDomain: '....firebaseapp.com', projectId: '...', appId: '1:...:web:...' }
 * They are public by design: every player's browser gets them, and they only say which project is meant. What protects the saves are the
 * rules in firestore.rules and the list of addresses that may sign in (console, Authentication, Settings, Authorized domains).
 */
export const ACCOUNT_CONFIG: AccountConfig | null = {
  apiKey: 'AIzaSyDjXAGc0WOpkh2hRLD0LtuQ87qYUnP3l0I',
  authDomain: 'rigs-rust-and-ruin.firebaseapp.com',
  projectId: 'rigs-rust-and-ruin',
  appId: '1:488104695502:web:a88fa06a084c056f55a29f',
};

/** Where Firebase's stand-ins on this computer listen (tools/account-rules.mjs starts them). Not their usual ports, which other projects use. */
export const EMULATORS = { host: '127.0.0.1', auth: 9399, firestore: 8399 } as const;
export type Emulators = { host: string; auth: number; firestore: number };

export interface AccountPlace { config: AccountConfig; emulators: Emulators | null }

/** A project whose name starts with "demo-" exists nowhere: the SDK and the stand-ins can never reach a real one with it. */
export const DEMO_CONFIG: AccountConfig = { apiKey: 'demo-key', authDomain: 'demo-rrr.firebaseapp.com', projectId: 'demo-rrr', appId: 'demo-app' };

/** Null: there are no accounts here. While developing, `?account=emulator` in the address uses the stand-ins; the built game does not know that way. */
export function accountPlace(search: string = globalThis.location?.search ?? ''): AccountPlace | null {
  if (import.meta.env.DEV && new URLSearchParams(search).get('account') === 'emulator') return { config: DEMO_CONFIG, emulators: EMULATORS };
  return ACCOUNT_CONFIG && { config: ACCOUNT_CONFIG, emulators: null };
}
