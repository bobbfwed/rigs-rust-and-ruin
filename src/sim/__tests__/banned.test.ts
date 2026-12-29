/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Every browser must compute the same battle, so the simulation may only use arithmetic that is
// rounded the same everywhere. These are the things that are not (see CLAUDE.md, "Determinism").
const BANNED: [string, RegExp][] = [
  ['Math.random', /Math\s*\.\s*random/],
  ['Math.sin / cos / tan and their inverses', /Math\s*\.\s*a?(sin|cos|tan)h?\b/],
  ['Math.atan2', /Math\s*\.\s*atan2/],
  ['Math.pow', /Math\s*\.\s*pow/],
  ['the ** operator', /\*\*/],
  ['Math.exp / expm1', /Math\s*\.\s*expm?1?\b/],
  ['Math.log', /Math\s*\.\s*log/],
  ['Math.hypot', /Math\s*\.\s*hypot/],
  ['Math.cbrt', /Math\s*\.\s*cbrt/],
  ['Date', /\bDate\b/],
  ['performance', /\bperformance\b/],
  ['a destructured or aliased Math', /=\s*Math\s*[;,)\n]|\{[^}]*\}\s*=\s*Math\b/],
];

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

describe('the simulation folder', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
  // (The missions are only data, but data that is worked out must come out the same everywhere as well.)
  const files = [...readdirSync(dir), ...readdirSync(join(dir, 'missions')).map((f) => `missions/${f}`)].filter((f) => f.endsWith('.ts'));

  it('has the files this test expects to scan', () => {
    for (const f of ['physics.ts', 'terrain.ts', 'fixed.ts', 'constants.ts', 'maps.ts', 'mission.ts', 'missions/index.ts']) expect(files).toContain(f);
  });

  it('uses none of the functions that differ between browsers', () => {
    const found: string[] = [];
    for (const f of files) {
      const code = stripComments(readFileSync(join(dir, f), 'utf8'));
      const lines = code.split('\n');
      for (let i = 0; i < lines.length; i++) {
        for (const [name, re] of BANNED) if (re.test(lines[i]!)) found.push(`${f}:${i + 1} uses ${name}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('would catch them', () => {
    const bad = ['x = Math.sin(a)', 'Math.random()', 'a ** 2', 'Math.atan2(y, x)', 'Math.hypot(a, b)', 'Date.now()', 'performance.now()', 'const { sin } = Math;', 'const M = Math;'];
    for (const line of bad) expect(BANNED.some(([, re]) => re.test(line))).toBe(true);
    for (const ok of ['Math.sqrt(x)', 'Math.imul(a, b)', 'Math.floor(x) * 2', 'sinDeg(30)', 'update(x)']) expect(BANNED.some(([, re]) => re.test(ok))).toBe(false);
  });
});
