<script lang="ts">
  import { untrack } from 'svelte';
  import { account, openShared, startAccounts } from '../account/account.svelte';
  import { asAccountError, exampleOf } from '../account/backend';
  import { encodeExample } from '../engine/example';
  import { readJson, removeJson, writeJson } from '../engine/storage';
  import type { AnyVizDef, SavedExample } from '../engine/types';
  import { REPO_URL, SITE_NAME } from '../site';
  import ListsRoute from '../lists/ListsRoute.svelte';
  import PathPage from '../paths/PathPage.svelte';
  import { loadViz } from '../viz/registry';
  import AccountMenu from './AccountMenu.svelte';
  import AppStatus from './AppStatus.svelte';
  import Catalog from './Catalog.svelte';
  import ComparePage from './ComparePage.svelte';
  import Logo from './Logo.svelte';
  import OfflineDownload from './OfflineDownload.svelte';
  import PageUnavailable from './PageUnavailable.svelte';
  import { parseLocation } from './route';
  import { followStoredPref, notices, notify, prefs, setPref } from './state.svelte';
  import VizPage from './VizPage.svelte';

  // Before reading the address: a sign-in that came back puts the reader's page back first.
  startAccounts();
  const initial = parseLocation(location.pathname, location.hash);
  // Old links (/#/stack-array?ex=...) move to the page's own address.
  if (initial.kind === 'legacy') location.replace(initial.target);

  let route = $state(initial);
  // The page's path, so Back and Forward between two pages of a lesson list (which change the
  // path, and so fire no hashchange) are followed too.
  let path = location.pathname;
  function follow(to: URL) {
    path = to.pathname;
    route = parseLocation(to.pathname, to.hash);
  }
  const embed = $derived(route.kind === 'viz' && route.embed);
  // The credits under the page take the page's own column (app.css --col-*): on a narrow page
  // such as a learning path they sat at the far left of a 1480px box (owner, 17 Nov 2026).
  const col = $derived(
    route.kind === 'path'
      ? 'path'
      : route.kind === 'lists' || route.kind === 'list'
        ? 'lists'
        : route.kind === 'catalog'
          ? 'catalog'
          : route.kind === 'viz' && route.compare
            ? 'compare'
            : 'viz',
  );
  // An embed shows the visualization alone: app.css hides the HintWise footer (a static part of
  // every page, added by scripts/prerender.mjs) while this class is on.
  $effect(() => {
    document.documentElement.classList.toggle('embedded', embed);
  });

  // undefined while loading, null when there is no such page.
  let viz = $state<AnyVizDef | null | undefined>(undefined);
  // A page's code could not load (offline and never saved, or the network failed).
  let unavailable = $state(false);
  $effect(() => {
    const r = route;
    if (r.kind !== 'viz') return;
    // The same page with other state in the address keeps its loaded code.
    if (untrack(() => viz?.id) === r.id) return;
    let live = true;
    viz = undefined;
    unavailable = false;
    loadViz(r.id)
      .then((def) => {
        if (live) viz = def ?? null;
      })
      .catch(() => {
        if (live) unavailable = true;
      });
    return () => {
      live = false;
    };
  });

  // A #saved=<id> link opens an example shared from an account: fetch it, then open the page
  // with it as an #ex= link would. undefined while it loads; null when there is none.
  let savedCode = $state<string | null | undefined>(null);
  $effect(() => {
    const r = route;
    savedCode = null;
    if (r.kind !== 'viz' || !r.saved || r.code || r.compare) return;
    let live = true;
    savedCode = undefined;
    openShared(r.saved)
      .then(async (shared) => {
        const code = await encodeExample(exampleOf(shared) as SavedExample);
        if (!live) return;
        savedCode = code;
        notify(`Opened "${shared.title}". Press play or step through it.`);
      })
      .catch((e: unknown) => {
        if (!live) return;
        notify(asAccountError(e).message, 'error');
        savedCode = null;
      });
    return () => {
      live = false;
    };
  });

  // Compare mode loads a second page: undefined while loading, null when there is none.
  let vizB = $state<AnyVizDef | null | undefined>(undefined);
  $effect(() => {
    const r = route;
    vizB = undefined;
    if (r.kind !== 'viz' || !r.compare) return;
    let live = true;
    loadViz(r.compare)
      .then((def) => {
        if (live) vizB = def ?? null;
      })
      .catch(() => {
        if (live) unavailable = true;
      });
    return () => {
      live = false;
    };
  });

  // Light or dark is the shared HintWise switch's (src/lib/hw-theme.js): data-theme on <html>,
  // set before the first paint by the head script and remembered in this browser. The reader's
  // choice is also prefs.theme, which an account keeps in step across devices: a click on the
  // switch stores it there, and a choice that arrives from the account is handed to the switch.
  // High contrast is prefs.theme's third choice, drawn over the dark mode (data-contrast="high").
  // An embed may fix its theme (#...&theme=dark), for that page only.
  const embedTheme = $derived(
    route.kind === 'viz' && route.embed && ['light', 'dark', 'contrast'].includes(route.theme ?? '')
      ? route.theme
      : null,
  );
  const hwTheme = () => (typeof window === 'undefined' ? undefined : window.hintwise?.theme);
  let firstTheme = true;
  $effect(() => {
    const root = document.documentElement;
    const theme = embedTheme ?? prefs.theme;
    const contrast = theme === 'contrast';
    if (contrast) root.setAttribute('data-contrast', 'high');
    else root.removeAttribute('data-contrast');
    const mode = theme === 'auto' ? null : theme === 'light' ? 'light' : 'dark';
    const first = firstTheme;
    firstTheme = false;
    if (embedTheme) {
      // Shown, not remembered: the reader's own choice stays as it was.
      const fix = () => root.setAttribute('data-theme', mode ?? 'light');
      fix();
      document.addEventListener('hw-themechange', fix);
      return () => document.removeEventListener('hw-themechange', fix);
    }
    const api = hwTheme();
    if (!api) {
      if (mode) root.setAttribute('data-theme', mode);
      return;
    }
    // "Auto" on arrival leaves the switch as it is (it already follows the device unless this
    // browser holds a choice); "Auto" chosen later, from the account, hands back to the device.
    // Light, dark and high contrast are stored in the switch even when the page already shows
    // them, so the device's setting cannot move the page away from the reader's choice (high
    // contrast stores dark: a device going light leaves it on).
    if (mode === null) {
      if (!first) api.set(null);
    } else api.set(mode);
  });

  // A click (or Enter or Space) on the switch: the button inside has already flipped the page,
  // so its new theme becomes the reader's choice. (A listener rather than an onclick attribute:
  // the element is the switch's host, and its real button is inside it.)
  let themeToggle = $state<HTMLElement | undefined>();
  $effect(() => {
    const el = themeToggle;
    if (!el) return;
    const switched = () => {
      const now = hwTheme()?.get();
      if (now && now !== prefs.theme) setPref('theme', now);
    };
    el.addEventListener('click', switched);
    return () => el.removeEventListener('click', switched);
  });

  // Another tab of StepWise changed the theme (high contrast turned on or off there, or its
  // switch clicked): follow what that tab stored, without storing it again, so a choice made
  // there (the device's, too) is not overwritten here. Only the reader's own click on the switch
  // and the checkbox make a choice; a change of the device's setting never does.
  $effect(() => {
    if (embedTheme) return;
    const follow = (e: StorageEvent) => {
      if (e.key === 'stepwise:theme' || e.key === null) followStoredPref('theme');
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  });

  // The header's "High contrast" checkbox. Turning it on remembers the light, dark or device
  // choice it replaces (in this browser), and turning it off goes back to that choice.
  const CONTRAST_FROM = 'theme-before-contrast';
  function setContrast(on: boolean) {
    if (on) {
      if (prefs.theme !== 'contrast') writeJson(CONTRAST_FROM, prefs.theme);
      setPref('theme', 'contrast');
      return;
    }
    const before = readJson<string>(CONTRAST_FROM, 'auto');
    removeJson(CONTRAST_FROM);
    setPref('theme', before === 'light' || before === 'dark' ? before : 'auto');
  }
</script>

<!-- Read the address the navigation went to, not the current one: a page that is being replaced
     could still rewrite it. -->
<svelte:window
  onhashchange={(e) => follow(new URL(e.newURL))}
  onpopstate={() => {
    if (location.pathname !== path) follow(new URL(location.href));
  }}
/>

{#if !embed}
  <a
    class="skip"
    href="#main"
    onclick={(e) => {
      e.preventDefault();
      document.getElementById('main')?.focus();
    }}>Skip to content</a
  >
  <header class="site">
    <a class="brand" href="/" aria-label="{SITE_NAME} home">
      <Logo size={30} />
      <span class="word">Step<span class="w">Wise</span></span>
    </a>
    <div class="tools">
      <!-- High contrast, beside the light and dark mode switch; the switch comes right before the
           account controls. On a phone the label is shortened on screen; its name stays whole. -->
      <label class="contrast">
        <input
          type="checkbox"
          checked={prefs.theme === 'contrast'}
          onchange={(e) => setContrast(e.currentTarget.checked)}
        />
        <span class="long">High contrast</span><span class="short" aria-hidden="true">Contrast</span
        >
      </label>
      <hw-theme-toggle bind:this={themeToggle}></hw-theme-toggle>
      {#if account.enabled}<AccountMenu />{/if}
    </div>
  </header>
{/if}

<main id="main" tabindex="-1">
  {#if route.kind === 'catalog'}
    <Catalog />
  {:else if route.kind === 'lists' || route.kind === 'list'}
    {#key route.key}<ListsRoute {route} />{/key}
  {:else if route.kind === 'path'}
    {#key route.key}<PathPage id={route.id} />{/key}
  {:else if route.kind === 'viz'}
    {#if unavailable}
      <PageUnavailable />
    {:else if viz && route.compare}
      {#if vizB}
        {#key route.key}
          <ComparePage a={viz} b={vizB} code={route.code} codeB={route.codeB} />
        {/key}
      {:else if vizB === null}
        <div class="missing">
          <h1>Not here yet</h1>
          <p>There is no visualization called "{route.compare}" to compare with.</p>
          <p><a href="/{viz.id}/">Back to {viz.title}</a></p>
        </div>
      {:else}
        <p class="loading muted" aria-live="polite">Loading…</p>
      {/if}
    {:else if viz && savedCode === undefined}
      <p class="loading muted" aria-live="polite">Opening the saved example…</p>
    {:else if viz && viz.id === route.id}
      {#key route.key}
        <VizPage
          def={viz}
          code={route.code ?? savedCode ?? null}
          embed={route.embed}
          lesson={route.lesson}
          theme={route.theme}
          autoplay={route.autoplay}
          practice={route.practice}
          practiceCount={route.practiceCount}
          list={route.list}
          item={route.item}
          path={route.path}
        />
      {/key}
    {:else if viz === null}
      <div class="missing">
        <h1>Not here yet</h1>
        <p>There is no visualization called "{route.id}" on this site.</p>
        <p><a href="/">See all visualizations</a></p>
      </div>
    {:else}
      <p class="loading muted" aria-live="polite">Loading…</p>
    {/if}
  {/if}
</main>

{#if !embed}
  <footer class="site" data-col={col}>
    {#if route.kind === 'catalog'}<OfflineDownload />{/if}
    <p>
      Code under the MIT license, text under CC BY 4.0. <a href={REPO_URL}>Source on GitHub</a>.
    </p>
    <p>
      Created by <a href="https://pisanorg.github.io/yusuf/">Yusuf Pisan</a>, inspired by the
      visualizations of
      <a href="https://www.cs.usfca.edu/~galles/visualization/">David Galles</a> and
      <a href="https://cmps-people.ok.ubc.ca/ylucet/DS/Algorithms.html">Yves Lucet</a>.
    </p>
  </footer>
{/if}

<div class="notices" role="status" aria-live="polite">
  {#each notices as n (n.id)}
    <div class="notice" class:error={n.tone === 'error'}>{n.text}</div>
  {/each}
</div>

<AppStatus {embed} />

<style>
  .skip {
    position: absolute;
    left: -999px;
    top: 8px;
    z-index: 100;
    padding: 8px 12px;
    background: var(--surface);
  }

  .skip:focus {
    left: 8px;
  }

  header.site {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-weight: 800;
    font-size: 1.3rem;
    letter-spacing: -0.02em;
    color: var(--text);
    text-decoration: none;
  }

  .brand .w {
    color: var(--accent);
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }

  .contrast {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    font-size: 0.9rem;
    color: var(--text);
    cursor: pointer;
    white-space: nowrap;
  }

  .contrast input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent);
  }

  .contrast .short {
    display: none;
  }

  /* A phone: "Contrast" on screen, "High contrast" still its name. */
  @media (max-width: 520px) {
    .contrast .long {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .contrast .short {
      display: inline;
    }
  }

  main:focus {
    outline: none;
  }

  .loading {
    max-width: 700px;
    margin: 0 auto;
    padding: 32px 16px;
  }

  .missing {
    max-width: 700px;
    margin: 0 auto;
    padding: 32px 16px;
  }

  footer.site {
    max-width: var(--col-viz);
    margin: 0 auto;
    padding: 16px 16px 40px;
    font-size: 0.88rem;
    color: var(--text-2);
  }

  footer p {
    margin: 4px 0;
  }

  footer.site[data-col='compare'] {
    max-width: var(--col-compare);
  }

  footer.site[data-col='catalog'] {
    max-width: var(--col-catalog);
  }

  footer.site[data-col='lists'] {
    max-width: var(--col-lists);
  }

  footer.site[data-col='path'] {
    max-width: var(--col-path);
  }

  .notices {
    position: fixed;
    left: 50%;
    bottom: 84px;
    transform: translateX(-50%);
    display: grid;
    gap: 6px;
    width: min(92vw, 520px);
    z-index: 50;
    pointer-events: none;
  }

  .notice {
    padding: 10px 14px;
    border-radius: 10px;
    background: var(--text);
    color: var(--bg);
    box-shadow: 0 4px 16px rgb(0 0 0 / 20%);
    font-size: 0.95rem;
  }

  .notice.error {
    background: var(--c-error);
    color: #fff;
  }
</style>
