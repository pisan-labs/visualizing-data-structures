import { expect, test, type APIRequestContext } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The HTML each page serves before any script runs (scripts/prerender.mjs): what a crawler or a
 * reader without JavaScript gets. Each page has its own description and a static copy of what the
 * app shows, the home and path pages link every page they list, and the sitemap dates every
 * address. Then, in the browser, the app replaces the static copy.
 */

const GENERIC = 'Interactive data structure and algorithm visualizations with step-by-step';

const meta = (html: string, attr: string, key: string) =>
  [...html.matchAll(/<meta\b[^>]*>/g)]
    .map((m) => m[0])
    .find((t) => t.includes(` ${attr}="${key}"`) || t.includes(`\n${attr}="${key}"`))
    ?.match(/content="([^"]*)"/)?.[1];

/** The static copy inside the app's mount point. */
const staticCopy = (html: string) =>
  /<div id="app">\s*<div class="prerendered" data-prerendered>([\s\S]*?)<\/div>\s*<\/div>\s*<script/.exec(
    html,
  )?.[1] ?? '';

/** Text as a run of lower-case words, for comparing Markdown with the HTML made from it. */
const words = (text: string) =>
  ` ${text
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(' ')} `;

const htmlWords = (html: string) => words(html.replace(/<[^>]+>/g, ' '));

/** The first paragraph of prose in a concept page, as words (links reduced to their text). */
function firstParagraph(md: string): string {
  const blocks = md.replace(/^# .*\n+/, '').split(/\n\s*\n/);
  const prose = blocks.find((b) => /^[A-Za-z]/.test(b.trim()))!;
  return words(
    prose
      .replace(/\[Show me\]\(#[^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[`*]/g, ''),
  )
    .trim()
    .split(' ')
    .slice(0, 12)
    .join(' ');
}

async function sitemap(request: APIRequestContext) {
  const xml = await (await request.get('/sitemap.xml')).text();
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, u]) => ({
    path: new URL(/<loc>([^<]+)<\/loc>/.exec(u!)![1]!).pathname,
    lastmod: /<lastmod>([^<]+)<\/lastmod>/.exec(u!)?.[1],
  }));
}

test.describe('the HTML each page serves', () => {
  test.skip(({ isMobile }) => isMobile, 'The same HTML on every device');

  test('the sitemap dates every address', async ({ request }) => {
    const urls = await sitemap(request);
    expect(urls.length).toBeGreaterThan(200);
    for (const u of urls) {
      expect(u.lastmod, u.path).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/);
      expect(Date.parse(u.lastmod!), u.path).toBeLessThanOrEqual(Date.now() + 60_000);
    }
  });

  test('every page has its own description', async ({ request }) => {
    const urls = (await sitemap(request)).filter((u) => u.path !== '/');
    const seen = new Map<string, string>();
    for (const { path: p } of urls) {
      const html = await (await request.get(p)).text();
      const description = meta(html, 'name', 'description');
      expect(description, p).toBeTruthy();
      expect(description, p).not.toContain(GENERIC);
      expect(description, p).toBe(meta(html, 'property', 'og:description'));
      expect(seen.get(description!), `${p} has the description of ${seen.get(description!)}`).toBe(
        undefined,
      );
      seen.set(description!, p);
    }
  });

  test('every page carries a static copy of what the app shows', async ({ request }) => {
    const urls = (await sitemap(request)).filter((u) => u.path !== '/');
    for (const { path: p } of urls) {
      const copy = staticCopy(await (await request.get(p)).text());
      expect(copy, p).toContain('needs JavaScript.');
      expect(copy, p).not.toMatch(/href="#/);
      if (p.startsWith('/path/')) {
        // A path links each of its steps to the step's page.
        const links = [...copy.matchAll(/<a href="(\/[a-z0-9-]+\/)">/g)].map((m) => m[1]);
        const pages = new Set(urls.map((u) => u.path));
        expect(links.length, p).toBeGreaterThanOrEqual(8);
        for (const l of links) expect(pages.has(l!), `${p} links ${l}`).toBe(true);
        continue;
      }
      // A visualization's page carries its concept page: every lesson, and its first paragraph.
      const id = p.slice(1, -1);
      const md = fs.readFileSync(path.resolve('src/viz', id, 'explain.md'), 'utf8');
      for (const [, heading] of md.matchAll(/^## +(.+?)\s*$/gm)) {
        const slug = heading!
          .toLowerCase()
          .replace(/<[^>]+>/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        expect(copy, `${p}: lesson ${heading}`).toContain(`id="lesson-${slug}"`);
      }
      expect(htmlWords(copy), p).toContain(` ${firstParagraph(md)} `);
    }
  });

  test('the home page links every visualization and every path', async ({ request }) => {
    const urls = await sitemap(request);
    const html = await (await request.get('/')).text();
    const copy = staticCopy(html);
    expect(copy).toContain('needs JavaScript.');
    for (const { path: p } of urls.filter((u) => u.path !== '/'))
      expect(copy, `the home page links ${p}`).toContain(`<a href="${p}">`);
  });
});

test('the app replaces the static copy when it starts', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  for (const [url, title] of [
    ['/n-queens/', 'N-Queens'],
    ['/path/tour/', 'A tour for the curious'],
  ]) {
    await page.goto(url!);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title!);
    await expect(page.locator('[data-prerendered]')).toHaveCount(0);
    await expect(page.getByText('needs JavaScript')).toHaveCount(0);
  }
  await page.goto('/');
  await expect(page.getByRole('search')).toBeVisible();
  await expect(page.locator('[data-prerendered]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('without JavaScript the page shows its static copy', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/n-queens/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('N-Queens');
  await expect(page.getByText('This interactive visualization needs JavaScript.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dead ends and backtracking' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'N-Queens' })).toBeVisible();
  await context.close();
});
