// Other games of the same author live on the same web origin, and that origin's storage, caches, locks
// and channels are shared. So every name this game puts there starts with its own prefix, and none of the
// names of the game this code was taken from is left anywhere.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|js|css|html|webmanifest|svg)$/.test(name) && name !== 'ownNames.test.ts' ? [p] : [];
  });
}

const OURS = ['src/net', 'src/session', 'src/online', 'src/ui', 'src/app', 'public'].flatMap(d => files(join(ROOT, d)));
const all = [...OURS, join(ROOT, 'index.html'), join(ROOT, 'net-check.html'), join(ROOT, 'vite.config.ts')]
  .map(p => ({ p: p.slice(ROOT.length), text: readFileSync(p, 'utf8') }));

describe('names on the shared web origin', () => {
  it('no file holds a prefix of the other game', () => {
    expect(all.length).toBeGreaterThan(60);
    const old = /factory.?spaghetti|\bfsgame\b|\bx-fs\b|['"`/]fs[-.:_]/i;
    expect(all.filter(f => old.test(f.text)).map(f => f.p)).toEqual([]);
  });

  it('every storage key, channel, lock and cache name starts with rrr', () => {
    const used = /(?:_KEY\s*=|new BroadcastChannel\(|locks\.request\(|PREFIX\s*=|LOCK[A-Z_]*\s*=)\s*['"`]([^'"`]*)/g;
    const names = all.filter(f => !f.p.includes('__tests__')).flatMap(f => [...f.text.matchAll(used)].map(m => m[1]!));
    expect(names.length).toBeGreaterThan(3);
    expect(names.filter(n => !/^(rrr[-.]|\$\{)/.test(n))).toEqual([]);
  });
});
