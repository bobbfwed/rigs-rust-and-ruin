// A small stand-in for the browser's Web Locks API (navigator.locks), as the same-browser host uses
// it: one holder per name, `ifAvailable` answered with null when the name is held, and the lock
// released when the callback's promise ends. Shared by the "tabs" of a test, as one browser's is.

import type { HostLocks } from '../local';

export class MemoryLocks implements HostLocks {
  readonly held = new Set<string>();

  request(name: string, _options: { ifAvailable: true }, callback: (lock: unknown) => Promise<void> | void): Promise<unknown> {
    if (this.held.has(name)) return Promise.resolve().then(() => callback(null));
    this.held.add(name);
    return Promise.resolve()
      .then(() => callback({ name }))
      .finally(() => { this.held.delete(name); });
  }

  /** Hold `name` as another tab would, until the returned function is called. */
  holdElsewhere(name: string): () => void {
    let release = (): void => undefined;
    void this.request(name, { ifAvailable: true }, () => new Promise<void>(r => { release = r; }));
    return () => release();
  }
}
