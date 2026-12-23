import { describe, expect, it } from 'vitest';
import { BOT_NAMES, botName } from '../botLevels';

describe('names of bots', () => {
  it('are short, all different, and never one that somebody at the table has', () => {
    expect(new Set(BOT_NAMES.map(n => n.toLowerCase())).size).toBe(24);
    for (const n of BOT_NAMES) expect(n.length).toBeLessThanOrEqual(8);
    const table: string[] = [];
    for (let i = 0; i < 30; i++) { const n = botName(table, i * 7); expect(table).not.toContain(n); table.push(n); }
    expect(botName([' BOLT '], 0)).toBe('Gasket');
    expect(botName([], 24)).toBe('Bolt');
  });
});
