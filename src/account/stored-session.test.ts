/**
 * A page follows the session this browser holds, whether or not anything told it: a page that
 * started signed out has no account service to hear from. Each "page" is a fresh set of the app's modules, started as the app starts them,
 * over the real supabase-js and ./fake-host.ts. Pages share one localStorage; a write in one is
 * told to the others as a storage event, when the test says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLesson } from '../progress/progress';
import type { AccountBackend } from './backend';
import { SESSION_KEY, storedUser } from './config';
import { ANN, BOB, createFakeHost, emailOf, sessionOf, type FakeHost } from './fake-host';

const SIGNED_OUT =
  'You are signed out here, so your settings and progress do not show. Anything kept in your account shows again when you sign in.';
const person = (id: string) => ({ id, email: emailOf(id) });

let host: FakeHost;
let store: Map<string, string>;
let full: boolean;
let pages: { close(): void }[];
/** No request gets an answer. */
let offline: boolean;
/** Auth refuses to renew any session: it is over. */
let over: boolean;
/** The account service's part of the site can be loaded. */
let chunk: boolean;
/** The page opened last has loaded its modules and started: from here on, only timers matter. */
let started: boolean;

const realTimeout = setTimeout;

type Heard = Record<string, ((e: object) => void)[]>;

async function openPage({ hash = '', search = '', loads: chunkLoads = true, memory = false } = {}) {
  chunk = chunkLoads;
  started = false;
  vi.resetModules();
  const heard: Heard = {};
  vi.stubGlobal('addEventListener', (type: string, f: (e: object) => void) =>
    (heard[type] ??= []).push(f),
  );
  vi.stubGlobal('location', { search, hash, pathname: '/', origin: 'https://x.test' });
  const accounts = await import('./account.svelte');
  const { createSupabaseBackend } = await import('./supabase');
  const syncing = await import('./sync.svelte');
  const state = await import('../ui/state.svelte');
  const { progress } = await import('../ui/progress.svelte');
  const copy = await import('../ui/own-copy');
  let loads = 0;
  let closed = false;
  const service = createSupabaseBackend(
    { url: 'https://auth.example.test', anonKey: 'anon' },
    {
      fetch: (input, init) =>
        offline
          ? Promise.reject(new TypeError('Failed to fetch'))
          : over && String(input).includes('/auth/v1/token')
            ? Promise.resolve(
                Response.json(
                  { code: 400, error_code: 'refresh_token_not_found', msg: 'Not found' },
                  { status: 400 },
                ),
              )
            : host.fetch(input, init),
      // Where the browser takes no write, supabase-js keeps to its memory, which is empty.
      storage: memory
        ? { getItem: () => null, setItem: () => {}, removeItem: () => {} }
        : host.storage,
      pauseMs: 1,
      signOutWaitMs: 50,
    },
  );
  /** What supabase-js says: this page's own news, and what other tabs tell it. */
  let says: (id: string | null) => void = () => {};
  const backend: AccountBackend = {
    ...service,
    onUserChange: (listener) => {
      loads++;
      says = (id) => listener(id === null ? null : person(id));
      return service.onUserChange((user) => {
        if (!closed) listener(user);
      });
    },
  };
  accounts.useBackendForTests(async () => {
    if (!chunk) throw new TypeError('Failed to fetch dynamically imported module');
    return backend;
  });
  accounts.startAccounts();
  started = true;
  const page = {
    accounts,
    service,
    state,
    progress,
    copy,
    syncing,
    sync: syncing.sync,
    loads: () => loads,
    says: (id: string | null) => says(id),
    /** The browser tells this page that another tab wrote this key. */
    async told(key: string | null = SESSION_KEY) {
      for (const f of heard.storage ?? []) f({ key });
      await page.settle();
    },
    async back(persisted = true) {
      for (const f of heard.pageshow ?? []) f({ persisted });
      await page.settle();
    },
    async settle() {
      await new Promise((r) => setTimeout(r, 10));
      await syncing.accountSettled();
    },
    user: () => accounts.account.user?.id ?? null,
    notices: () => state.notices.map((n) => n.text),
    reads: (slug: string) =>
      progress.update((p) => setLesson(p, 'bst', slug, true, new Date().toISOString())),
    lessons: () => Object.keys(progress.current.pages.bst?.lessons ?? {}).sort(),
    close: () => {
      closed = true;
      syncing.sync.stop();
    },
  };
  pages.push(page);
  await page.settle();
  return page;
}

/** A session stored by some tab (null: removed). No page is told. */
const signIn = (id: string | null) => host.otherTab(id === null ? null : sessionOf(id));
const lessonsOf = (id: string) => {
  const row = host.tables.preferences.find((r) => r.owner === id);
  const pagesOf = (row?.progress as { pages?: { bst?: { lessons: object } } })?.pages;
  return Object.keys(pagesOf?.bst?.lessons ?? {}).sort();
};
const flush = async (p: { sync: { flush(): Promise<unknown> } }) => void (await p.sync.flush());

beforeEach(() => {
  store = new Map();
  full = offline = over = false;
  pages = [];
  host = createFakeHost();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { visibilityState: 'visible' });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (k === SESSION_KEY ? host.storage.getItem(k) : (store.get(k) ?? null)),
    setItem: (k: string, v: string) => {
      if (full && !store.has(k)) throw new Error('QuotaExceededError');
      store.set(k, String(v));
    },
    removeItem: (k: string) =>
      k === SESSION_KEY ? host.storage.removeItem(k) : void store.delete(k),
  });
});
afterEach(() => {
  for (const p of pages) p.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a page that started signed out', () => {
  it('hears of a sign-in: shows them, and what it did before goes to them', async () => {
    const page = await openPage();
    expect(page.loads()).toBe(0);
    page.reads('before');
    signIn(BOB);
    page.reads('not-told-yet');
    await page.told();
    expect([page.user(), page.copy.holdsCopyOf(BOB), page.loads()]).toEqual([BOB, true, 1]);
    page.reads('after');
    await flush(page);
    expect(lessonsOf(BOB)).toEqual(['after', 'before', 'not-told-yet']);
    expect(page.copy.copyHasAnything(null)).toBe(false);
  });

  it.each([1, 2])('two tabs, three, and a reload: Bob’s work stays his (order %i)', async (n) => {
    const tabs = [await openPage(), await openPage(), await openPage()] as const;
    signIn(BOB);
    const order = n === 1 ? tabs : [...tabs].reverse();
    for (const [i, t] of order.entries()) {
      t.reads(`tab-${i}-before`);
      await t.told();
      t.reads(`tab-${i}-after`);
      await flush(t);
    }
    const again = await openPage();
    expect(again.lessons()).toHaveLength(6);
    expect(lessonsOf(BOB)).toHaveLength(6);
    // He signs out in one; the others hear.
    await again.accounts.signOut();
    for (const t of tabs) await t.told();
    expect(tabs.map((t) => [t.user(), t.lessons()])).toEqual(tabs.map(() => [null, []]));
    signIn(ANN);
    for (const t of tabs) await t.told();
    await flush(tabs[0]);
    expect(lessonsOf(ANN)).toEqual([]);
    expect(tabs[1].lessons()).toEqual([]);
  });

  it('loaded again before it was told: what it left is Bob’s, and not the next person’s', async () => {
    const other = await openPage();
    const page = await openPage();
    // He has a copy here, so the next load starts with it.
    signIn(BOB);
    await other.told();
    other.reads('first');
    await flush(other);
    page.reads('left');
    const again = await openPage();
    expect(again.lessons()).toEqual(['first', 'left']);
    await flush(again);
    expect(lessonsOf(BOB)).toEqual(['first', 'left']);
    await again.accounts.signOut();
    signIn(ANN);
    await again.told();
    expect([again.lessons(), lessonsOf(ANN)]).toEqual([[], []]);
  });

  it('only for the session’s key, or when everything was cleared', async () => {
    const page = await openPage();
    signIn(BOB);
    await page.told('stepwise:theme');
    expect(page.user()).toBeNull();
    await page.told(null);
    expect(page.user()).toBe(BOB);
  });

  it('back from the browser’s cache, where nothing reaches it, it looks again', async () => {
    const page = await openPage();
    signIn(BOB);
    await page.back(false);
    expect(page.user()).toBeNull();
    await page.back();
    expect(page.user()).toBe(BOB);
  });

  /** Bob signs in and out while the page is in the cache. His lesson was on it before. */
  async function bobWasHere(page: Awaited<ReturnType<typeof openPage>>) {
    const other = await openPage();
    page.reads('bobs');
    page.state.setPref('theme', 'dark');
    signIn(BOB);
    await other.told();
    await flush(other);
    await other.accounts.signOut();
    expect(lessonsOf(BOB)).toEqual(['bobs']);
  }

  it('back from the cache it shows its copy as it is stored now, though the person is the same', async () => {
    const page = await openPage();
    await bobWasHere(page);
    const applied = vi.fn();
    page.state.onPrefsApplied(applied);
    await page.back();
    // An open page follows the speed and the detail.
    expect(applied).toHaveBeenCalledTimes(1);
    expect([page.user(), page.lessons(), page.state.prefs.theme]).toEqual([null, [], 'auto']);
    expect(page.notices()).toEqual([]);
    page.reads('visitor');
    signIn(ANN);
    await page.told();
    await flush(page);
    expect(lessonsOf(ANN)).toEqual(['visitor']);
  });

  it('back from the cache after the next visitor has worked: theirs only', async () => {
    const page = await openPage();
    await bobWasHere(page);
    (await openPage()).reads('visitor');
    await page.back();
    expect(page.lessons()).toEqual(['visitor']);
  });

  it('back from the cache as somebody else is signed in: nothing old goes to them', async () => {
    const page = await openPage();
    const { seen } = await import('../ui/new-since.svelte');
    await bobWasHere(page);
    seen.last = '2026-11-09-wave-8';
    signIn(ANN);
    await page.back();
    await flush(page);
    expect([page.user(), page.lessons(), lessonsOf(ANN)]).toEqual([ANN, [], []]);
    expect(host.tables.preferences.find((r) => r.owner === ANN)?.last_release ?? null).toBeNull();
  });

  it.each([null, ANN])(
    'back from the cache with nothing changed, it does nothing (%s)',
    async (id) => {
      signIn(id);
      const page = await openPage();
      page.reads('mine');
      page.state.setPref('speed', 2);
      await flush(page);
      const told = vi.fn();
      page.copy.onCopyChanged(told);
      page.copy.onCopyLeaving(told);
      page.state.onPrefsApplied(told);
      const asked = host.sent.length;
      await page.back();
      await page.back();
      expect([told.mock.calls.length, page.notices(), host.sent.length]).toEqual([0, [], asked]);
      expect([page.user(), page.lessons(), page.state.prefs.speed]).toEqual([id, ['mine'], 2]);
    },
  );

  it('back from the cache it keeps what the browser had no room for, and the open tab', async () => {
    const page = await openPage();
    page.reads('stored');
    page.state.prefs.tab = 'trace';
    full = true;
    page.state.setPref('speed', 4);
    page.state.setPref('theme', 'dark');
    store.delete('stepwise:progress');
    page.reads('only-here');
    full = false;
    store.set('stepwise:detail', '3');
    await page.back();
    const { theme, speed, tab, detail } = page.state.prefs;
    expect([theme, speed, tab, detail]).toEqual(['dark', 4, 'trace', 3]);
    expect(page.lessons()).toEqual(['only-here', 'stored']);
    expect(page.state.prefsAreStored()).toBe(false);
  });

  it('without a connection it holds their copy all the same', async () => {
    const page = await openPage();
    offline = true;
    signIn(BOB);
    page.reads('x');
    await page.told();
    expect([page.user(), page.copy.holdsCopyOf(BOB), page.lessons()]).toEqual([BOB, true, ['x']]);
  });

  it('a session that cannot be read changes nothing', async () => {
    const page = await openPage();
    host.storage.setItem(SESSION_KEY, 'not a session');
    await page.told();
    expect([page.user(), page.loads(), page.notices()]).toEqual([null, 0, []]);
  });
});

describe('a page that shows somebody', () => {
  it('lets go, and says so once, when no session is stored any more', async () => {
    signIn(ANN);
    const page = await openPage();
    page.reads('ann');
    signIn(null);
    await page.told();
    page.says(null);
    await page.told();
    expect([page.user(), page.lessons(), page.notices()]).toEqual([null, [], [SIGNED_OUT]]);
    page.reads('visitor');
    signIn(BOB);
    await page.told();
    await flush(page);
    expect(lessonsOf(BOB)).toEqual(['visitor']);
  });

  it('goes over to whoever is stored instead, without a notice', async () => {
    signIn(ANN);
    const page = await openPage();
    page.reads('ann');
    signIn(BOB);
    await page.told();
    expect([page.user(), page.lessons(), page.notices()]).toEqual([BOB, [], []]);
    expect(lessonsOf(BOB)).toEqual([]);
  });

  it('stays as it is when the same person’s session is renewed', async () => {
    signIn(ANN);
    const page = await openPage();
    page.reads('ann');
    const told = vi.fn();
    page.copy.onCopyChanged(told);
    signIn(ANN);
    await page.told();
    expect([page.user(), page.lessons(), told.mock.calls.length]).toEqual([ANN, ['ann'], 0]);
  });

  it('stays as it is when the session cannot be read', async () => {
    signIn(ANN);
    const page = await openPage();
    host.storage.setItem(SESSION_KEY, 'not a session');
    await page.told();
    expect([page.user(), page.notices()]).toEqual([ANN, []]);
  });

  it('a session that ends elsewhere, when the page shows nobody already, lets go', async () => {
    signIn(ANN);
    (await openPage()).reads('ann');
    const page = await openPage();
    page.accounts.account.user = null;
    signIn(null);
    await page.told();
    expect([page.copy.holdsCopyOf(null), page.lessons(), page.notices()]).toEqual([true, [], []]);
  });

  it('does not say "signed out here" over its own Sign out', async () => {
    signIn(ANN);
    const page = await openPage();
    const pressed = page.accounts.signOut();
    signIn(null);
    await page.told();
    await pressed;
    expect(page.notices()).toHaveLength(1);
    expect(page.notices()[0]).toMatch(/^Signed out, so/);
  });

  it('a session that ends in the same tab, when the page shows nobody already, lets go', async () => {
    signIn(ANN);
    const first = await openPage();
    first.reads('ann');
    const page = await openPage();
    // As after a start that could not renew the session: nobody shown, her copy held.
    page.accounts.account.user = null;
    signIn(null);
    page.says(null);
    expect([page.copy.holdsCopyOf(null), page.lessons()]).toEqual([true, []]);
  });
});

describe('an embed', () => {
  it('keeps to the copy of who is signed in, and never asks the account service', async () => {
    signIn(ANN);
    const first = await openPage();
    first.reads('ann');
    await flush(first);
    const embed = await openPage({ hash: '#embed=1' });
    expect(embed.lessons()).toEqual(['ann']);
    signIn(null);
    await embed.told();
    expect([embed.copy.holdsCopyOf(null), embed.lessons()]).toEqual([true, []]);
    embed.reads('visitor');
    signIn(BOB);
    await embed.told();
    expect([embed.copy.holdsCopyOf(BOB), embed.lessons()]).toEqual([true, ['visitor']]);
    expect([embed.user(), embed.loads(), embed.notices()]).toEqual([null, 0, []]);
    // Somebody whose copy here is still empty: what an embed does is theirs from the start.
    signIn(ANN);
    store.clear();
    const fresh = await openPage({ hash: '#ex=z&embed=1&lesson=x' });
    expect([fresh.copy.holdsCopyOf(ANN), fresh.loads()]).toEqual([true, 0]);
  });

  it('back from the cache it reads its copy again', async () => {
    signIn(ANN);
    const embed = await openPage({ hash: '#embed=1' });
    expect(embed.lessons()).toEqual([]);
    (await openPage()).reads('ann');
    await embed.back();
    expect([embed.lessons(), embed.loads(), embed.notices()]).toEqual([['ann'], 0, []]);
  });
});

describe('work left in nobody’s copy', () => {
  const leave = () => store.set('stepwise:theme', '"dark"');

  it('is taken quietly as the page starts; with no room it stays, and nothing is said', async () => {
    signIn(ANN);
    const first = await openPage();
    first.state.setPref('speed', 2);
    await flush(first);
    leave();
    full = true;
    const page = await openPage();
    expect([page.state.prefs.theme, page.notices()]).toEqual(['auto', []]);
    expect(store.get('stepwise:theme')).toBe('"dark"');
    full = false;
    const next = await openPage();
    expect([next.state.prefs.theme, next.state.prefs.speed]).toEqual(['dark', 2]);
    expect(store.has('stepwise:theme')).toBe(false);
    await flush(next);
    const row = host.tables.preferences.find((r) => r.owner === ANN)!;
    expect((row.prefs as { theme: { value: string } }).theme.value).toBe('dark');
  });

  it('is left alone by a page that could not store something of its own', async () => {
    signIn(ANN);
    const page = await openPage();
    full = true;
    page.reads('only-here');
    store.set('stepwise:theme', '"dark"');
    page.syncing.takeLeftBehind(ANN);
    expect(page.lessons()).toEqual(['only-here']);
    full = false;
    page.reads('stored');
    full = true;
    page.state.setPref('speed', 4);
    page.syncing.takeLeftBehind(ANN);
    expect(page.syncing.sync.status).toBe('saved');
    await flush(page);
    const row = host.tables.preferences.find((r) => r.owner === ANN)!;
    expect(row.prefs).toMatchObject({ speed: { value: 4 } });
  });

  it('the page’s parts are told, as its recent pages may be among it', async () => {
    signIn(ANN);
    const page = await openPage();
    page.reads('ann');
    await flush(page);
    store.set('stepwise:recent', '[]');
    leave();
    const told = vi.fn();
    page.copy.onCopyChanged(told);
    page.syncing.takeLeftBehind(ANN);
    expect([told.mock.calls.length, page.state.prefs.theme, page.lessons()]).toEqual([
      1,
      'dark',
      ['ann'],
    ]);
    // And it goes to their account with the next write.
    await flush(page);
    const row = host.tables.preferences.find((r) => r.owner === ANN)!;
    expect(row.prefs).toMatchObject({ theme: { value: 'dark' } });
  });

  it('a page knows when another tab has removed the copy it holds', async () => {
    const visitor = await openPage();
    expect(visitor.copy.heldCopyIsThere()).toBe(true);
    signIn(ANN);
    const page = await openPage();
    page.reads('ann');
    expect(page.copy.heldCopyIsThere()).toBe(true);
    visitor.copy.removeCopyOf(ANN);
    expect(page.copy.heldCopyIsThere()).toBe(false);
  });

  it('is not taken for anybody but the person whose copy the page holds', async () => {
    signIn(ANN);
    const page = await openPage();
    leave();
    page.syncing.takeLeftBehind(BOB);
    expect([page.copy.holdsCopyOf(ANN), store.has('stepwise:theme')]).toEqual([true, true]);
  });
});

describe('what supabase-js says is checked against what is stored', () => {
  /** The adapter alone, and whom it passes on. */
  async function adapter({ own = false } = {}) {
    // supabase-js keeps the session in memory when localStorage takes no write as it starts.
    const m = new Map<string, string>();
    const memory = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
    const { createSupabaseBackend } = await import('./supabase');
    const passed: (string | null)[] = [];
    const channels: { fire(data: object): void }[] = [];
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        private on: ((e: object) => void)[] = [];
        constructor() {
          channels.push(this as never);
        }
        addEventListener(_t: string, f: (e: object) => void) {
          this.on.push(f);
        }
        postMessage() {}
        close() {}
        fire(data: object) {
          for (const f of this.on) f({ data });
        }
      },
    );
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {} });
    const backend = createSupabaseBackend(
      { url: 'https://auth.example.test', anonKey: 'anon' },
      {
        fetch: (input, init) =>
          offline
            ? Promise.reject(new TypeError('Failed to fetch'))
            : String(input).includes('/verify')
              ? Promise.resolve(Response.json(sessionOf(ANN)))
              : host.fetch(input, init),
        storage: own ? memory : host.storage,
        pauseMs: 2,
        signOutWaitMs: 50,
      },
    );
    backend.onUserChange((u) => passed.push(u?.id ?? null));
    await new Promise((r) => setTimeout(r, 80));
    passed.length = 0;
    return {
      backend,
      passed,
      tab: (id: string | null) =>
        channels.at(-1)!.fire({
          event: id ? 'SIGNED_IN' : 'SIGNED_OUT',
          session: id ? sessionOf(id) : null,
        }),
    };
  }
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('passes it on at once when they agree', async () => {
    const a = await adapter();
    signIn(ANN);
    a.tab(ANN);
    await wait(2);
    expect(a.passed).toEqual([ANN]);
  });

  it('waits for a session that is a moment late', async () => {
    const a = await adapter();
    a.tab(BOB);
    await wait(10);
    expect(a.passed).toEqual([]);
    signIn(BOB);
    await wait(20);
    expect(a.passed).toEqual([BOB]);
  });

  it('passes on whoever is stored when they do not agree, or nobody', async () => {
    const a = await adapter();
    a.tab(ANN);
    await wait(150);
    expect(a.passed).toEqual([null]);
    signIn(BOB);
    a.tab(ANN);
    await wait(150);
    expect(a.passed).toEqual([null, BOB]);
  });

  it('"nobody" is no news while a session is stored', async () => {
    const a = await adapter();
    signIn(ANN);
    a.tab(null);
    await wait(150);
    expect(a.passed).toEqual([]);
  });

  it('newer news replaces what is still waiting', async () => {
    const a = await adapter();
    a.tab(ANN);
    await wait(5);
    signIn(BOB);
    a.tab(BOB);
    await wait(150);
    expect(a.passed).toEqual([BOB]);
  });

  it('believes supabase-js where the browser stores nothing', async () => {
    full = true;
    const a = await adapter({ own: true });
    const passed: (string | null)[] = [];
    a.backend.onUserChange((u) => passed.push(u?.id ?? null));
    a.tab(ANN);
    await wait(5);
    expect(passed).toContain(ANN);
    // A check finds them, though nothing is in the browser's storage.
    await a.backend.completeSignIn({ kind: 'token', tokenHash: 'x', type: 'email' });
    expect(host.storage.getItem(SESSION_KEY)).toBeNull();
    expect((await a.backend.currentUser())?.id).toBe(ANN);
    offline = true;
    expect((await a.backend.currentUser())?.id).toBe(ANN);
  });

  it('a check answers with whose session is stored', async () => {
    const a = await adapter();
    signIn(ANN);
    host.after = { request: 'GET auth/v1/user', run: () => signIn(null) };
    expect(await a.backend.currentUser()).toBeNull();
  });

  it('Sign out ends the session although its token could not be renewed just before', async () => {
    const a = await adapter();
    host.otherTab(sessionOf(ANN, -10));
    offline = true;
    vi.useFakeTimers();
    const check = a.backend.currentUser();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await check).toEqual(person(ANN));
    // supabase-js remembers the failure, and answers with it at once.
    const out = a.backend.signOut(ANN);
    await vi.advanceTimersByTimeAsync(5);
    expect(await out).toBeNull();
    expect(host.storage.getItem(SESSION_KEY)).toBeNull();
  });
});

describe('whose session is stored', () => {
  const from = (raw: string | null) => storedUser(() => ({ getItem: () => raw }));
  it('tells the person, nobody, and what cannot be read', () => {
    expect(from(JSON.stringify(sessionOf(ANN)))).toEqual(person(ANN));
    expect(from('{"user":{"id":"x","email":5}}')).toEqual({ id: 'x', email: null });
    expect(from(null)).toBeNull();
    for (const raw of ['', 'null', '{}', '{"user":{"id":7}}']) expect(from(raw)).toBeUndefined();
    expect(
      storedUser(() => {
        throw new Error('blocked');
      }),
    ).toBeUndefined();
  });
});

describe('a start without a connection, with a stored session whose token has run out', () => {
  /** Let this much time go by while the work runs. */
  async function during<T>(ms: number, work: Promise<T>): Promise<T> {
    await vi.advanceTimersByTimeAsync(ms);
    return work;
  }
  /** A page that has started, and its promise. Loading the modules takes real time. */
  async function starting(o: Parameters<typeof openPage>[0] = {}) {
    const page = openPage(o);
    while (!started) await new Promise((r) => realTimeout(r, 1));
    return { page };
  }
  /** supabase-js tries for about 25 seconds to renew the token. */
  const open = async (o: Parameters<typeof openPage>[0] = {}, ms = 40_000) =>
    during(ms, (await starting(o)).page);
  /** Ann has worked here before; then the browser is closed, and her token runs out. */
  async function annWasHere() {
    vi.useFakeTimers();
    signIn(ANN);
    const before = await open({}, 1000);
    before.reads('ann');
    await flush(before);
    before.close();
    host.otherTab(sessionOf(ANN, -10));
    host.sent.length = 0;
    offline = true;
  }
  const readsAndWrites = () => host.sent.filter((r) => r.includes(' preferences '));

  it('shows that person, whose copy it holds, and says nothing', async () => {
    await annWasHere();
    const { page: opening } = await starting();
    // Notices go after some seconds: look all along.
    const { notices } = await import('../ui/state.svelte');
    const said = new Set<string>();
    for (let i = 0; i < 60; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      for (const n of notices) said.add(n.text);
    }
    const page = await opening;
    expect([page.user(), page.accounts.account.checking, [...said]]).toEqual([ANN, false, []]);
    expect(page.state.notices).toBe(notices);
    expect([page.copy.holdsCopyOf(ANN), page.lessons()]).toEqual([true, ['ann']]);
  });

  it('each of their calls says that the server could not be reached', async () => {
    await annWasHere();
    const page = await open();
    const { MESSAGES } = await import('./backend');
    expect([page.sync.status, page.sync.problem]).toEqual(['offline', MESSAGES.unreachable]);
    const calls = [
      async () => (await page.accounts.connectAs(ANN)()).listExamples('bst'),
      () => page.syncing.deleteMyData(),
      () => page.sync.setNotifyNewPages(true),
    ];
    for (const call of calls) {
      const failed = expect(call()).rejects.toThrow(MESSAGES.unreachable);
      await during(40_000, failed);
    }
    expect([page.user(), page.lessons(), host.sent]).toEqual([ANN, ['ann'], []]);
  });

  it('somebody else signs them out first, and then each has their own work', async () => {
    await annWasHere();
    const page = await open();
    page.reads('as-ann');
    // Also with the library's own waits over, when it tries the server again.
    await vi.advanceTimersByTimeAsync(70_000);
    const start = Date.now();
    const out = page.accounts.signOut();
    await vi.waitFor(() => expect(page.user()).toBeNull(), { timeout: 5000 });
    await out;
    expect(Date.now() - start).toBeLessThan(1000);
    expect([host.storage.getItem(SESSION_KEY), page.lessons()]).toEqual([null, []]);
    page.reads('ben');
    offline = false;
    signIn(BOB);
    await during(1000, page.told());
    await flush(page);
    expect(lessonsOf(BOB)).toEqual(['ben']);
    await during(1000, page.accounts.signOut());
    signIn(ANN);
    await during(1000, page.told());
    await flush(page);
    expect([lessonsOf(ANN), lessonsOf(BOB)]).toEqual([['ann', 'as-ann'], ['ben']]);
  });

  it('once the connection is back it syncs as them, once', async () => {
    await annWasHere();
    store.set('stepwise:theme', '"dark"');
    const page = await open();
    page.reads('offline');
    await vi.advanceTimersByTimeAsync(20_000);
    expect([page.sync.status, host.sent]).toEqual(['offline', []]);
    const told = vi.fn();
    page.copy.onCopyChanged(told);
    offline = false;
    await vi.advanceTimersByTimeAsync(120_000);
    expect([page.user(), page.sync.status, page.notices()]).toEqual([ANN, 'saved', []]);
    expect(readsAndWrites()).toEqual(['GET preferences as Ann', 'PATCH preferences as Ann']);
    expect([lessonsOf(ANN), told.mock.calls.length]).toEqual([['ann', 'offline'], 0]);
    const row = host.tables.preferences.find((r) => r.owner === ANN)!;
    expect(row.prefs).toMatchObject({ theme: { value: 'dark' } });
    expect(store.has('stepwise:theme')).toBe(false);
  });

  it('a session that is over after all lets go once the connection is back, and says so', async () => {
    await annWasHere();
    const page = await open();
    offline = false;
    over = true;
    const said: string[] = [];
    for (let i = 0; i < 120; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      for (const t of page.notices()) if (!said.includes(t)) said.push(t);
    }
    expect([page.user(), page.lessons(), said]).toEqual([null, [], [SIGNED_OUT]]);
    expect(page.copy.copyHasAnything(ANN)).toBe(true);
  });

  it('a session the server says is over is nobody’s: the page lets go at once', async () => {
    await annWasHere();
    offline = false;
    over = true;
    const page = await open({}, 1000);
    expect([page.user(), page.copy.holdsCopyOf(null), page.lessons()]).toEqual([null, true, []]);
    expect([page.notices(), host.storage.getItem(SESSION_KEY)]).toEqual([[SIGNED_OUT], null]);
    page.reads('ben');
    signIn(BOB);
    await during(1000, page.told());
    await flush(page);
    expect([lessonsOf(ANN), lessonsOf(BOB)]).toEqual([['ann'], ['ben']]);
  });

  it('loaded again in the middle: what was done meanwhile is in the copy of who is shown', async () => {
    await annWasHere();
    const { page: first } = await starting();
    await vi.advanceTimersByTimeAsync(5000);
    const { progress } = await import('../ui/progress.svelte');
    progress.update((p) => setLesson(p, 'bst', 'meanwhile', true, new Date().toISOString()));
    const again = await open();
    await first;
    expect([again.user(), again.lessons()]).toEqual([ANN, ['ann', 'meanwhile']]);
    expect(again.copy.copyHasAnything(null)).toBe(false);
  });

  it.each([null, BOB])('another tab changes the session while it waits (%s)', async (id) => {
    await annWasHere();
    const { page: opening } = await starting();
    await vi.advanceTimersByTimeAsync(5000);
    signIn(id);
    const page = await during(40_000, opening);
    expect([page.user(), page.copy.holdsCopyOf(id), page.lessons()]).toEqual([id, true, []]);
    expect(lessonsOf(ANN)).toEqual(['ann']);
  });

  it('an emailed link asks before it takes their place', async () => {
    await annWasHere();
    const page = await open({ search: '?token_hash=x&type=email' });
    expect([page.user(), page.accounts.account.finishLink]).toEqual([ANN, null]);
    expect(page.accounts.account.switchTo).not.toBeNull();
  });

  it('an emailed link, when the session is over: nobody is shown, and nobody’s copy', async () => {
    await annWasHere();
    offline = false;
    over = true;
    const page = await open({ search: '?token_hash=x&type=email' }, 1000);
    expect([page.user(), page.accounts.account.switchTo]).toEqual([null, null]);
    expect(page.accounts.account.finishLink).not.toBeNull();
    expect([page.copy.holdsCopyOf(null), page.lessons()]).toEqual([true, []]);
  });

  it('an embed keeps to their copy, and asks nobody', async () => {
    await annWasHere();
    const embed = await open({ hash: '#embed=1' }, 1000);
    expect([embed.lessons(), embed.user(), embed.loads()]).toEqual([['ann'], null, 0]);
  });
});

describe('a start where the account service does not load', () => {
  it('shows who is stored, whose copy it holds; a later change syncs as them', async () => {
    signIn(ANN);
    const before = await openPage();
    before.reads('ann');
    await flush(before);
    const page = await openPage({ loads: false });
    const { MESSAGES } = await import('./backend');
    expect([page.user(), page.lessons()]).toEqual([ANN, ['ann']]);
    expect([page.notices(), page.sync.status]).toEqual([[MESSAGES.unreachable], 'offline']);
    chunk = true;
    page.reads('later');
    await flush(page);
    await page.settle();
    expect([page.user(), lessonsOf(ANN)]).toEqual([ANN, ['ann', 'later']]);
  });

  it.each([ANN, BOB])('Sign out ends their session here, and nobody else’s (%s)', async (id) => {
    signIn(ANN);
    (await openPage()).reads('ann');
    const page = await openPage({ loads: false });
    signIn(id);
    await page.accounts.signOut();
    const left = id === BOB ? BOB : null;
    expect([storedUser()?.id ?? null, page.user(), page.lessons()]).toEqual([left, left, []]);
  });
});

describe('a check that ends without an answer', () => {
  it('shows nobody when another tab has signed them out meanwhile', async () => {
    signIn(ANN);
    (await openPage()).reads('ann');
    host.after = {
      request: 'GET auth/v1/user',
      run: () => {
        signIn(null);
        throw new TypeError('Failed to fetch');
      },
    };
    const page = await openPage();
    expect([page.user(), page.copy.holdsCopyOf(null), page.lessons()]).toEqual([null, true, []]);
  });

  it.each([[''], ['?token_hash=x&type=email']])(
    'a stored session supabase-js cannot use (no room) is not shown, nor its copy (address "%s")',
    async (search) => {
      signIn(ANN);
      (await openPage()).reads('ann');
      full = true;
      const page = await openPage({ memory: true, search });
      expect([page.user(), page.copy.holdsCopyOf(null), page.lessons()]).toEqual([null, true, []]);
      expect(page.notices()).toEqual([]);
    },
  );
});

describe('while a person’s data is being deleted', () => {
  type Page = Awaited<ReturnType<typeof openPage>>;
  const DELETE = 'POST /rest/v1/rpc/delete_my_data';
  const LOGOUT = 'POST /auth/v1/logout';
  const SAVE = 'PATCH /rest/v1/preferences';

  /**
   * Hold the first request like this on its way to the host, or its answer on the way back, until
   * it is released; or until it is lost, as when the connection is.
   */
  function hold(request: string, leg: 'there' | 'back') {
    const real = host.fetch;
    let release: () => void = () => {};
    let lose: () => void = () => {};
    const gate = new Promise<void>((resolve, reject) => {
      release = resolve;
      lose = () => reject(new TypeError('Failed to fetch'));
    });
    let held = false;
    host.fetch = async (input, init) => {
      const is = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
      if (held || is !== request) return real(input, init);
      const answer = leg === 'back' ? await real(input, init) : null;
      held = true;
      await gate;
      return answer ?? real(input, init);
    };
    return { held: () => vi.waitFor(() => expect(held).toBe(true)), release, lose };
  }

  /** Ann, with a lesson and a theme in her account, and one lesson not saved yet. */
  async function annsPage() {
    signIn(ANN);
    const page = await openPage();
    page.reads('saved');
    page.state.setPref('theme', 'dark');
    await flush(page);
    expect(lessonsOf(ANN)).toEqual(['saved']);
    page.reads('unsaved');
    host.sent = [];
    return page;
  }
  /** Whom this page has been told of, from here on. */
  function heardBy(page: Page) {
    const heard: (string | null)[] = [];
    page.accounts.onAccountUser((user) => heard.push(user?.id ?? null));
    return heard;
  }
  /** What was asked of a person's settings and progress since the delete was pressed. */
  const synced = (id: string) =>
    host.sent.filter((s) => s.endsWith(`preferences as ${id === ANN ? 'Ann' : 'Bob'}`));

  /** Nothing of Ann's is left in her account, on the page, in this browser or for Bob. */
  async function nothingLeft(page: Page) {
    expect(Object.values(host.rowsOf(ANN)).flat()).toEqual([]);
    expect(page.copy.copyHasAnything(ANN)).toBe(false);
    expect([page.lessons(), page.state.prefs.theme]).toEqual([[], 'auto']);
    signIn(BOB);
    await page.told();
    await flush(page);
    expect([page.user(), page.lessons(), lessonsOf(BOB)]).toEqual([BOB, [], []]);
  }

  const news: Record<string, (page: Page) => void> = {
    'another tab renews her session': (page) => {
      signIn(ANN);
      void page.told();
    },
    'she comes back to the tab': (page) => page.says(ANN),
    'the page is back from the cache': (page) => void page.back(),
  };
  const moments: [string, 'there' | 'back'][] = [
    [DELETE, 'there'],
    [DELETE, 'back'],
    [LOGOUT, 'there'],
    [LOGOUT, 'back'],
  ];
  const cases = Object.keys(news).flatMap((n) => moments.map((m) => [n, ...m] as const));

  it.each(cases)(
    '%s, with %s on its way %s: nothing is read or written',
    async (n, request, leg) => {
      const page = await annsPage();
      const heard = heardBy(page);
      const at = hold(request, leg);
      const over = page.syncing.deleteMyData();
      await at.held();
      news[n]!(page);
      expect(heard).toContain(ANN);
      // Were a sync to start, it would be over by now.
      await page.settle();
      expect(page.sync.status).toBe('off');
      at.release();
      await over;
      await page.settle();
      expect(synced(ANN)).toEqual([]);
      expect(page.user()).toBeNull();
      await nothingLeft(page);
    },
  );

  it.each(['there', 'back'] as const)(
    'her token is renewed for the delete itself (held on its way %s)',
    async (leg) => {
      const page = await annsPage();
      const heard = heardBy(page);
      host.otherTab(sessionOf(ANN, 60));
      const at = hold(DELETE, leg);
      const over = page.syncing.deleteMyData();
      await at.held();
      await vi.waitFor(() => expect(heard).toContain(ANN));
      await page.settle();
      at.release();
      await over;
      await page.settle();
      expect(synced(ANN)).toEqual([]);
      await nothingLeft(page);
    },
  );

  it.each([
    ['', false],
    [', in a browser with no room', true],
  ])('confirmed again while a save sent before the press is on its way%s', async (_, noRoom) => {
    const page = await annsPage();
    full = noRoom;
    const at = hold(SAVE, 'there');
    void page.sync.flush();
    await at.held();
    const over = page.syncing.deleteMyData();
    // The delete waits for that save: the sync is stopped by now.
    await vi.waitFor(() => expect(page.sync.status).toBe('off'));
    page.says(ANN);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(host.sent.filter((s) => s.includes('delete_my_data'))).toEqual([]);
    at.release();
    await over;
    await page.settle();
    expect(synced(ANN)).toEqual(['PATCH preferences as Ann']);
    full = false;
    await nothingLeft(page);
  });

  it('a delete that fails starts her sync again, and a later try works as ever', async () => {
    const page = await annsPage();
    const at = hold(DELETE, 'there');
    const over = page.syncing.deleteMyData();
    await at.held();
    page.says(ANN);
    await page.settle();
    expect(page.lessons()).toEqual(['saved', 'unsaved']);
    expect(synced(ANN)).toEqual([]);
    // The sync that starts again fails too, at once: no answer at all would be asked for again.
    const works = host.fetch;
    host.fetch = async () => Response.json({ message: 'down' }, { status: 500 });
    at.lose();
    await expect(over).rejects.toThrow('Could not reach the account server.');
    await page.settle();
    expect([page.user(), page.sync.status, page.lessons()]).toEqual([
      ANN,
      'offline',
      ['saved', 'unsaved'],
    ]);
    // The host is back: confirmed again, she is synced, once.
    host.fetch = works;
    host.sent = [];
    page.says(ANN);
    await page.settle();
    page.says(ANN);
    await page.settle();
    expect(synced(ANN)).toEqual(['GET preferences as Ann', 'PATCH preferences as Ann']);
    expect([page.sync.status, lessonsOf(ANN)]).toEqual(['saved', ['saved', 'unsaved']]);
    // And the next delete keeps it stopped again.
    const again = hold(DELETE, 'back');
    const second = page.syncing.deleteMyData();
    await again.held();
    host.sent = [];
    page.says(ANN);
    await page.settle();
    again.release();
    await second;
    await page.settle();
    expect(synced(ANN)).toEqual([]);
    await nothingLeft(page);
  });

  it('somebody else who signs in meanwhile is followed, and stays signed in', async () => {
    const page = await annsPage();
    const at = hold(DELETE, 'there');
    const over = page.syncing.deleteMyData();
    await at.held();
    signIn(BOB);
    await page.told();
    expect([page.user(), page.sync.status]).toEqual([BOB, 'saved']);
    page.reads('bobs');
    await flush(page);
    at.release();
    await over;
    await page.settle();
    page.reads('bobs-2');
    await flush(page);
    expect([page.user(), storedUser()?.id]).toEqual([BOB, BOB]);
    expect([page.lessons(), lessonsOf(BOB)]).toEqual([
      ['bobs', 'bobs-2'],
      ['bobs', 'bobs-2'],
    ]);
    expect(page.copy.copyHasAnything(ANN)).toBe(false);
    expect(host.sent.filter((s) => s.includes('logout'))).toEqual([]);
  });

  it.each([
    ['nobody', null],
    ['somebody else', BOB],
  ])('%s, and then her again: still nothing of hers is read or written', async (_, between) => {
    const page = await annsPage();
    const at = hold(DELETE, 'back');
    const over = page.syncing.deleteMyData();
    await at.held();
    signIn(between);
    await page.told();
    expect([page.user(), page.lessons()]).toEqual([between, []]);
    if (between) {
      page.reads('bobs');
      await flush(page);
    }
    signIn(ANN);
    await page.told();
    // The page shows her, and nothing of who was here in between.
    expect([page.user(), page.lessons(), page.sync.status]).toEqual([ANN, [], 'off']);
    at.release();
    await over;
    await page.settle();
    expect(synced(ANN)).toEqual([]);
    expect([page.user(), storedUser(), page.copy.copyHasAnything(ANN)]).toEqual([
      null,
      null,
      false,
    ]);
    expect(Object.values(host.rowsOf(ANN)).flat()).toEqual([]);
    expect(lessonsOf(BOB)).toEqual(between ? ['bobs'] : []);
  });

  it('nobody is signed in any more: the page lets go of her copy at once', async () => {
    const page = await annsPage();
    const at = hold(DELETE, 'back');
    const over = page.syncing.deleteMyData();
    await at.held();
    signIn(null);
    await page.told();
    expect([page.user(), page.copy.holdsCopyOf(null), page.lessons()]).toEqual([null, true, []]);
    at.release();
    await over;
    await nothingLeft(page);
  });

  it('signed in again after the delete, she has a sync like anybody', async () => {
    const page = await annsPage();
    await page.syncing.deleteMyData();
    expect(page.user()).toBeNull();
    signIn(ANN);
    await page.told();
    page.reads('new');
    await flush(page);
    expect([page.sync.status, page.lessons(), lessonsOf(ANN)]).toEqual(['saved', ['new'], ['new']]);
  });

  it('a yes that comes after the page has moved on leaves her sync as it was', async () => {
    const page = await annsPage();
    const ann = page.accounts.account.user;
    signIn(BOB);
    await page.told();
    await expect(page.syncing.deleteMyData(ann)).rejects.toThrow('so the request was not sent');
    signIn(ANN);
    await page.told();
    await page.settle();
    expect([page.sync.status, lessonsOf(ANN)]).toEqual(['saved', ['saved', 'unsaved']]);
  });

  it('two deletes at once: the sync stays stopped until both are over', async () => {
    const page = await annsPage();
    const first = hold(DELETE, 'there');
    const one = page.syncing.deleteMyData();
    await first.held();
    const second = hold(DELETE, 'there');
    const two = page.syncing.deleteMyData();
    await second.held();
    // The second fails; the first is still on its way.
    second.lose();
    await expect(two).rejects.toThrow('Could not reach the account server.');
    page.says(ANN);
    await page.settle();
    expect(synced(ANN)).toEqual([]);
    first.release();
    await one;
    await page.settle();
    expect(synced(ANN)).toEqual([]);
    await nothingLeft(page);
  });

  /** Her second tab, with one lesson of its own in her account. */
  async function secondTab() {
    const two = await openPage();
    two.reads('two');
    await flush(two);
    return two;
  }
  const wakes: Record<string, (two: Page) => Promise<unknown>> = {
    'whose last save failed, hears of her': async (two) => {
      two.says(ANN);
      await two.settle();
    },
    'saves a change': async (two) => {
      two.reads('three');
      await flush(two);
    },
    'reads the account again': (two) => two.sync.refresh(true),
  };

  it.each(Object.keys(wakes).flatMap((w) => [true, false].map((works) => [w, works] as const)))(
    'her second tab %s: it waits for the delete (which works: %s)',
    async (wake, works) => {
      const page = await annsPage();
      const two = await secondTab();
      if (wake.includes('failed')) {
        const works = host.fetch;
        host.fetch = async () => Response.json({ message: 'down' }, { status: 500 });
        two.reads('three');
        await flush(two);
        expect(two.sync.status).toBe('offline');
        host.fetch = works;
      }
      const at = hold(DELETE, works ? 'back' : 'there');
      const over = page.syncing.deleteMyData();
      await at.held();
      host.sent = [];
      await wakes[wake]!(two);
      expect([two.sync.status, synced(ANN)]).toEqual(['syncing', []]);
      if (works) {
        at.release();
        await over;
        // It looks again before it has heard that she is signed out.
        await flush(two);
        expect(synced(ANN)).toEqual([]);
        await two.told();
        expect([two.user(), two.lessons()]).toEqual([null, []]);
        await nothingLeft(page);
      } else {
        at.lose();
        await expect(over).rejects.toThrow('Could not reach the account server.');
        await page.settle();
        await flush(two);
        expect(two.sync.status).toBe('saved');
        expect(lessonsOf(ANN)).toEqual(two.lessons());
        expect(two.lessons()).toContain(wake.startsWith('reads') ? 'two' : 'three');
      }
      expect(store.has('stepwise:deleting')).toBe(false);
    },
  );

  it('a save of her second tab that the delete overtakes is not made again', async () => {
    const page = await annsPage();
    const two = await secondTab();
    two.reads('three');
    const save = hold(SAVE, 'there');
    const saving = flush(two);
    await save.held();
    const at = hold(DELETE, 'back');
    const over = page.syncing.deleteMyData();
    await at.held();
    save.release();
    await saving;
    expect(host.rowsOf(ANN).preferences).toEqual([]);
    at.release();
    await over;
    await two.told();
    await nothingLeft(page);
  });

  it('her second tab waits until she is signed out, not only until the answer', async () => {
    const page = await annsPage();
    const two = await secondTab();
    const at = hold(LOGOUT, 'there');
    const over = page.syncing.deleteMyData();
    await at.held();
    host.sent = [];
    two.reads('three');
    await flush(two);
    expect(synced(ANN)).toEqual([]);
    at.release();
    await over;
    await two.told();
    expect(Object.values(host.rowsOf(ANN)).flat()).toEqual([]);
  });

  it('her second tab read that she has nothing just before the delete: it adds nothing', async () => {
    const page = await annsPage();
    const two = await secondTab();
    host.tables.preferences = [];
    const read = hold('GET /rest/v1/preferences', 'back');
    const reading = two.sync.refresh(true);
    await read.held();
    const at = hold(DELETE, 'back');
    const over = page.syncing.deleteMyData();
    await at.held();
    read.release();
    await reading;
    expect(host.rowsOf(ANN).preferences).toEqual([]);
    at.release();
    await over;
    await two.told();
    await nothingLeft(page);
  });

  it('two people’s deletes, one after the other: each keeps its own person’s sync stopped', async () => {
    const page = await annsPage();
    const first = hold(DELETE, 'there');
    const anns = page.syncing.deleteMyData();
    await first.held();
    signIn(BOB);
    await page.told();
    const second = hold(DELETE, 'there');
    const bobs = page.syncing.deleteMyData();
    await second.held();
    host.sent = [];
    first.release();
    await anns;
    page.says(BOB);
    await page.settle();
    expect([page.user(), page.sync.status, synced(BOB)]).toEqual([BOB, 'off', []]);
    second.release();
    await bobs;
    expect([page.user(), host.tables.preferences]).toEqual([null, []]);
  });

  it('nobody else’s sync waits, and hers no longer than a delete can take', async () => {
    const two = await annsPage();
    two.copy.markDeleting(BOB);
    await flush(two);
    expect(two.sync.status).toBe('saved');
    const over = two.copy.markDeleting(ANN);
    two.reads('later');
    await flush(two);
    expect(two.sync.status).toBe('syncing');
    // The tab that was deleting is gone, and never said that it was over.
    store.set(
      'stepwise:deleting',
      JSON.stringify({ id: ANN, at: Date.now() - two.copy.DELETE_MAX_MS }),
    );
    await flush(two);
    expect([two.sync.status, lessonsOf(ANN)]).toEqual(['saved', ['later', 'saved', 'unsaved']]);
    // Nor does one from the future, when the clock has been set back since.
    store.set('stepwise:deleting', JSON.stringify({ id: ANN, at: Date.now() + 1e7 }));
    expect(two.copy.isBeingDeleted(ANN)).toBe(false);
    // One delete that ends says nothing about another that began after it.
    const newer = two.copy.markDeleting(ANN);
    over();
    expect(two.copy.isBeingDeleted(ANN)).toBe(true);
    newer();
    expect(two.copy.isBeingDeleted(ANN)).toBe(false);
  });
});
