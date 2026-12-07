// After `vite build`: write dist/<id>/index.html for every visualization, so each page has its
// own title, description, link preview and a static copy of its concept page (src/prerender/
// pages.ts), plus a sitemap, robots.txt, the catalog thumbnails
// (previews.json, previews/<id>.json), the releases (releases.json), the web app manifest and the
// service worker (sw.js). The app itself is the same on every page; it reads the page's path to
// decide what to show.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const dist = path.resolve('dist');

const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});
try {
  const { vizzes } = await server.ssrLoadModule('/src/viz/all.ts');
  const { SITE_NAME, SITE_URL, TAGLINE } = await server.ssrLoadModule('/src/site.ts');
  const {
    esc,
    setMeta,
    replaceOne,
    vizStatic,
    pathStatic,
    homeStatic,
    gitDates,
    pageDates,
    DATED_SOURCES,
    sitemapXml,
  } = await server.ssrLoadModule('/src/prerender/pages.ts');
  const { families } = await server.ssrLoadModule('/src/viz/catalog.ts');
  // The HintWise footer every HintWise app carries, byte for byte, just before the last </body>
  // of every page (scripts/site-footer.html; the owner's wording, sent by the platform session,
  // which sends a new copy when it changes). A declarative shadow root: it takes the page's text
  // colour, its style cannot leak, and it hides itself in print. It comes after our own footer.
  const footer = fs.readFileSync(path.resolve('scripts/site-footer.html'), 'utf8');
  const withFooter = (html) => {
    if (html.includes('data-site-footer')) return html;
    const at = html.lastIndexOf('</body>');
    if (at < 0) throw new Error('A page has no </body> for the HintWise footer');
    return html.slice(0, at) + footer + html.slice(at);
  };
  const template = withFooter(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'));
  // The static copy goes inside the app's mount point, which the app empties when it starts.
  const mountPoint = '<div id="app"></div>';
  const withStatic = (html, inner) =>
    replaceOne(html, mountPoint, `<div id="app">\n${inner}\n</div>`, 'app mount point');
  replaceOne(template, mountPoint, mountPoint, 'app mount point'); // throws unless there is one

  const withCanonical = (html, url) =>
    replaceOne(html, '</head>', `  <link rel="canonical" href="${url}" />\n  </head>`, '</head>');

  // A page of the app at /<dir>/ with its own title, description, preview tags, canonical URL
  // and static copy. A tag the page should set and cannot find fails the build.
  const writePage = (dir, name, blurb, inner) => {
    const title = `${name} · ${SITE_NAME}`;
    const url = `${SITE_URL}/${dir}/`;
    let html = replaceOne(
      template,
      /<title>[^<]*<\/title>/,
      `<title>${esc(title)}</title>`,
      'title',
    );
    html = setMeta(html, 'name', 'description', blurb);
    html = setMeta(html, 'property', 'og:title', title);
    html = setMeta(html, 'property', 'og:description', blurb);
    html = setMeta(html, 'property', 'og:url', url);
    html = withStatic(withCanonical(html, url), inner);
    fs.mkdirSync(path.join(dist, dir), { recursive: true });
    fs.writeFileSync(path.join(dist, dir, 'index.html'), html);
  };
  for (const def of vizzes) writePage(def.id, def.title, def.blurb, vizStatic(def));

  // Learning paths (src/paths): /path/<id>/. A step on a page that is not live fails the build.
  const { paths, pathSteps, vizTitle } = await server.ssrLoadModule('/src/paths/paths.ts');
  const liveIds = new Set(vizzes.map((d) => d.id));
  for (const p of paths) {
    const missing = pathSteps(p).filter((s) => !liveIds.has(s.viz));
    if (missing.length)
      throw new Error(
        `src/paths: path "${p.id}" has steps on pages not live: ${missing.map((s) => s.viz)}`,
      );
    writePage(`path/${p.id}`, p.title, p.blurb, pathStatic(p, vizTitle));
  }
  const pathDirs = paths.map((p) => `path/${p.id}`);

  // The home page (also the page unknown addresses get, with a 404, where search engines ignore
  // the canonical link): the paths and every visualization as plain links.
  fs.writeFileSync(
    path.join(dist, 'index.html'),
    withStatic(
      withCanonical(template, `${SITE_URL}/`),
      homeStatic({ tagline: TAGLINE, paths, families, live: vizzes.map((d) => d.id) }),
    ),
  );

  // Catalog thumbnails: the steps of one example per page, stripped to bare shapes.
  // previews.json holds the still pictures; previews/<id>.json the frames, fetched on first play.
  const { makePreviews, posterOf } = await server.ssrLoadModule('/src/render/preview.ts');
  const previews = makePreviews(vizzes);
  fs.mkdirSync(path.join(dist, 'previews'), { recursive: true });
  const posters = {};
  for (const [id, p] of Object.entries(previews)) {
    posters[id] = posterOf(p);
    fs.writeFileSync(path.join(dist, 'previews', `${id}.json`), JSON.stringify(p));
  }
  fs.writeFileSync(path.join(dist, 'previews.json'), JSON.stringify(posters));

  // Each address's lastmod: the last commit that touched the page's own sources or the files
  // that shape every page (src/prerender/pages.ts, pageDates), from one `git log`. It needs the
  // whole history: a shallow clone (CI's checkout) or a source archive gets no lastmod at all,
  // since the dates it would give are wrong, and so is the build's time. Netlify is said to clone
  // the whole history, blobless (its staff on its forum, 2023; its docs do not say); in such a
  // clone `--no-renames` keeps git from fetching file contents. Read the live sitemap after a
  // deploy to see which it was.
  const git = (args) =>
    execFileSync('git', args, {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  let log = '';
  try {
    if (git(['rev-parse', '--is-shallow-repository']).trim() === 'true')
      console.warn(
        'sitemap: a shallow clone, so no lastmod (its oldest commit would date most pages)',
      );
    else
      log = git(['log', '--format=%x00%cI', '--name-only', '--no-renames', '--', ...DATED_SOURCES]);
  } catch {
    console.warn('sitemap: no git history, so no lastmod');
  }
  const dates = pageDates(gitDates(log));
  const urls = [
    { loc: `${SITE_URL}/`, lastmod: dates.home },
    ...pathDirs.map((d) => ({ loc: `${SITE_URL}/${d}/`, lastmod: dates.path })),
    ...vizzes.map((d) => ({ loc: `${SITE_URL}/${d.id}/`, lastmod: dates.viz(d.id) })),
  ];
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemapXml(urls));
  fs.writeFileSync(
    path.join(dist, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`,
  );
  console.log(
    `prerendered ${vizzes.length} visualization pages, ${pathDirs.length} paths, ${Object.keys(previews).length} previews`,
  );

  // The releases (src/releases.ts), for the platform's email about new pages: each page with its
  // title and address. A page id with no page fails the build.
  const { releases } = await server.ssrLoadModule('/src/releases.ts');
  const byId = new Map(vizzes.map((d) => [d.id, d]));
  const releaseList = releases.map((r) => ({
    ...r,
    pages: r.pages.map((id) => {
      const def = byId.get(id);
      if (!def) throw new Error(`src/releases.ts: no page "${id}" (release ${r.id})`);
      return { id, title: def.title, url: `${SITE_URL}/${id}/` };
    }),
  }));
  fs.writeFileSync(path.join(dist, 'releases.json'), `${JSON.stringify(releaseList, null, 2)}\n`);
  // The same releases for the platform's daily opt-in email (app-notify): src/notify-feed.ts.
  const { notifyFeed } = await server.ssrLoadModule('/src/notify-feed.ts');
  fs.writeFileSync(
    path.join(dist, 'notify-feed.json'),
    `${JSON.stringify(notifyFeed(releases), null, 2)}\n`,
  );

  // The installable app: the manifest, then the service worker, with the app shell it keeps on
  // install and every file a reader can keep for offline use, each with its download size
  // (src/pwa/precache.ts). Each page is tagged with the build's version so it can tell whether a
  // waiting worker is newer than itself.
  const { makeManifest } = await server.ssrLoadModule('/src/pwa/manifest.ts');
  fs.writeFileSync(
    path.join(dist, 'manifest.webmanifest'),
    `${JSON.stringify(makeManifest(), null, 2)}\n`,
  );
  const { offlineList, shellList, transferSize, buildVersion, serviceWorkerSource, stampBuild } =
    await server.ssrLoadModule('/src/pwa/precache.ts');
  const files = fs
    .readdirSync(dist, { recursive: true })
    .map((f) => String(f).split(path.sep).join('/'))
    .filter((f) => fs.statSync(path.join(dist, f)).isFile());
  const entries = offlineList(files, [...vizzes.map((d) => d.id), ...pathDirs]);
  const read = (f) => fs.readFileSync(path.join(dist, f));
  const shell = shellList(entries, read('index.html').toString('utf8'));
  const worker = fs.readFileSync(path.resolve('src/pwa/sw.js'), 'utf8');
  const version = buildVersion(worker, entries, read);
  for (const { path: f } of entries.filter((e) => e.path.endsWith('.html')))
    fs.writeFileSync(path.join(dist, f), stampBuild(read(f).toString('utf8'), version));
  const sizes = new Map(entries.map((e) => [e.url, transferSize(read(e.path))]));
  const mb = (list) => (list.reduce((n, e) => n + sizes.get(e.url), 0) / 1e6).toFixed(2);
  // A committed public/sw.js (the kill switch, scripts/sw-kill.js; see README) wins.
  if (fs.existsSync(path.resolve('public/sw.js'))) {
    console.warn('public/sw.js exists, so dist/sw.js is that file (the kill switch?)');
  } else {
    const source = serviceWorkerSource(
      worker,
      version,
      shell.map((e) => e.url),
      entries.map((e) => [e.url, sizes.get(e.url)]),
    );
    fs.writeFileSync(path.join(dist, 'sw.js'), source);
  }
  // Every page carries the HintWise footer exactly once.
  for (const f of files.filter((f) => f.endsWith('.html'))) {
    const n = fs.readFileSync(path.join(dist, f), 'utf8').split('data-site-footer').length - 1;
    if (n !== 1) throw new Error(`${f} has the HintWise footer ${n} times, not once`);
  }
  console.log(
    `service worker ${version}: shell ${shell.length} files, ${mb(shell)} MB; ` +
      `everything ${entries.length} files, ${mb(entries)} MB (gzip)`,
  );
} finally {
  await server.close();
}
