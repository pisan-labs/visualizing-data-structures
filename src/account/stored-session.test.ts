/**
 * A page follows the session this browser holds, whether or not anything told it: a page that
 * started signed out has no account service to hear from. Each "page" is a fresh set of the app's modules, started as the app starts them,
 * over the real supabase-js and ./fake-host.ts. Pages share one localStorage; a write in one is
 * told to the others as a storage event, when the test says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLesson } from '../progress/progress';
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

type Heard = Record<string, ((e: object) => void)[]>;

async function openPage({ hash = '' } = {}) {
  vi.resetModules();
  const heard: Heard = {};
  vi.stubGlobal('addEventListener', (type: string, f: (e: object) => void) =>
    (heard[type] ??= []).push(f),
  );
  vi.stubGlobal('location', { search: '', hash, pathname: '/', origin: 'https://x.test' });
  const accounts = await import('./account.svelte');
  const { createSupabaseBackend } = await import('./supabase');
  const syncing = await import('./sync.svelte');
  const state = await import('../ui/state.svelte');
  const { progress } = await import('../ui/progress.svelte');
  const copy = await import('../ui/own-copy');
  let loads = 0;
  const service = createSupabaseBackend(
    { url: 'https://auth.example.test', anonKey: 'anon' },
    {
      fetch: (input, init) =>
        offline ? Promise.reject(new TypeError('Failed to fetch')) : host.fetch(input, init),
      storage: host.storage,
      pauseMs: 1,
      signOutWaitMs: 50,
    },
  );
  /** What supabase-js says: this page's own news, and what other tabs tell it. */
  let says: (id: string | null) => void = () => {};
  accounts.useBackendForTests({
    ...service,
    onUserChange: (listener) => {
      loads++;
      says = (id) => listener(id === null ? null : person(id));
      return service.onUserChange(listener);
    },
  });
  accounts.startAccounts();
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
    close: () => syncing.sync.stop(),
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
  full = offline = false;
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
    removeItem: (k: string) => void store.delete(k),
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
    expect(await check).toBeNull();
    expect(host.storage.getItem(SESSION_KEY)).not.toBeNull();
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

describe('a start without a connection', () => {
  it('does not say that the reader is signed out while their session is kept', async () => {
    host.otherTab(sessionOf(ANN, -10));
    offline = true;
    vi.useFakeTimers();
    const opening = openPage();
    // Notices go after some seconds: look all along.
    const { notices } = await import('../ui/state.svelte');
    const said = new Set<string>();
    for (let i = 0; i < 60; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      for (const n of notices) said.add(n.text);
    }
    const page = await opening;
    expect([page.user(), page.accounts.account.checking, [...said]]).toEqual([null, false, []]);
    expect(page.state.notices).toBe(notices);
  });
});
