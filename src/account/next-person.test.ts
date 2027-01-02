/**
 * One browser, one person after another: each keeps their own copy of the settings, the progress
 * and the last release seen (src/ui/own-copy.ts), and nothing of one reaches the other's account.
 * A "page" here is a fresh set of the app's modules, wired as the app wires them, over the real
 * supabase-js and ./fake-host.ts; pages share one localStorage and one stored session, as tabs do.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyProgress, setLesson } from '../progress/progress';
import { SESSION_KEY } from './config';
import { ANN, BOB, createFakeHost, emailOf, sessionOf, type FakeHost } from './fake-host';

const person = (id: string) => ({ id, email: emailOf(id) });
const WAVES = ['2026-11-08-wave-7', '2026-11-09-wave-8'] as const;

let host: FakeHost;
let store: Map<string, string>;
let blocked: boolean;
/** What is stored can be written again; nothing new fits. */
let full: boolean;
/** How many new keys still fit when it is full. */
let room: number;
let pages: { sync: { stop(): void } }[];

/** A page loaded now; `signedIn` as its start-up check answers. */
async function openPage(signedIn?: string, { noRefresh = false } = {}) {
  vi.resetModules();
  const heard: ((e: { key: string | null }) => void)[] = [];
  vi.stubGlobal('addEventListener', (type: string, f: (typeof heard)[number]) => {
    if (type === 'storage') heard.push(f);
  });
  const accounts = await import('./account.svelte');
  const { createSupabaseBackend } = await import('./supabase');
  const syncing = await import('./sync.svelte');
  const state = await import('../ui/state.svelte');
  const { progress } = await import('../ui/progress.svelte');
  const since = await import('../ui/new-since.svelte');
  const copy = await import('../ui/own-copy');
  let hears: (user: ReturnType<typeof person> | null) => void = () => {};
  accounts.useBackendForTests({
    ...createSupabaseBackend(
      { url: 'https://auth.example.test', anonKey: 'anon' },
      {
        fetch: (input, init) =>
          noRefresh && String(input).includes('/token')
            ? Promise.reject(new TypeError('Failed to fetch'))
            : host.fetch(input, init),
        storage: host.storage,
        pauseMs: 1,
        signOutWaitMs: 50,
      },
    ),
    onUserChange: (listener) => {
      hears = listener;
      return () => {};
    },
  });
  await accounts.connect();
  const { sync } = syncing;
  // As the foot of sync.svelte.ts does in a browser.
  accounts.onAccountUser((user) => sync.userChanged(user));
  state.onPrefChange(() => sync.changed());
  progress.onChange(() => sync.changed());
  since.onSeenChange(() => sync.changed());
  const page = {
    accounts,
    state,
    progress,
    since,
    copy,
    sync,
    deleteMyData: syncing.deleteMyData,
    /** The page hears who is signed in. */
    async hears(id: string | null) {
      hears(id === null ? null : person(id));
      await sync.idle();
    },
    /** Another tab wrote this key. */
    stored: (key: string) => heard.forEach((f) => f({ key })),
    reads: (slug: string) =>
      progress.update((p) => setLesson(p, 'bst', slug, true, new Date().toISOString())),
    lessons: () => Object.keys(progress.current.pages.bst?.lessons ?? {}).sort(),
  };
  pages.push(page);
  if (signedIn) await page.hears(signedIn);
  return page;
}
type Page = Awaited<ReturnType<typeof openPage>>;

const signIn = (id: string | null) => host.otherTab(id === null ? null : sessionOf(id));
/** What the account holds of settings, lessons and the last release. */
function account(id: string) {
  const row = host.tables.preferences.find((r) => r.owner === id);
  if (!row) return null;
  const prefs = row.prefs as Record<string, { value: unknown }>;
  const bst = (row.progress as { pages: { bst?: { lessons: object } } }).pages.bst;
  return {
    prefs: Object.fromEntries(Object.entries(prefs).map(([k, v]) => [k, v.value])),
    lessons: Object.keys(bst?.lessons ?? {}).sort(),
    seen: row.last_release,
  };
}
/** Which items a copy has in the browser: nobody's (""), or a person's. */
const copyKeys = (id: string) =>
  ['theme', 'speed', 'pref-times', 'progress', 'last-release', 'recent'].filter((k) =>
    store.has(`stepwise:${id && `copy:${id}:`}${k}`),
  );
const nothing = { prefs: {}, lessons: [], seen: null };
const shown = (p: Page) => [p.state.prefs.theme, p.lessons(), p.since.seen.last];

beforeEach(() => {
  store = new Map();
  blocked = false;
  full = false;
  room = 0;
  pages = [];
  const use = <T>(work: () => T): T => {
    if (blocked) throw new Error('SecurityError');
    return work();
  };
  vi.stubGlobal('localStorage', {
    // The session is in the same storage.
    getItem: (k: string) =>
      use(() => (k === SESSION_KEY ? host.storage.getItem(k) : (store.get(k) ?? null))),
    setItem: (k: string, v: string) =>
      use(() => {
        if (full && !store.has(k) && room-- <= 0) {
          room = 0;
          throw new Error('QuotaExceededError');
        }
        store.set(k, String(v));
      }),
    removeItem: (k: string) => use(() => void store.delete(k)),
  });
  host = createFakeHost();
  for (const id of [ANN, BOB])
    host.add('preferences', id, {
      prefs: {},
      progress: { version: 1, pages: {} },
      last_release: null,
      notify_new_pages: false,
    });
});
afterEach(() => {
  for (const p of pages) p.sync.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('what Ann had just changed, when Bob is next', () => {
  /** Ann's page, with a setting, a lesson and a release not yet in her account. */
  async function annsPage() {
    signIn(ANN);
    const page = await openPage(ANN);
    page.state.setPref('theme', 'dark');
    page.reads('ann');
    page.since.markSeen(WAVES[0]);
    return page;
  }
  const annsChanges = { prefs: { theme: 'dark' }, lessons: ['ann'], seen: WAVES[0] };

  it.each([
    [
      'the page hears of Bob before the save',
      async (p: Page) => {
        signIn(BOB);
        await p.hears(BOB);
      },
    ],
    [
      'the page hears of Bob before his session is in storage',
      async (p: Page) => {
        const heard = p.hears(BOB);
        await new Promise((r) => setTimeout(r, 5));
        signIn(BOB);
        await heard;
        await p.sync.refresh(true);
      },
    ],
    [
      'her save is refused first, then the page hears',
      async (p: Page) => {
        signIn(BOB);
        await p.sync.flush();
        expect(p.sync.status).toBe('offline');
        await p.hears(BOB);
      },
    ],
    [
      'she signs out first',
      async (p: Page) => {
        signIn(null);
        await p.hears(null);
        // Signed out, the page shows nobody's copy.
        expect(shown(p)).toEqual(['auto', [], null]);
        signIn(BOB);
        await p.hears(BOB);
      },
    ],
    [
      'the page is loaded again as Bob',
      async (p: Page) => {
        p.sync.stop();
        signIn(BOB);
        const next = await openPage(BOB);
        expect(shown(next)).toEqual(['auto', [], null]);
      },
    ],
  ])('%s: none of it is Bob’s, and it is hers when she is back', async (_when, happens) => {
    const page = await annsPage();
    host.sent = [];
    await happens(page);
    expect(account(BOB)).toEqual(nothing);
    expect(account(ANN)).toEqual(nothing);
    expect(host.sent.filter((s) => s.startsWith('PATCH'))).toEqual([]);

    // A new page for Bob, and what he does there, is his.
    const bobs = await openPage(BOB);
    expect(shown(bobs)).toEqual(['auto', [], null]);
    bobs.state.setPref('theme', 'light');
    bobs.reads('bob');
    bobs.since.markSeen(WAVES[1]);
    await bobs.sync.flush();
    expect(account(BOB)).toEqual({ prefs: { theme: 'light' }, lessons: ['bob'], seen: WAVES[1] });

    signIn(ANN);
    await bobs.hears(ANN);
    expect(shown(bobs)).toEqual(['dark', ['ann'], WAVES[0]]);
    expect(account(ANN)).toEqual(annsChanges);
    expect(account(BOB)).toEqual({ prefs: { theme: 'light' }, lessons: ['bob'], seen: WAVES[1] });
    // And hers is the copy the next page starts with, before anybody is checked.
    expect(shown(await openPage())).toEqual(['dark', ['ann'], WAVES[0]]);
  });

  it('a page that shows Ann writes to her copy, whatever Bob’s tab has done since', async () => {
    const anns = await annsPage();
    signIn(BOB);
    const bobs = await openPage(BOB);
    // Ann's page has not heard, and Bob's is told of every write in the browser.
    anns.state.setPref('speed', 2);
    anns.reads('ann-later');
    bobs.stored('stepwise:progress');
    bobs.stored('stepwise:speed');
    bobs.reads('bob');
    await bobs.sync.flush();
    await bobs.sync.refresh(true);
    anns.stored(`stepwise:copy:${BOB}:progress`);
    await anns.sync.flush();
    expect(account(BOB)).toEqual({ prefs: {}, lessons: ['bob'], seen: null });
    expect(anns.lessons()).toEqual(['ann', 'ann-later']);
    expect(bobs.lessons()).toEqual(['bob']);

    // Another page of Bob's does follow his.
    const second = await openPage(BOB);
    bobs.reads('bob-2');
    second.stored(`stepwise:copy:${BOB}:progress`);
    expect(second.lessons()).toEqual(['bob', 'bob-2']);
  });

  it('starts from the account’s copy, also for a setting Ann chose later', async () => {
    Object.assign(
      host.tables.preferences.find((r) => r.owner === BOB)!,
      {
        prefs: { theme: { value: 'contrast', at: '2026-11-10T09:00:00.000Z' } },
        last_release: WAVES[1],
      },
    );
    const page = await annsPage();
    signIn(BOB);
    const told = vi.fn();
    page.state.onPrefsApplied(told);
    await page.hears(BOB);
    expect(shown(page)).toEqual(['contrast', [], WAVES[1]]);
    expect(told).toHaveBeenCalled();
    expect(host.sent.filter((s) => s === 'PATCH preferences as Bob')).toEqual([]);
  });

  it('tells an open page that the settings are back to the usual ones', async () => {
    const page = await annsPage();
    signIn(BOB);
    const told: string[] = [];
    page.state.onPrefsApplied(() => told.push(page.state.prefs.theme));
    await page.hears(BOB);
    expect(told).toEqual(['auto']);
  });

  it('leaves the open tab open, as nobody’s choice', async () => {
    const page = await annsPage();
    page.state.setPref('tab', 'examples');
    signIn(BOB);
    await page.hears(BOB);
    expect(page.state.prefs.tab).toBe('examples');
    page.state.setPref('speed', 4);
    await page.sync.flush();
    expect(account(BOB)?.prefs).toEqual({ speed: 4 });
    // One of his own opens instead.
    page.state.setPref('tab', 'trace');
    signIn(ANN);
    await page.hears(ANN);
    expect(page.state.prefs.tab).toBe('examples');
  });

  it('keeps every setting, its time and the progress in the copy they belong to', async () => {
    const at = '2026-11-10T09:00:00.000Z';
    Object.assign(
      host.tables.preferences.find((r) => r.owner === BOB)!,
      {
        prefs: { codeView: { value: 'java', at } },
        progress: setLesson(emptyProgress(), 'bst', 'from-account', true, at),
      },
    );
    const page = await annsPage();
    signIn(BOB);
    await page.hears(BOB);
    const plain = () => JSON.stringify([...store].filter(([k]) => !k.includes(BOB)).sort());
    const anns = plain();
    page.state.setPref('speed', 4);
    page.state.setPref('detail', 3);
    page.state.setPref('tab', 'trace');
    expect(plain()).toBe(anns);
    // Each is stored with the time it was chosen, the account's with the account's.
    const stored = page.state.storedPrefs();
    expect(stored.codeView).toEqual({ value: 'java', at });
    for (const k of ['speed', 'detail', 'tab'] as const)
      expect(Date.parse(stored[k]!.at!)).toBeGreaterThan(Date.parse(at));

    // The next page opens with his, before anybody is checked, and not with Ann's.
    const next = await openPage();
    expect({ ...next.state.prefs }).toEqual({
      theme: 'auto',
      speed: 4,
      detail: 3,
      tab: 'trace',
      codeView: 'java',
    });
    expect(next.lessons()).toEqual(['from-account']);
    next.progress.reset();
    expect((await openPage()).lessons()).toEqual([]);
    expect(plain()).toBe(anns);
  });

  it('clearing the site’s data while the page is open mixes nobody up', async () => {
    const page = await annsPage();
    signIn(BOB);
    await page.hears(BOB);
    store.clear();
    page.state.setPref('theme', 'light');
    signIn(ANN);
    await page.hears(ANN);
    expect(page.state.prefs.theme).toBe('auto');
    signIn(BOB);
    await page.hears(BOB);
    expect(page.state.prefs.theme).toBe('light');
  });

  it('holds in a browser that stores nothing', async () => {
    blocked = true;
    const page = await annsPage();
    signIn(BOB);
    await page.hears(BOB);
    expect(shown(page)).toEqual(['auto', [], null]);
    expect(account(BOB)).toEqual(nothing);
  });
});

describe('a copy that is nobody’s', () => {
  async function guest() {
    const page = await openPage();
    page.state.setPref('theme', 'dark');
    page.reads('guest');
    return page;
  }

  it('joins the account that signs in, and no other', async () => {
    const page = await guest();
    signIn(ANN);
    await page.hears(ANN);
    expect(shown(page)).toEqual(['dark', ['guest'], null]);
    expect(account(ANN)).toMatchObject({ prefs: { theme: 'dark' }, lessons: ['guest'] });
    // It is hers now, and no longer nobody's.
    expect(store.get(`stepwise:copy:${ANN}:theme`)).toBe('"dark"');
    expect(copyKeys('')).toEqual([]);
    signIn(BOB);
    await page.hears(BOB);
    expect(account(BOB)).toEqual(nothing);
  });

  it('joins them also in a browser that stores nothing', async () => {
    blocked = true;
    const page = await guest();
    signIn(ANN);
    await page.hears(ANN);
    expect(shown(page)).toEqual(['dark', ['guest'], null]);
  });

  it('is that account’s also for a page that never heard of them', async () => {
    const old = await guest();
    signIn(ANN);
    await openPage(ANN);
    signIn(BOB);
    await old.hears(BOB);
    expect(shown(old)).toEqual(['auto', [], null]);
    expect(account(BOB)).toEqual(nothing);
  });

  it('a damaged session counts as nobody’s', async () => {
    host.storage.setItem(SESSION_KEY, '{"user":{"id":7}}');
    const page = await guest();
    signIn(BOB);
    await page.hears(BOB);
    expect(account(BOB)).toMatchObject({ prefs: { theme: 'dark' }, lessons: ['guest'] });
  });
});

describe('deleting and signing out', () => {
  const ALL = ['theme', 'speed', 'pref-times', 'progress', 'last-release'];
  const fill = (p: Page, slug: string) => {
    p.state.setPref('theme', 'dark');
    p.state.setPref('speed', 2);
    p.reads(slug);
    p.since.markSeen(WAVES[0]);
  };

  /** Both have a copy here, and Bob's page is open. */
  async function both() {
    signIn(ANN);
    const anns = await openPage(ANN);
    fill(anns, 'ann');
    await anns.sync.flush();
    signIn(BOB);
    await anns.hears(BOB);
    fill(anns, 'bob');
    await anns.sync.flush();
    return anns;
  }

  it('clears the copy of the person deleted, and only theirs', async () => {
    const page = await both();
    await page.deleteMyData(person(BOB));
    expect([copyKeys(ANN), copyKeys(BOB)]).toEqual([ALL, []]);
    expect(shown(page)).toEqual(['auto', [], null]);
    expect(page.accounts.account.user).toBeNull();
    expect(account(ANN)).toMatchObject({ lessons: ['ann'] });
    // Nothing of it comes back with the next sign-in.
    signIn(BOB);
    await page.hears(BOB);
    expect(account(BOB)).toBeNull();
  });

  it.each([
    [ANN, BOB],
    [BOB, ANN],
  ])('the next person’s copy stays when they arrive during the delete (%s)', async (...who) => {
    const [gone, next] = who as [string, string];
    const page = await both();
    signIn(gone);
    await page.hears(gone);
    host.after = {
      request: 'POST rpc/delete_my_data',
      run: () => {
        signIn(next);
        void page.hears(next);
      },
    };
    await page.deleteMyData(person(gone));
    await page.sync.idle();
    expect([copyKeys(gone), copyKeys(next), copyKeys('')]).toEqual([[], ALL, []]);
    expect(page.lessons()).toEqual([next === ANN ? 'ann' : 'bob']);
    expect(page.accounts.account.user?.id).toBe(next);
    expect(account(gone)).toBeNull();
  });

  it('a page that hears of a sign-out during the delete clears what it shows', async () => {
    const page = await both();
    host.after = {
      request: 'POST rpc/delete_my_data',
      run: () => {
        signIn(null);
        void page.hears(null);
      },
    };
    await page.deleteMyData(person(BOB));
    expect(shown(page)).toEqual(['auto', [], null]);
    expect(copyKeys(BOB)).toEqual([]);
  });

  it('a delete does not sign out somebody the page has not heard of, and shows them', async () => {
    const page = await both();
    signIn(ANN);
    await page.hears(ANN);
    host.after = { request: 'POST rpc/delete_my_data', run: () => signIn(BOB) };
    host.sent = [];
    await page.deleteMyData(person(ANN));
    await page.sync.idle();
    expect(host.sent.filter((s) => s.includes('logout'))).toEqual([]);
    expect(host.storage.getItem(SESSION_KEY)).toContain(BOB);
    expect(page.accounts.account.user?.id).toBe(BOB);
    expect(page.lessons()).toEqual(['bob']);
    expect(copyKeys(ANN)).toEqual([]);
    expect(page.state.notices.map((n) => n.text)).toEqual([]);
  });

  it('Sign out does not sign out somebody the page has not heard of, and says so', async () => {
    const page = await both();
    signIn(ANN);
    await page.hears(ANN);
    signIn(BOB);
    host.sent = [];
    await page.accounts.signOut();
    await page.sync.idle();
    expect(host.sent.filter((s) => s.includes('logout'))).toEqual([]);
    expect(host.storage.getItem(SESSION_KEY)).toContain(BOB);
    expect(page.accounts.account.user?.id).toBe(BOB);
    expect(page.state.notices.map((n) => n.text)).toEqual([
      'ann@example.com was no longer signed in here: bob@example.com has signed in since, and stays signed in.',
    ]);
  });

  it('Sign out is for who pressed it, also when the page hears of somebody else first', async () => {
    const page = await both();
    signIn(ANN);
    await page.hears(ANN);
    const pressed = page.accounts.signOut();
    signIn(BOB);
    void page.hears(BOB);
    host.sent = [];
    await pressed;
    expect(host.sent.filter((s) => s.includes('logout'))).toEqual([]);
    expect(page.accounts.account.user?.id).toBe(BOB);
    expect(host.storage.getItem(SESSION_KEY)).toContain(BOB);
  });

  it('Sign out with nobody else here signs out, once', async () => {
    signIn(ANN);
    const page = await openPage(ANN);
    host.sent = [];
    await page.accounts.signOut();
    expect(host.sent).toEqual(['POST auth/v1/logout as Ann']);
    expect(host.storage.getItem(SESSION_KEY)).toBeNull();
    expect(page.accounts.account.user).toBeNull();
    expect(page.state.notices.map((n) => n.text)).toEqual([
      'Signed out, so your settings and progress do not show. Anything kept in your account shows again when you sign in.',
    ]);
  });

  it('Sign out sends nothing when the stored session holds another person’s token', async () => {
    signIn(ANN);
    const page = await openPage(ANN);
    host.otherTab(sessionOf(ANN, 3600, sessionOf(BOB).access_token));
    host.sent = [];
    await page.accounts.signOut();
    expect(host.sent).toEqual([]);
    expect(page.state.notices.map((n) => n.text)).toEqual([
      expect.stringContaining('so the request was not sent'),
    ]);
  });
});

describe('signed out after Ann', () => {
  const NOT_JOINED =
    'This browser has no room to store more, so what was done here before you signed in was not added to your settings and progress. What was stored is still in this browser. Once there is room, it is added to the account signed in here the next time StepWise opens.';
  const visit = (id: string) => ({ id, title: id, code: null, step: 1, steps: 1, at: at(id) });
  const at = (id: string) => `2026-12-31T10:00:0${id.length % 10}.000Z`;
  const recentOf = (id: string) =>
    (
      JSON.parse(store.get(`stepwise:${id && `copy:${id}:`}recent`) ?? '[]') as { id: string }[]
    ).map((r) => r.id);

  /** Ann has settings, progress and recent pages; she has signed out, and Ben's work begins. */
  async function annLeaves() {
    signIn(ANN);
    const page = await openPage(ANN);
    page.state.setPref('theme', 'dark');
    page.reads('ann');
    page.since.markSeen(WAVES[0]);
    store.set(`stepwise:copy:${ANN}:recent`, JSON.stringify([visit('bst'), visit('a')]));
    await page.sync.flush();
    await page.accounts.signOut();
    return page;
  }
  const annsOwn = { prefs: { theme: 'dark' }, lessons: ['ann'], seen: WAVES[0] };

  it.each([
    ['in the same page', false],
    ['in a page loaded again', true],
  ])(
    'what Ben does goes to Ben when he signs in, and Ann finds her own (%s)',
    async (_w, again) => {
      const first = await annLeaves();
      expect(shown(first)).toEqual(['auto', [], null]);
      const ben = again ? await openPage() : first;
      expect(shown(ben)).toEqual(['auto', [], null]);
      ben.state.setPref('speed', 2);
      ben.reads('ben');
      store.set('stepwise:recent', JSON.stringify([visit('heaps')]));
      const later = again ? await openPage() : ben;
      expect([later.state.prefs.speed, later.lessons()]).toEqual([2, ['ben']]);
      signIn(BOB);
      await later.hears(BOB);
      expect(account(BOB)).toEqual({ prefs: { speed: 2 }, lessons: ['ben'], seen: null });
      expect(later.lessons()).toEqual(['ben']);
      expect(recentOf(BOB)).toEqual(['heaps']);
      expect(copyKeys('')).toEqual([]);
      await later.accounts.signOut();
      signIn(ANN);
      await later.hears(ANN);
      expect(shown(later)).toEqual(['dark', ['ann'], WAVES[0]]);
      expect(later.state.prefs.speed).toBe(1);
      expect(account(ANN)).toEqual(annsOwn);
      expect(recentOf(ANN)).toEqual(['bst', 'a']);
    },
  );

  it('a reset empties nobody’s copy, and no account: not Ann’s, and not that of who is next', async () => {
    const page = await annLeaves();
    page.reads('ben');
    page.progress.reset();
    expect(page.lessons()).toEqual([]);
    // A reset takes what was done up to that moment.
    await new Promise((r) => setTimeout(r, 5));
    page.reads('after');
    signIn(ANN);
    await page.hears(ANN);
    expect(page.lessons()).toEqual(['after', 'ann']);
    expect(account(ANN)!.lessons).toEqual(['after', 'ann']);
    // Hers does empty her account.
    page.progress.reset();
    await page.sync.flush();
    expect(account(ANN)!.lessons).toEqual([]);
  });

  it('joins what was done here to what the person already had in this browser', async () => {
    const page = await annLeaves();
    page.state.setPref('speed', 2);
    page.reads('guest');
    page.since.markSeen(WAVES[1]);
    // Chosen before times were kept: older than her choice.
    store.set('stepwise:theme', '"contrast"');
    store.set('stepwise:recent', JSON.stringify([visit('heaps'), visit('bst')]));
    signIn(ANN);
    const heard = page.hears(ANN);
    // In the copy itself, before the account has answered.
    expect(page.state.prefs.theme).toBe('dark');
    await heard;
    // The release seen stays hers: what came after it is still news to her.
    expect(account(ANN)).toEqual({
      prefs: { theme: 'dark', speed: 2 },
      lessons: ['ann', 'guest'],
      seen: WAVES[0],
    });
    expect(recentOf(ANN)).toEqual(['heaps', 'bst', 'a']);
  });

  it('from one person to another without a sign-out, nobody’s copy waits for the next', async () => {
    signIn(ANN);
    const page = await openPage(ANN);
    page.reads('ann');
    store.set('stepwise:theme', '"light"');
    signIn(BOB);
    await page.hears(BOB);
    expect([page.state.prefs.theme, page.lessons()]).toEqual(['auto', []]);
    expect(copyKeys('')).toEqual(['theme']);
    await page.accounts.signOut();
    expect(page.state.prefs.theme).toBe('light');
    signIn(BOB);
    await page.hears(BOB);
    expect(account(BOB)!.prefs).toEqual({ theme: 'light' });
  });

  it('a signed-out page does not bring back what another tab gave to an account', async () => {
    const page = await annLeaves();
    page.reads('ben');
    signIn(BOB);
    await openPage(BOB);
    page.stored('stepwise:progress');
    expect(page.lessons()).toEqual([]);
    page.reads('more');
    signIn(ANN);
    await page.hears(ANN);
    expect(account(ANN)!.lessons).toEqual(['ann', 'more']);
  });

  it('after a delete, what is done next is nobody’s and goes to who signs in', async () => {
    const page = await annLeaves();
    signIn(ANN);
    await page.hears(ANN);
    page.accounts.account.user = person(ANN);
    await page.deleteMyData(person(ANN));
    expect([copyKeys(ANN), copyKeys('')]).toEqual([[], []]);
    page.reads('next');
    signIn(BOB);
    await page.hears(BOB);
    expect(account(BOB)!.lessons).toEqual(['next']);
  });

  it('a part of the page that saves as the copy goes does not bring a deleted one back', async () => {
    signIn(ANN);
    const page = await openPage(ANN);
    page.reads('ann');
    page.copy.onCopyLeaving(() => store.set(`stepwise:${page.copy.copyKey('recent')}`, '[]'));
    await page.deleteMyData(person(ANN));
    expect(copyKeys(ANN)).toEqual([]);
  });

  it('the release a visitor saw joins somebody who has none here', async () => {
    const page = await openPage();
    page.since.markSeen(WAVES[1]);
    signIn(ANN);
    await page.hears(ANN);
    expect(account(ANN)!.seen).toBe(WAVES[1]);
  });

  it('a page that starts with the copy of a session that is over goes to nobody’s', async () => {
    await annLeaves();
    signIn(ANN);
    const page = await openPage();
    expect(shown(page)).toEqual(['dark', ['ann'], WAVES[0]]);
    page.sync.userChanged(null);
    expect(shown(page)).toEqual(['auto', [], null]);
  });

  it.each([
    ['progress', (p: Page) => p.reads('guest')],
    ['theme', (p: Page) => p.state.setPref('theme', 'light')],
    ['recent', () => void store.set('stepwise:recent', JSON.stringify([visit('heaps')]))],
  ])('full storage, with only %s to add: nothing is added', async (key, work) => {
    const page = await openPage();
    work(page);
    full = true;
    signIn(ANN);
    await page.hears(ANN);
    expect(page.state.notices.map((n) => n.text)).toEqual([NOT_JOINED]);
    expect([copyKeys('').includes(key), copyKeys(ANN)]).toEqual([true, []]);
  });

  it('storage that fills up halfway: what did fit is taken out again', async () => {
    const page = await openPage();
    page.state.setPref('theme', 'light');
    page.reads('guest');
    full = true;
    room = 2;
    signIn(ANN);
    await page.hears(ANN);
    expect(room).toBe(0);
    expect([copyKeys(''), copyKeys(ANN)]).toEqual([['theme', 'pref-times', 'progress'], []]);
  });

  it('what one person’s page could not store does not stop the next from having theirs', async () => {
    signIn(ANN);
    const page = await openPage(ANN);
    full = true;
    page.reads('ann');
    page.stored(`stepwise:copy:${ANN}:progress`);
    // Another tab's news does not take away what only this page knows.
    expect(page.lessons()).toEqual(['ann']);
    await page.accounts.signOut();
    full = false;
    page.state.setPref('theme', 'light');
    signIn(BOB);
    await page.hears(BOB);
    expect(account(BOB)).toEqual({ prefs: { theme: 'light' }, lessons: [], seen: null });
    expect(copyKeys('')).toEqual([]);
  });

  it('a browser from before the copies: its data joins who signs in, whoever was signed in', async () => {
    const old = {
      theme: '"dark"',
      'pref-times': '{"theme":"2026-11-10T09:00:00.000Z"}',
      progress: JSON.stringify(setLesson(emptyProgress(), 'bst', 'old', true, at('x'))),
      recent: JSON.stringify([visit('bst')]),
    };
    for (const [k, v] of Object.entries(old)) store.set(`stepwise:${k}`, v);
    signIn(ANN);
    // Shown from the start, also before her session is checked.
    const page = await openPage();
    expect(shown(page)).toEqual(['dark', ['old'], null]);
    await page.hears(ANN);
    expect(shown(page)).toEqual(['dark', ['old'], null]);
    expect(account(ANN)).toEqual({ prefs: { theme: 'dark' }, lessons: ['old'], seen: null });
    expect(recentOf(ANN)).toEqual(['bst']);
    signIn(BOB);
    await page.hears(BOB);
    expect(account(BOB)).toEqual(nothing);
  });

  it('full storage: nobody’s work is not added, stays where it is, and the page says so', async () => {
    const guest = await openPage();
    guest.state.setPref('theme', 'dark');
    guest.reads('guest');
    full = true;
    signIn(ANN);
    await guest.hears(ANN);
    expect(shown(guest)).toEqual(['auto', [], null]);
    expect(account(ANN)).toEqual(nothing);
    expect(guest.state.notices.map((n) => n.text)).toEqual([NOT_JOINED]);
    expect([copyKeys(''), copyKeys(ANN)]).toEqual([['theme', 'pref-times', 'progress'], []]);
    // What Ann does is hers all the same, though this browser cannot store it.
    guest.state.setPref('speed', 2);
    guest.reads('ann');
    await guest.sync.flush();
    expect(account(ANN)).toMatchObject({ prefs: { speed: 2 }, lessons: ['ann'] });
    // The next page, as Bob, in the same full browser: nothing of Ann's.
    guest.sync.stop();
    signIn(BOB);
    const bobs = await openPage(BOB);
    expect(shown(bobs)).toEqual(['auto', [], null]);
    expect(account(BOB)).toEqual(nothing);
    // Signed out, what was stored shows; with room again, it joins who signs in.
    await bobs.accounts.signOut();
    expect(shown(bobs)).toEqual(['dark', ['guest'], null]);
    full = false;
    signIn(BOB);
    await bobs.hears(BOB);
    expect(account(BOB)).toMatchObject({ prefs: { theme: 'dark' }, lessons: ['guest'] });
  });

  it('full storage leaves the copy a person already has as it was', async () => {
    const page = await annLeaves();
    page.state.setPref('theme', 'light');
    page.reads('guest');
    page.state.setPref('speed', 2);
    const before = [...store];
    // Rewriting what is there works, a new key does not: theme goes in and speed does not.
    full = true;
    signIn(ANN);
    await page.hears(ANN);
    expect([...store].sort()).toEqual(before.sort());
    expect(shown(page)).toEqual(['dark', ['ann'], WAVES[0]]);
    expect(account(ANN)).toEqual(annsOwn);
  });

  it('only what the page could not store is taken from what it shows', async () => {
    const page = await openPage();
    page.reads('stored');
    full = true;
    store.delete('stepwise:progress');
    page.reads('shown-only');
    page.state.setPref('detail', 3);
    full = false;
    signIn(ANN);
    await page.hears(ANN);
    expect(account(ANN)).toMatchObject({ prefs: { detail: 3 }, lessons: ['shown-only', 'stored'] });
  });

  it('tells the page’s parts before and after the copy changes', async () => {
    const page = await annLeaves();
    const told: string[] = [];
    page.copy.onCopyLeaving(() => told.push(`leaving ${page.copy.copyKey('recent')}`));
    page.copy.onCopyChanged(() => told.push(`now ${page.copy.copyKey('recent')}`));
    signIn(ANN);
    await page.hears(ANN);
    page.sync.userChanged(person(ANN));
    expect(told).toEqual(['leaving recent', `now copy:${ANN}:recent`]);
  });

  it('a sign-out the page only hears of is said, once, and not after one pressed here', async () => {
    const page = await annLeaves();
    expect(page.state.notices).toHaveLength(1);
    signIn(ANN);
    await page.hears(ANN);
    const pressed = page.accounts.signOut();
    void page.hears(null);
    await pressed;
    expect(page.state.notices).toHaveLength(2);
    page.state.notices.pop();
    await page.hears(null);
    expect(page.state.notices).toHaveLength(1);
    signIn(ANN);
    await page.hears(ANN);
    signIn(null);
    await page.hears(null);
    expect(page.state.notices.at(-1)!.text).toBe(
      'You are signed out here, so your settings and progress do not show. Anything kept in your account shows again when you sign in.',
    );
    expect(page.state.notices).toHaveLength(2);
  });
});

describe('Sign out with a token that has run out and no network', () => {
  async function offline() {
    signIn(ANN);
    const page = await openPage(ANN, { noRefresh: true });
    host.otherTab(sessionOf(ANN, -10));
    return page;
  }

  it('ends the session here, without waiting for the network', async () => {
    const page = await offline();
    const start = Date.now();
    await page.accounts.signOut();
    expect(Date.now() - start).toBeLessThan(2000);
    expect(host.storage.getItem(SESSION_KEY)).toBeNull();
    expect(page.accounts.account.user).toBeNull();
  });

  it('leaves somebody else’s session alone', async () => {
    const page = await offline();
    host.otherTab(sessionOf(BOB, -10));
    await page.accounts.signOut();
    expect(host.storage.getItem(SESSION_KEY)).toContain(BOB);
    expect(page.accounts.account.user?.id).toBe(BOB);
  });
});
