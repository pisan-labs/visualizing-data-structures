import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The light and dark mode switch: HintWise's shared switch (pisanuw/claude-built-apps
// platform/src/theme/, README "The values"). src/lib/hw-theme.js is a copy, byte for byte, and
// the head script in index.html is the platform's snippet, unchanged.
const HW_THEME_SHA256 = '8e78682bb6c0f0a30c20687122363ec3a5bf020df14faaa5235a99d065d71d9c';
const THEME_INIT_CSP = "'sha256-GhyjaPQKUCt6Zif2GMbTG7M6cUY6iW77/obk7CBvquk='";

const sha = (s: string | Buffer, enc: 'hex' | 'base64') =>
  createHash('sha256').update(s).digest(enc);
const read = (path: string) => readFileSync(path, 'utf8');
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const html = read('index.html');
const css = strip(read('src/app.css'));

// The dark set, twice: for the switch's attribute and for the device setting, both screen-only.
const ATTR = /@media\s+screen\s*\{\s*:root\[data-theme=['"]dark['"]\]\s*\{([^}]*)\}\s*\}/;
const DEVICE =
  /@media\s+screen\s+and\s+\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme=['"]light['"]\]\)\s*\{([^}]*)\}\s*\}/;
const CONTRAST = /@media\s+screen\s*\{\s*:root\[data-contrast=['"]high['"]\]\s*\{([^}]*)\}\s*\}/;

describe('the light and dark mode switch', () => {
  it('src/lib/hw-theme.js is the platform copy, unchanged', () => {
    expect(sha(readFileSync('src/lib/hw-theme.js'), 'hex')).toBe(HW_THEME_SHA256);
  });

  it('the head script runs first in <head>, before any stylesheet, unchanged', () => {
    const head = html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>'));
    const m = head.match(/<script>([^<]*hw-theme[^<]*)<\/script>/);
    expect(m).not.toBeNull();
    expect(`'sha256-${sha(m![1]!, 'base64')}'`).toBe(THEME_INIT_CSP);
    // Only comments before it.
    expect(
      head
        .slice(0, head.indexOf(m![0]))
        .replace(/<!--[\s\S]*?-->/g, '')
        .trim(),
    ).toBe('');
    const stylesheet = head.search(/<link[^>]+stylesheet|<style/);
    expect(stylesheet === -1 || head.indexOf(m![0]) < stylesheet).toBe(true);
  });

  it('main.ts defines the switch first and links the stylesheet as a file', () => {
    // Vite links an imported stylesheet in the head, after the snippet; one added by the script
    // would leave the first paint unstyled, in the device's colours.
    const main = read('src/main.ts');
    const imports = [...main.matchAll(/^import .*$/gm)].map((m) => m[0]);
    expect(imports[0]).toBe("import './lib/hw-theme.js';");
    expect(main).toMatch(/^import '\.\/app\.css';$/m);
    expect(main).not.toMatch(/createElement\(\s*['"]style['"]/);
  });

  it('the header has one switch, before the account controls; the theme menu is gone', () => {
    const app = read('src/ui/App.svelte');
    const header = app.slice(app.indexOf('<header class="site">'), app.indexOf('</header>'));
    expect(header.match(/<hw-theme-toggle\b/g)).toHaveLength(1);
    expect(header.indexOf('<hw-theme-toggle')).toBeLessThan(header.indexOf('<AccountMenu'));
    expect(app).not.toMatch(/name: 'Theme'|<select[^>]*\bvalue=\{prefs\.theme\}/);
  });

  it('high contrast is a checkbox in the header, right before the switch, and only there', () => {
    // Where the theme menu was: the third Tab stop, after the skip link and the home link.
    const app = read('src/ui/App.svelte');
    const header = app.slice(app.indexOf('<header class="site">'), app.indexOf('</header>'));
    const box = /type="checkbox"\s+checked=\{prefs\.theme === 'contrast'\}/;
    expect(header).toMatch(box);
    expect(app.match(new RegExp(box.source, 'g'))).toHaveLength(1);
    const at = header.search(box);
    expect(at).toBeLessThan(header.indexOf('<hw-theme-toggle'));
    expect(header.slice(at, header.indexOf('<hw-theme-toggle'))).not.toMatch(
      /<(a|button|input|select)\b(?![^>]*type="checkbox")/,
    );
    // Its name is "High contrast" at every width (the phone's shorter "Contrast" is hidden from
    // assistive technology), and it is 44px tall.
    expect(header).toMatch(/<span class="long">High contrast<\/span>/);
    expect(header).toMatch(/<span class="short" aria-hidden="true"/);
    expect(app).toMatch(/\.contrast \{[^}]*min-height: 44px/);
    // Turning it off goes back to the choice it replaced.
    expect(app).toMatch(/writeJson\(CONTRAST_FROM, prefs\.theme\)/);
  });

  it("only the reader's click makes a choice: no theme-change listener writes one", () => {
    const app = read('src/ui/App.svelte');
    // Another tab's change is followed from storage, never written back here; the device's
    // setting moving the switch (hw-themechange) is not the reader's choice.
    expect(app).toMatch(/addEventListener\('storage', follow\)/);
    expect(app).toMatch(/followStoredPref\('theme'\)/);
    expect(app).not.toMatch(/addEventListener\('hw-themechange', (?!fix\b)/);
  });

  it("a stored high contrast choice is applied before the first paint, by StepWise's own step", () => {
    const head = html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>'));
    const scripts = [...head.matchAll(/<script>([^<]*)<\/script>/g)];
    const own = scripts.find((m) => m[1]!.includes('stepwise:theme'));
    expect(own).toBeTruthy();
    // After the platform's snippet, before any stylesheet, and the snippet itself unchanged.
    expect(head.indexOf(own![0])).toBeGreaterThan(head.indexOf(scripts[0]![0]));
    const stylesheet = head.search(/<link[^>]+stylesheet|<style/);
    expect(stylesheet === -1 || head.indexOf(own![0]) < stylesheet).toBe(true);
    expect(own![1]).toContain(`localStorage.getItem('stepwise:theme')==='"contrast"'`);
    expect(own![1]).toContain("setAttribute('data-contrast','high')");
    expect(own![1]).toContain("setAttribute('data-theme','dark')");
    expect(own![1]).toMatch(/^try\{/);
  });

  it('the two dark blocks hold the same values', () => {
    const block = (re: RegExp) => css.match(re)?.[1]?.replace(/\s+/g, ' ').trim();
    expect(block(ATTR)).toBeTruthy();
    expect(block(DEVICE)).toBe(block(ATTR));
  });

  it('prints with the light set and without the switch', () => {
    expect(css).toMatch(ATTR);
    expect(css).toMatch(DEVICE);
    expect(css).toMatch(CONTRAST);
    // High contrast is drawn over the dark mode, so it comes after both dark blocks.
    expect(css.search(CONTRAST)).toBeGreaterThan(css.search(ATTR));
    expect(css.search(CONTRAST)).toBeGreaterThan(css.search(DEVICE));
    const rest = css.replace(ATTR, '').replace(DEVICE, '').replace(CONTRAST, '');
    expect(rest).not.toMatch(/data-theme|data-contrast|prefers-color-scheme/);
    const print = [...css.matchAll(/@media\s+print\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)]
      .map((m) => m[1])
      .join('\n');
    expect(print).toMatch(/(?:^|[\s,}])hw-theme-toggle\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  });

  it("the account menu's theme rules are for screens only", () => {
    const menu = strip(read('src/ui/AccountMenu.svelte'));
    const style = menu.slice(menu.indexOf('<style>'));
    const outside = style
      .replace(/@media\s+screen\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
      .replace(
        /@media\s+screen\s+and\s+\(prefers-color-scheme:\s*dark\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
        '',
      );
    expect(outside).not.toMatch(/data-theme|prefers-color-scheme/);
    expect(menu).not.toMatch(/data-theme=['"]contrast['"]/);
  });

  describe('the palette', () => {
    const tokens = (block: string | undefined): Record<string, string> =>
      Object.fromEntries(
        [...(block ?? '').matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]),
      );
    const light = tokens(css.match(/:root\s*\{([^}]*)\}/)?.[1]);
    const dark = { ...light, ...tokens(css.match(ATTR)?.[1]) };
    const contrast = { ...dark, ...tokens(css.match(CONTRAST)?.[1]) };
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lum = (c: number[]) => {
      const [r, g, b] = c
        .map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
        number,
        number,
        number,
      ];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    };
    const share = Number(read('src/lib/hw-theme.js').match(/currentColor (\d+)%/)![1]) / 100;

    it("meets contrast in every theme: text, field edges and the switch's outline", () => {
      for (const [theme, t] of [
        ['light', light],
        ['dark', dark],
        ['contrast', contrast],
      ] as const) {
        const pairs: [string, string, number][] = [
          ['--text', '--bg', 4.5],
          ['--text', '--surface', 4.5],
          ['--text-2', '--surface', 4.5],
          ['--text-2', '--bg', 4.5],
          ['--accent-text', '--accent', 4.5],
          ['--line-strong', '--surface', 3],
        ];
        for (const [fg, bg, min] of pairs)
          expect(
            ratio(rgb(t[fg]!), rgb(t[bg]!)),
            `${theme}: ${fg} on ${bg}`,
          ).toBeGreaterThanOrEqual(min);
        // The header is --text on --surface.
        const [text, bg] = [rgb(t['--text']!), rgb(t['--surface']!)];
        const outline = text.map((v, i) => share * v + (1 - share) * bg[i]!);
        expect(ratio(outline, bg), `${theme}: the switch's outline`).toBeGreaterThanOrEqual(3);
      }
    });
  });
});
