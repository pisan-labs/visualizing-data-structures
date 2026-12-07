import { CATALOG_INTRO, TEXT_LICENSE } from '../site';
import { explainLessons, inlineMarkdown as inline, type Check } from '../ui/explain';

/**
 * The HTML that scripts/prerender.mjs writes into each page: its own title and meta tags, a static
 * copy of what the app shows (the concept page, or the list of pages), and the sitemap. The app
 * empties its mount point before it starts (src/main.ts), so the static copy is for readers
 * without JavaScript and for crawlers. An inline script in index.html's head marks the page as
 * running scripts, and app.css hides the copy on that mark, so the page looks as before while the
 * app loads; where no script runs (scripts off, or blocked by an extension), the copy shows.
 */

export const esc = (s: unknown): string =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Replace the one match of `find`; a page without exactly one is a build error, never silent. */
export function replaceOne(html: string, find: string | RegExp, by: string, what: string): string {
  const n =
    typeof find === 'string'
      ? html.split(find).length - 1
      : (html.match(new RegExp(find.source, find.flags.replace('g', '') + 'g')) ?? []).length;
  if (n !== 1) throw new Error(`Expected one ${what} in the page, found ${n}`);
  return html.replace(find, () => by);
}

const reEscape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Set the content of `<meta {attr}="{key}" content="...">`, whatever the whitespace, line breaks
 * and attribute order inside the tag. Throws unless the page has exactly one such tag with a
 * content attribute: the old one-line pattern missed a tag written over three lines and left
 * every page with the same description.
 */
export function setMeta(html: string, attr: 'name' | 'property', key: string, value: string) {
  const named = new RegExp(`\\s${attr}\\s*=\\s*"${reEscape(key)}"`, 'i');
  const content = /(\scontent\s*=\s*")[^"]*(")/i;
  const tags = [...html.matchAll(/<meta\b[^>]*>/gi)].filter((m) => named.test(m[0]));
  if (tags.length !== 1)
    throw new Error(`Expected one <meta ${attr}="${key}"> in the page, found ${tags.length}`);
  const tag = tags[0]!;
  if (!content.test(tag[0])) throw new Error(`<meta ${attr}="${key}"> has no content attribute`);
  const at = tag.index!;
  const replaced = tag[0].replace(content, (_, open: string, close: string) => {
    return `${open}${esc(value)}${close}`;
  });
  return html.slice(0, at) + replaced + html.slice(at + tag[0].length);
}

/** The content of `<meta {attr}="{key}">`, or undefined (for tests). */
export function getMeta(html: string, attr: 'name' | 'property', key: string): string | undefined {
  const named = new RegExp(`\\s${attr}\\s*=\\s*"${reEscape(key)}"`, 'i');
  const tag = [...html.matchAll(/<meta\b[^>]*>/gi)].find((m) => named.test(m[0]));
  return tag && /\scontent\s*=\s*"([^"]*)"/i.exec(tag[0])?.[1];
}

/**
 * Links that only mean something inside the app: `#example:<id>` loads an example and
 * `#play:<id>` plays it (src/ui/LearnPanel.svelte). In the static copy they would be links to
 * nothing, so a link becomes its text in italics (it names an example), and a bare "Show me"
 * goes. Paragraphs left empty go too.
 */
export function withoutAppLinks(html: string): string {
  return html
    .replace(/<a href="#(?:play|example):[\w-]+"(?: title="[^"]*")?>Show me<\/a>/g, '')
    .replace(/<a href="#[^"]*"(?: title="[^"]*")?>([\s\S]*?)<\/a>/g, '<em>$1</em>')
    .replace(/<p>\s*<\/p>\n?/g, '');
}

/** A concept check as plain text: the question and its options, without the answer. */
const staticCheck = (c: Check) =>
  `<div class="check"><p><strong>Check:</strong> ${inline(c.question)}</p>\n<ul>\n` +
  c.options.map((o) => `<li>${inline(o.text)}</li>\n`).join('') +
  `</ul></div>\n`;

/** The concept page (explain.md) as static HTML, rendered as the Learn tab renders it. */
export function staticExplain(explain: string): string {
  return explainLessons(explain)
    .map(
      (l) =>
        `<div class="lesson">\n` +
        l.segments
          .map((s) => (s.kind === 'html' ? withoutAppLinks(s.html) : staticCheck(s.check)))
          .join('') +
        `</div>\n`,
    )
    .join('');
}

/** The static copy's box, inside the app's mount point. */
const box = (inner: string) => `<div class="prerendered" data-prerendered>\n${inner}</div>`;

export interface VizPageSource {
  title: string;
  blurb: string;
  explain: string;
}

/** The way back to the home page, as the app shows it above every page's title. */
const backLink = `<p><a href="/">All visualizations</a></p>\n`;

/** A visualization's page: its title, blurb and concept page. */
export const vizStatic = (def: VizPageSource): string =>
  box(
    backLink +
      `<h1>${esc(def.title)}</h1>\n<p>${esc(def.blurb)}</p>\n` +
      `<p>This interactive visualization needs JavaScript.</p>\n` +
      `<div class="learn">\n${staticExplain(def.explain)}</div>\n` +
      `<p>${esc(TEXT_LICENSE)}</p>\n`,
  );

export interface PathPageSource {
  id: string;
  title: string;
  audience: string;
  blurb: string;
  intro: string;
  stages: { title: string; steps: { viz: string; note: string }[] }[];
}

/** A learning path's page: who it is for, its intro, and every step as a link to its page. */
export const pathStatic = (p: PathPageSource, titleOf: (viz: string) => string): string =>
  box(
    backLink +
      `<p>${esc(p.audience)}</p>\n` +
      `<h1>${esc(p.title)}</h1>\n<p>${esc(p.blurb)}</p>\n` +
      `<p>This learning path needs JavaScript.</p>\n<p>${esc(p.intro)}</p>\n` +
      p.stages
        .map(
          (s) =>
            `<h2>${esc(s.title)}</h2>\n<ol>\n` +
            s.steps
              .map(
                (st) =>
                  `<li><a href="/${esc(st.viz)}/">${esc(titleOf(st.viz))}</a>: ${esc(st.note)}</li>\n`,
              )
              .join('') +
            `</ol>\n`,
        )
        .join(''),
  );

export interface HomeSource {
  tagline: string;
  paths: { id: string; title: string; blurb: string }[];
  families: { name: string; items: { id: string; title: string }[] }[];
  /** The ids of the visualizations that have a page. */
  live: string[];
}

/**
 * The home page: the learning paths and every visualization, by family, as the catalog lists
 * them. A page that no family lists fails the build, so the home page links every page.
 */
export function homeStatic(h: HomeSource): string {
  const live = new Set(h.live);
  const listed = new Set(h.families.flatMap((f) => f.items.map((i) => i.id)));
  const unlisted = h.live.filter((id) => !listed.has(id));
  if (unlisted.length) throw new Error(`src/viz/catalog.ts does not list ${unlisted}`);
  const families = h.families
    .map((f) => ({ ...f, items: f.items.filter((i) => live.has(i.id)) }))
    .filter((f) => f.items.length > 0);
  return box(
    `<h1>${esc(h.tagline)}</h1>\n` +
      `<p>${esc(CATALOG_INTRO)}</p>\n` +
      `<p>The interactive catalog needs JavaScript.</p>\n` +
      `<h2>Learning paths</h2>\n<ul>\n` +
      h.paths
        .map((p) => `<li><a href="/path/${esc(p.id)}/">${esc(p.title)}</a>: ${esc(p.blurb)}</li>\n`)
        .join('') +
      `</ul>\n<h2>Visualizations</h2>\n` +
      families
        .map(
          (f) =>
            `<h3>${esc(f.name)}</h3>\n<ul>\n` +
            f.items.map((i) => `<li><a href="/${esc(i.id)}/">${esc(i.title)}</a></li>\n`).join('') +
            `</ul>\n`,
        )
        .join(''),
  );
}

/**
 * When each file last changed, from `git log --format=%x00%cI --name-only` (newest first).
 * Returns the newest date of the files under a prefix, or undefined if none is in the log.
 * Tests (`*.test.ts`) are left out: a change to one changes no page. Run it only on full history:
 * in a shallow clone the oldest commit fetched lists every file, so most pages would get that
 * commit's date, which moves with every build (scripts/prerender.mjs then writes no lastmod).
 */
export function gitDates(log: string): (prefix: string) => string | undefined {
  const files = new Map<string, string>();
  for (const chunk of log.split('\0').slice(1)) {
    const [date, ...names] = chunk.split('\n');
    for (const f of names.map((n) => n.trim()).filter(Boolean))
      if (!files.has(f) && !/\.test\.[cm]?[jt]s$/.test(f)) files.set(f, date!.trim());
  }
  return (prefix) => {
    let best: string | undefined;
    for (const [f, d] of files)
      if (f.startsWith(prefix) && (!best || Date.parse(d) > Date.parse(best))) best = d;
    return best;
  };
}

/**
 * The files that shape every page's HTML besides its own sources: the page template, the
 * prerender and its static copy, the site's strings, the concept page's Markdown setup, and the
 * HintWise footer. A change to one changes every page, so it dates every page.
 */
export const SHARED_SOURCES = [
  'index.html',
  'scripts/prerender.mjs',
  'scripts/site-footer.html',
  'src/prerender/',
  'src/site.ts',
  'src/ui/explain.ts',
  'src/ui/lessons.ts',
];

/** Everything `git log` needs to read to date every page (the paths for `pageDates`). */
export const DATED_SOURCES = ['src/viz', 'src/paths', ...SHARED_SOURCES];

const newest = (dates: (string | undefined)[]) =>
  dates.reduce<string | undefined>(
    (best, d) => (d && (!best || Date.parse(d) > Date.parse(best)) ? d : best),
    undefined,
  );

/**
 * Each page's lastmod: the later of its own sources' last change and the shared files' (a
 * visualization: its folder; a path: src/paths/ and the catalog, which gives its steps' titles).
 * The home page lists every page, so it takes the newest of everything in the log.
 */
export function pageDates(changed: (prefix: string) => string | undefined) {
  const shared = newest(SHARED_SOURCES.map(changed));
  return {
    home: changed(''),
    path: newest([shared, changed('src/paths/'), changed('src/viz/catalog.ts')]),
    viz: (id: string) => newest([shared, changed(`src/viz/${id}/`)]),
  };
}

/** The sitemap: every address, with the date its page last changed where that is known. */
export const sitemapXml = (urls: { loc: string; lastmod?: string }[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls
    .map(
      (u) =>
        `  <url><loc>${esc(u.loc)}</loc>` +
        (u.lastmod ? `<lastmod>${esc(u.lastmod)}</lastmod>` : '') +
        `</url>`,
    )
    .join('\n') +
  `\n</urlset>\n`;
