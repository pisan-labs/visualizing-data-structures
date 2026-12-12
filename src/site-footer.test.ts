import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The HintWise footer, as the platform session sent it (footerHtml('stepwise')). Its wording is the
// owner's; when it changes, the platform sends the new markup and its sha256, and both change here.
const FOOTER_SHA256 = 'd9ca1fa1795bc364e33a41929ba0636115edc5e782eee3dcb69419dc8395c680';

describe('the HintWise footer', () => {
  const bytes = readFileSync(new URL('../scripts/site-footer.html', import.meta.url));

  it('is the platform markup, byte for byte', () => {
    expect(bytes.length).toBe(2220);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(FOOTER_SHA256);
  });

  it('is one declarative shadow root, marked for the build check', () => {
    const html = bytes.toString('utf8');
    expect(html.startsWith('<site-footer data-site-footer><template shadowrootmode="open">')).toBe(
      true,
    );
    expect(html.split('data-site-footer')).toHaveLength(2);
  });

  it('carries the HintWise mark (added to the shared footer on 11 November)', () => {
    const html = bytes.toString('utf8');
    expect(html.split('class="mark"')).toHaveLength(2);
    expect(html).toContain('aria-hidden="true"');
  });
});
