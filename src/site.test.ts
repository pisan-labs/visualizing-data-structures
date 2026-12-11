import { describe, expect, it } from 'vitest';
import { readyLine } from './site';
import { families, isLive } from './viz/catalog';

describe('the home page count', () => {
  it('says the rest are on the way only while some pages are not ready', () => {
    expect(readyLine(270, 275)).toBe(
      '270 of 275 visualizations are ready. The rest are on the way.',
    );
    expect(readyLine(274, 275)).toContain('The rest are on the way.');
    expect(readyLine(275, 275)).toBe('275 of 275 visualizations are ready.');
  });

  it('matches the catalog today', () => {
    const total = families.reduce((n, f) => n + f.items.length, 0);
    const live = families.reduce((n, f) => n + f.items.filter((i) => isLive(i.id)).length, 0);
    const line = readyLine(live, total);
    expect(line.startsWith(`${live} of ${total} `)).toBe(true);
    expect(line.includes('on the way')).toBe(live < total);
  });
});
