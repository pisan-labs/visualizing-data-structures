import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { families } from '../viz/catalog';
import { vizzes } from '../viz/all';
import { splitLessons } from '../ui/lessons';
import {
  getMeta,
  gitDates,
  homeStatic,
  pathStatic,
  replaceOne,
  setMeta,
  sitemapXml,
  staticExplain,
  vizStatic,
  withoutAppLinks,
} from './pages';

const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

describe('setting a meta tag', () => {
  it('finds the description in index.html, written over three lines', () => {
    expect(indexHtml).toMatch(/<meta\n\s+name="description"\n\s+content="/);
    const html = setMeta(indexHtml, 'name', 'description', 'Queens & "rows"');
    expect(getMeta(html, 'name', 'description')).toBe('Queens &amp; &quot;rows&quot;');
    expect(html).not.toContain('step-by-step explanations');
    // Only the content changes; everything else in the page stays as it was.
    expect(html.replace('Queens &amp; &quot;rows&quot;', 'X')).toBe(
      indexHtml.replace(getMeta(indexHtml, 'name', 'description')!, 'X'),
    );
  });

  it('sets a tag on one line, and one with its attributes in another order', () => {
    const one = '<head><meta property="og:title" content="Old" /></head>';
    expect(setMeta(one, 'property', 'og:title', 'New')).toBe(
      '<head><meta property="og:title" content="New" /></head>',
    );
    const swapped = '<meta\tcontent = "Old"\n  name = "description">';
    expect(getMeta(setMeta(swapped, 'name', 'description', 'New'), 'name', 'description')).toBe(
      'New',
    );
  });

  it('does not confuse og:title with og:title:alt or a name with a property', () => {
    const html =
      '<meta property="og:title:alt" content="A" /><meta name="og:title" content="B" />' +
      '<meta property="og:title" content="C" />';
    const out = setMeta(html, 'property', 'og:title', 'D');
    expect(out).toContain('content="A"');
    expect(out).toContain('content="B"');
    expect(out).toContain('content="D"');
  });

  it('throws when the tag is missing, doubled, or has no content', () => {
    expect(() => setMeta('<head></head>', 'name', 'description', 'x')).toThrow(/found 0/);
    const two = '<meta name="description" content="a"><meta name="description" content="b">';
    expect(() => setMeta(two, 'name', 'description', 'x')).toThrow(/found 2/);
    expect(() => setMeta('<meta name="description">', 'name', 'description', 'x')).toThrow(
      /no content/,
    );
  });

  it('sets every tag the build sets in index.html', () => {
    for (const [attr, key] of [
      ['name', 'description'],
      ['property', 'og:title'],
      ['property', 'og:description'],
      ['property', 'og:url'],
    ] as const)
      expect(getMeta(setMeta(indexHtml, attr, key, 'v'), attr, key)).toBe('v');
  });
});

describe('replacing one thing in a page', () => {
  it('replaces exactly one match, with $ taken literally', () => {
    expect(replaceOne('<a></a>', '</a>', '$&$1</a>', 'end')).toBe('<a>$&$1</a>');
    expect(replaceOne('<title>Old</title>', /<title>[^<]*<\/title>/, '<title>N</title>', 't')).toBe(
      '<title>N</title>',
    );
  });

  it('throws on none or more than one', () => {
    expect(() => replaceOne('<p>', '</head>', 'x', '</head>')).toThrow(/one <\/head>.*found 0/);
    expect(() => replaceOne('<b><b>', /<b>/, 'x', 'b')).toThrow(/found 2/);
  });
});

describe('the static concept page', () => {
  it('drops app-only links: an example becomes its title, "Show me" goes', () => {
    const html = withoutAppLinks(
      '<p>Look at <a href="#example:worst">The worst case</a>. <a href="#play:worst">Show me</a></p>\n' +
        '<p><a href="#play:x">Show me</a></p>\n<p>See <a href="/bst/">the BST</a>.</p>\n',
    );
    expect(html).toBe(
      '<p>Look at <em>The worst case</em>. </p>\n<p>See <a href="/bst/">the BST</a>.</p>\n',
    );
  });

  it('keeps every lesson heading with the id the app gives it', () => {
    const md = [
      '# Stack',
      '',
      'Intro.',
      '',
      '## Push and pop',
      '',
      'Push puts it on top. [Show me](#play:push)',
      '',
      '```check',
      'Q: After push(1), push(2), what does `pop()` return?',
      '- 1',
      '* 2',
      '= Last in, first out.',
      '```',
      '',
      '| Op | Cost |',
      '|---|---|',
      '| push | O(1) |',
    ].join('\n');
    const html = staticExplain(md);
    expect(html).not.toContain('<h1');
    expect(html).toContain('<h2 id="lesson-push-and-pop">Push and pop</h2>');
    expect(html).toContain('<strong>Check:</strong> After push(1), push(2), what does <code>pop()');
    expect(html).toContain('<li>2</li>');
    // The answer and its explanation are for the app's check, not the static copy.
    expect(html).not.toContain('Last in, first out');
    expect(html).toContain('role="region" tabindex="0" aria-label="Table: Op, Cost"');
    expect(html).not.toContain('Show me');
  });

  it('carries every lesson of every page, and no link into the app', () => {
    for (const def of vizzes) {
      const html = vizStatic(def);
      expect(html.startsWith('<div class="prerendered" data-prerendered>')).toBe(true);
      expect(html).toContain('needs JavaScript');
      for (const l of splitLessons(def.explain.replace(/^# .*\n+/, '')))
        if (l.slug) expect(html, def.id).toContain(`id="lesson-${l.slug}"`);
      expect(html, def.id).not.toMatch(/href="#/);
      expect(html, def.id).not.toMatch(/<script|<[^>]*\son\w+=/i);
    }
  });
});

describe('the static lists', () => {
  const live = vizzes.map((d) => d.id);

  it('links every visualization from the home page, once each', () => {
    const html = homeStatic({ tagline: 'T', paths: [], families, live });
    for (const id of live) expect(html.split(`href="/${id}/"`).length - 1, id).toBe(1);
  });

  it('fails the build when the catalog does not list a page', () => {
    expect(() => homeStatic({ tagline: 'T', paths: [], families: [], live: ['bst'] })).toThrow(
      /does not list bst/,
    );
  });

  it('links each step of a path to its page', () => {
    const html = pathStatic(
      {
        id: 'p',
        title: 'A <path>',
        audience: 'All',
        blurb: 'B',
        intro: 'I',
        stages: [{ title: 'S', steps: [{ viz: 'bst', note: 'Trees & keys' }] }],
      },
      (v) => v.toUpperCase(),
    );
    expect(html).toContain('<h1>A &lt;path&gt;</h1>');
    expect(html).toContain('<li><a href="/bst/">BST</a>: Trees &amp; keys</li>');
  });
});

describe('the sitemap', () => {
  const log =
    '\u00002026-12-01T10:00:00+00:00\n\nsrc/viz/bst/explain.md\n' +
    '\u00002026-11-20T09:00:00+01:00\n\nsrc/viz/bst/model.ts\nsrc/viz/heap/index.ts\n' +
    '\u00002026-11-01T00:00:00Z\n\nsrc/viz/heap/index.ts\nsrc/paths/paths.ts\n';

  it('dates a page by the newest commit that touched its folder', () => {
    const at = gitDates(log);
    expect(at('src/viz/bst/')).toBe('2026-12-01T10:00:00+00:00');
    expect(at('src/viz/heap/')).toBe('2026-11-20T09:00:00+01:00');
    expect(at('src/paths/')).toBe('2026-11-01T00:00:00Z');
    expect(at('src/')).toBe('2026-12-01T10:00:00+00:00');
    expect(at('src/viz/none/')).toBeUndefined();
    expect(gitDates('')('src/')).toBeUndefined();
  });

  it('writes a lastmod for every address', () => {
    const xml = sitemapXml([
      { loc: 'https://x.org/', lastmod: '2026-12-01T10:00:00+00:00' },
      { loc: 'https://x.org/a&b/', lastmod: '2026-12-02T00:00:00Z' },
    ]);
    expect(xml).toContain(
      '<url><loc>https://x.org/</loc><lastmod>2026-12-01T10:00:00+00:00</lastmod></url>',
    );
    expect(xml).toContain('<loc>https://x.org/a&amp;b/</loc>');
  });
});
