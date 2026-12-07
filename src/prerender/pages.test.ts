import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG_INTRO, TEXT_LICENSE } from '../site';
import { families } from '../viz/catalog';
import { vizzes } from '../viz/all';
import { splitLessons } from '../ui/lessons';
import {
  DATED_SOURCES,
  getMeta,
  gitDates,
  homeStatic,
  pageDates,
  pathStatic,
  replaceOne,
  setMeta,
  SHARED_SOURCES,
  sitemapXml,
  staticExplain,
  vizStatic,
  withoutAppLinks,
} from './pages';

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const indexHtml = read('index.html');

const VOID = new Set(['br', 'hr', 'img', 'wbr', 'col', 'input', 'meta', 'link']);
/** The first tag that does not close in order, or that closes nothing; '' when all balance. */
function unbalanced(html: string): string {
  const open: string[] = [];
  for (const [tag, close, name] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b[^>]*>/g)) {
    const n = name!.toLowerCase();
    if (VOID.has(n)) continue;
    if (!close) open.push(n);
    else if (open.pop() !== n) return tag;
  }
  return open.length ? `<${open.at(-1)}> left open` : '';
}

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

  it('shows raw HTML in a concept page as text, in the prose and in a check', () => {
    const md = [
      'Its vocabulary has </s>, yes and no.',
      '',
      '<div class="x">',
      '',
      '```check',
      'Q: Which token ends <b>a</b> sentence?',
      '* </s>',
      '- yes',
      '```',
    ].join('\n');
    const html = staticExplain(md);
    expect(html).toContain('Its vocabulary has &lt;/s&gt;, yes and no.');
    expect(html).toContain('&lt;div class="x"&gt;');
    expect(html).toContain('Which token ends &lt;b&gt;a&lt;/b&gt; sentence?');
    expect(html).toContain('<li>&lt;/s&gt;</li>');
    expect(unbalanced(html)).toBe('');
    // The check for balance itself finds a tag left open or closed out of turn.
    expect(unbalanced('<div><p>a</div>')).toBe('</div>');
    expect(unbalanced('<div><p>a</p>')).toBe('<div> left open');
  });

  it('carries every lesson of every page, and no link into the app', () => {
    for (const def of vizzes) {
      const html = vizStatic(def);
      expect(html.startsWith('<div class="prerendered" data-prerendered>')).toBe(true);
      expect(html).toContain('needs JavaScript');
      // The app's way back to the home page, so a reader or crawler can always go on.
      expect(html, def.id).toContain('<p><a href="/">All visualizations</a></p>');
      expect(html, def.id).toContain(`<p>${TEXT_LICENSE}</p>`);
      // Every tag closes in order: a tag left open would hold the app's script and the HintWise
      // footer inside #app, which the app empties when it starts.
      expect(unbalanced(html), def.id).toBe('');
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
    // The catalog's own introduction (src/ui/Catalog.svelte shows the same string).
    expect(html).toContain(`<p>${CATALOG_INTRO}</p>`);
    expect(unbalanced(html)).toBe('');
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
    expect(html).toContain('<p><a href="/">All visualizations</a></p>');
    expect(unbalanced(html)).toBe('');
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

  it('does not date a page by a change to its tests', () => {
    const at = gitDates(
      '\u00002026-12-05T00:00:00Z\n\nsrc/viz/bst/bst.test.ts\nsrc/prerender/pages.test.ts\n' +
        '\u00002026-11-02T00:00:00Z\n\nsrc/viz/bst/model.ts\n',
    );
    expect(at('src/viz/bst/')).toBe('2026-11-02T00:00:00Z');
    expect(at('src/prerender/')).toBeUndefined();
  });

  // This change rewrote every page's HTML (index.html, src/prerender/) and touched no page's own
  // folder: every address must move to its date, not keep the older one of its own sources.
  const shared =
    '\u00002026-12-07T08:26:49Z\n\nindex.html\nsrc/prerender/pages.ts\nsrc/ui/explain.ts\n' +
    '\u00002026-11-17T16:37:54Z\n\nsrc/viz/catalog.ts\nsrc/paths/data/tour.ts\n' +
    '\u00002026-11-14T01:49:20Z\n\nsrc/viz/bst/explain.md\nsrc/viz/heap/index.ts\n';

  it('dates every page by the newest change to a file that shapes every page', () => {
    const d = pageDates(gitDates(shared));
    expect(d.home).toBe('2026-12-07T08:26:49Z');
    expect(d.path).toBe('2026-12-07T08:26:49Z');
    expect(d.viz('bst')).toBe('2026-12-07T08:26:49Z');
    expect(d.viz('heap')).toBe('2026-12-07T08:26:49Z');
  });

  it('dates a page by its own sources when they are newer than the shared files', () => {
    const d = pageDates(
      gitDates(
        '\u00002026-12-09T00:00:00Z\n\nsrc/viz/bst/explain.md\n' +
          '\u00002026-12-08T00:00:00Z\n\nsrc/viz/catalog.ts\n' +
          shared,
      ),
    );
    expect(d.viz('bst')).toBe('2026-12-09T00:00:00Z');
    expect(d.viz('heap')).toBe('2026-12-07T08:26:49Z');
    // A path's steps take their titles from the catalog.
    expect(d.path).toBe('2026-12-08T00:00:00Z');
    // The home page lists every page, so it is as new as the newest.
    expect(d.home).toBe('2026-12-09T00:00:00Z');
    // No history: no date at all, never the build's time.
    const none = pageDates(gitDates(''));
    expect([none.home, none.path, none.viz('bst')]).toEqual([undefined, undefined, undefined]);
  });

  it('asks git about every shared file, and each one exists', () => {
    for (const f of SHARED_SOURCES) {
      expect(DATED_SOURCES).toContain(f);
      expect(existsSync(new URL(`../../${f}`, import.meta.url)), f).toBe(true);
    }
    expect(DATED_SOURCES).toEqual(expect.arrayContaining(['src/viz', 'src/paths']));
  });

  it('writes a lastmod for every address that has one', () => {
    const xml = sitemapXml([
      { loc: 'https://x.org/', lastmod: '2026-12-01T10:00:00+00:00' },
      { loc: 'https://x.org/a&b/', lastmod: '2026-12-02T00:00:00Z' },
      { loc: 'https://x.org/c/' },
    ]);
    expect(xml).toContain(
      '<url><loc>https://x.org/</loc><lastmod>2026-12-01T10:00:00+00:00</lastmod></url>',
    );
    expect(xml).toContain('<loc>https://x.org/a&amp;b/</loc>');
    expect(xml).toContain('<url><loc>https://x.org/c/</loc></url>');
  });
});

describe('the script that hides the static copy', () => {
  const inline = /<script>([\s\S]*?)<\/script>/.exec(indexHtml);

  it('runs in the head, before the app and its stylesheet', () => {
    expect(inline).not.toBeNull();
    expect(inline![1]).toContain("classList.add('js')");
    const head = indexHtml.slice(0, indexHtml.indexOf('</head>'));
    expect(head).toContain(inline![0]);
    expect(indexHtml.indexOf(inline![0])).toBeLessThan(indexHtml.indexOf('type="module"'));
  });

  it("is allowed by the site's content security policy, if it ever has one", () => {
    const hash = `'sha256-${createHash('sha256').update(inline![1]!).digest('base64')}'`;
    const policies = [
      read('netlify.toml'),
      existsSync(new URL('../../public/_headers', import.meta.url)) ? read('public/_headers') : '',
    ]
      .join('\n')
      .split('\n')
      .filter((l) => /content-security-policy/i.test(l));
    for (const p of policies) if (/script-src|default-src/i.test(p)) expect(p).toContain(hash);
    expect(indexHtml).not.toMatch(/http-equiv="content-security-policy"/i);
  });
});
