/**
 * This browser's session follows whoever is signed in, in any tab. Here the page shows Ann, and
 * another tab signs her out and Bob in; the page has not heard of it. What is pressed in Ann's
 * page must reach Ann's account or nobody's. The app's own modules run over the real supabase-js
 * and ./fake-host.ts. Nothing in the first block names the fix, so the same tests run over the
 * code before it (where each of them reaches Bob).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedExample } from '../engine/types';
import { openPlayList } from '../lists/player.svelte';
import { ListShelf } from '../lists/shelf.svelte';
import * as accounts from './account.svelte';
import type { AccountBackend, AccountUser } from './backend';
import { SESSION_KEY } from './config';
import { ANN, BOB, createFakeHost, emailOf, sessionOf, type FakeHost } from './fake-host';
import { copyBrowserExamples } from './library';
import { AccountShelf } from './shelf.svelte';
import { createSupabaseBackend, type SupabaseOptions } from './supabase';
import * as syncing from './sync.svelte';
import { AccountSync, type LocalCopy } from './sync.svelte';
import { emptySynced, type Synced } from './sync-merge';

const NOT_SENT =
  'This browser could not confirm the sign-in for this account, so the request was not sent. Someone else may have signed in here. Copy anything you have not saved, then open StepWise in a new tab to see which account is signed in before you try again.';
const EXAMPLE = { format: 1, viz: 'bst', title: '', ops: [] } as unknown as SavedExample;
const person = (id: string): AccountUser => ({ id, email: emailOf(id) });

let host: FakeHost;
let raw: AccountBackend;
/** This page hears who is signed in. */
let hears: (user: AccountUser | null) => void;
let annsRow: string;
let annsList: string;
/** A sync of Ann's that has already read and written her row. */
let annsSync: AccountSync;

/** Ann's calls as the page makes them (before the fix: the page's one backend). */
const anns = (): (() => Promise<AccountBackend>) =>
  (
    accounts as unknown as { connectAs?: (id: string) => () => Promise<AccountBackend> }
  ).connectAs?.(ANN) ?? accounts.connect;
const deleteAs = syncing.deleteMyData as (user?: AccountUser) => Promise<void>;

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

beforeEach(async () => {
  vi.stubGlobal('localStorage', memoryStorage());
  host = createFakeHost();
  for (const id of [ANN, BOB]) {
    const row = host.add('saved_examples', id, { viz: 'bst', title: 'kept', example: EXAMPLE });
    const list = host.add('lesson_lists', id, { title: 'Class', items: [] });
    host.add('preferences', id, {
      prefs: {},
      progress: { version: 1, pages: {} },
      last_release: null,
      notify_new_pages: false,
    });
    if (id === ANN) [annsRow, annsList] = [row.id as string, list.id as string];
  }
  host.otherTab(sessionOf(ANN));
  raw = createSupabaseBackend({ url: 'https://auth.example.test', anonKey: 'anon' }, {
    fetch: host.fetch,
    storage: host.storage,
    pauseMs: 1,
  } as SupabaseOptions);
  accounts.useBackendForTests({
    ...raw,
    onUserChange: (listener) => {
      hears = listener;
      return () => {};
    },
  });
  await accounts.connect();
  hears(person(ANN));
  annsSync = new AccountSync(anns(), annsBrowser(), 0);
  annsSync.userChanged(person(ANN));
  await annsSync.idle();
});
afterEach(() => {
  annsSync.stop();
  syncing.sync.stop();
  accounts.useBackendForTests(null);
  vi.unstubAllGlobals();
});

/** Ann's browser copy, which the sync merges into the account. */
function annsBrowser() {
  let data: Synced = {
    ...emptySynced(),
    prefs: { theme: { value: 'dark', at: '2026-12-31T10:00:00.000Z' } },
  };
  const local: LocalCopy = { read: () => structuredClone(data), apply: (m) => void (data = m) };
  return local;
}

type Problem = { message: string } | null;
const caught = (p: Promise<unknown>): Promise<Problem> =>
  p.then(
    () => null,
    (e: Error) => e,
  );
/** The problem a shelf shows. */
const shown = async (shelf: { refresh(): Promise<void>; problem: string }): Promise<Problem> => {
  await shelf.refresh();
  return shelf.problem ? { message: shelf.problem } : null;
};

const presses: Record<string, () => Promise<Problem>> = {
  'saving an example': () => caught(new AccountShelf('bst', anns()).save('Mine', EXAMPLE)),
  'renaming an example': () => caught(new AccountShelf('bst', anns()).rename(annsRow, 'New')),
  'sharing an example': () => caught(new AccountShelf('bst', anns()).setShared(annsRow, true)),
  'deleting an example': () => caught(new AccountShelf('bst', anns()).remove(annsRow)),
  'loading the examples': () => shown(new AccountShelf('bst', anns())),
  'copying the browser’s examples': async () =>
    (
      await copyBrowserExamples(await anns()(), ANN, [
        { key: 'k', title: 'k', savedAt: 0, example: EXAMPLE } as never,
      ])
    ).error,
  'loading the lesson lists': () => shown(new ListShelf(anns())),
  'making a lesson list': () => caught(new ListShelf(anns()).create('Week 1')),
  'changing a lesson list': () => caught(new ListShelf(anns()).change(annsList, { title: 'W' })),
  'deleting a lesson list': () => caught(new ListShelf(anns()).remove(annsList)),
  'opening a lesson list': () => caught(new ListShelf(anns()).load(annsList)),
  'adding to a lesson list': () => caught(new ListShelf(anns()).add(annsList, annsRow)),
  'noting an item': () => caught(new ListShelf(anns()).setNote(annsList, annsRow, 'n')),
  'taking an item out': () => caught(new ListShelf(anns()).removeItem(annsList, annsRow)),
  'reordering a list': async () => caught((await anns()()).reorderLessonList(annsList, [annsRow])),
  'playing her own list': () => caught(openPlayList(annsList, true)),
  'changing a preference (the sync)': async () => {
    const sync = new AccountSync(anns(), annsBrowser(), 0);
    sync.userChanged(person(ANN));
    await sync.idle();
    const problem = sync.problem;
    sync.stop();
    return problem ? { message: problem } : null;
  },
  'choosing the email about new pages': async () => {
    const problem = await caught(annsSync.setNotifyNewPages(true));
    annsSync.stop();
    return problem;
  },
  'deleting her data': () => caught(syncing.deleteMyData()),
  'deleting her data, table by table': () => {
    host.noDeleteFunction = true;
    return caught(syncing.deleteMyData());
  },
};

const situations: Record<string, () => void> = {
  'Bob signed in in another tab': () => host.otherTab(sessionOf(BOB)),
  'Bob signs in while the last minute of Ann’s token is refreshed': () => {
    host.duringRefresh = () => host.otherTab(sessionOf(BOB));
    host.otherTab(sessionOf(ANN, 30));
  },
  'the stored session names Ann and holds Bob’s token': () =>
    host.otherTab(sessionOf(ANN, 3600, sessionOf(BOB).access_token)),
};

describe('a page that shows Ann, in a browser where Bob is signed in', () => {
  for (const [when, change] of Object.entries(situations))
    describe(when, () => {
      it.each(Object.entries(presses))('%s sends nothing', async (_what, press) => {
        const before = [host.rowsOf(ANN), host.rowsOf(BOB)];
        change();
        host.sent = [];
        const problem = await press();
        // A shared list may be asked for by anyone, with nobody's token.
        expect(host.sent.filter((s) => !s.endsWith('as nobody'))).toEqual([]);
        expect(host.rowsOf(BOB)).toEqual(before[1]);
        expect(host.rowsOf(ANN)).toEqual(before[0]);
        expect(problem?.message).toBe(NOT_SENT);
      });
    });

  it('sends no second request of a call as Bob', async () => {
    host.noDeleteFunction = true;
    const bobs = host.rowsOf(BOB);
    host.after = { request: 'DELETE preferences', run: () => host.otherTab(sessionOf(BOB)) };
    host.sent = [];
    expect((await caught(syncing.deleteMyData()))?.message).toBe(NOT_SENT);
    expect(host.sent).toEqual(['POST rpc/delete_my_data as Ann', 'DELETE preferences as Ann']);
    expect(host.rowsOf(BOB)).toEqual(bobs);
  });

  it('writes no merge of Ann’s into Bob’s account when he signs in after the read', async () => {
    // She has no row yet, so there is something to write.
    host.tables.preferences = host.tables.preferences.filter((r) => r.owner === BOB);
    const bobs = host.rowsOf(BOB);
    host.after = { request: 'GET preferences', run: () => host.otherTab(sessionOf(BOB)) };
    host.sent = [];
    const sync = new AccountSync(anns(), annsBrowser(), 0);
    sync.userChanged(person(ANN));
    await sync.idle();
    expect(host.sent).toEqual(['GET preferences as Ann']);
    expect(host.rowsOf(BOB)).toEqual(bobs);
    expect([sync.status, sync.problem]).toEqual(['offline', NOT_SENT]);
    sync.stop();
  });
});

describe('the page hears of Bob while Ann’s press is on its way', () => {
  const bobArrives = () => {
    host.otherTab(sessionOf(BOB));
    hears(person(BOB));
    syncing.sync.userChanged(person(BOB));
  };

  it('a copy of several examples stops at the first that would be Bob’s', async () => {
    const bobs = host.rowsOf(BOB);
    host.after = { request: 'POST saved_examples', run: bobArrives };
    const item = (key: string) => ({ key, title: key, savedAt: 0, example: EXAMPLE }) as never;
    const done = await copyBrowserExamples(await anns()(), ANN, [item('1'), item('2')]);
    expect([done.copied, done.left, done.error?.message]).toEqual([1, 1, NOT_SENT]);
    expect(host.rowsOf(BOB).saved_examples).toEqual(bobs.saved_examples);
  });

  it('a list Ann opens is looked for in her account only', async () => {
    const list = host.add('lesson_lists', BOB, { title: 'Bob’s', items: [] }).id as string;
    host.after = { request: 'POST rpc/shared_lesson_list', run: bobArrives };
    host.sent = [];
    expect((await caught(openPlayList(list, true)))?.message).toBe(NOT_SENT);
    expect(host.sent.filter((s) => s.includes('GET lesson_lists'))).toEqual([]);
  });

  it('a yes to deleting Ann’s data deletes nothing of Bob’s, and his sync goes on', async () => {
    const [ann, bob] = [host.rowsOf(ANN), host.rowsOf(BOB)];
    syncing.sync.userChanged(person(ANN));
    await syncing.sync.idle();
    bobArrives();
    await syncing.sync.idle();
    host.sent = [];
    // The question on the screen still names Ann.
    expect((await caught(deleteAs(person(ANN))))?.message).toBe(NOT_SENT);
    await syncing.sync.idle();
    // Nothing at all went out: his sync was not stopped and started again either.
    expect(host.sent).toEqual([]);
    expect(host.rowsOf(ANN)).toEqual(ann);
    // Bob's preferences are not compared: signing in merges this browser's settings into the
    // account, as it always has.
    expect({ ...host.rowsOf(BOB), preferences: bob.preferences }).toEqual(bob);
    expect([accounts.account.user?.id, syncing.sync.status]).toEqual([BOB, 'saved']);
  });

  it('Bob arriving as Ann’s data is deleted stays signed in, with his data', async () => {
    const bobs = host.rowsOf(BOB);
    host.after = { request: 'POST rpc/delete_my_data', run: bobArrives };
    await deleteAs(person(ANN));
    await syncing.sync.idle();
    expect(Object.values(host.rowsOf(ANN)).flat()).toEqual([]);
    expect(host.rowsOf(BOB).saved_examples).toEqual(bobs.saved_examples);
    expect(host.rowsOf(BOB).preferences).toHaveLength(1);
    expect(accounts.account.user?.id).toBe(BOB);
    expect(host.storage.getItem(SESSION_KEY)).toContain(BOB);
  });

  it('Bob arriving as Ann’s delete is refused: his sync runs, not hers', async () => {
    host.noDeleteFunction = true;
    host.after = { request: 'DELETE preferences', run: bobArrives };
    syncing.sync.userChanged(person(ANN));
    await syncing.sync.idle();
    expect((await caught(deleteAs(person(ANN))))?.message).toBe(NOT_SENT);
    await syncing.sync.idle();
    host.sent = [];
    await syncing.sync.refresh(true);
    expect(host.sent).toContain('GET preferences as Bob');
    expect(syncing.sync.status).toBe('saved');
  });

  it('a press made while the account service loads is still Ann’s when it has loaded', async () => {
    const asked: string[] = [];
    accounts.useBackendForTests({
      ...raw,
      forPerson: (id) => {
        asked.push(id);
        return raw.forPerson(id);
      },
      // The first thing the page hears once it has loaded is Bob.
      onUserChange: (listener) => {
        listener(person(BOB));
        return () => {};
      },
    });
    await anns()();
    expect(accounts.account.user?.id).toBe(BOB);
    expect(asked).toEqual([ANN]);
  });

  it('a sync of Ann’s that is waiting for the service stays hers', async () => {
    let open: () => void = () => {};
    const gate = new Promise<void>((r) => (open = r));
    const asked: string[] = [];
    const sync = new AccountSync(
      async (id?: string) => {
        asked.push(id!);
        await gate;
        return raw.forPerson(id!) as AccountBackend;
      },
      annsBrowser(),
      0,
    );
    sync.userChanged(person(ANN));
    await Promise.resolve();
    await Promise.resolve();
    bobArrives();
    host.sent = [];
    sync.userChanged(person(BOB));
    open();
    await sync.idle();
    sync.stop();
    expect(asked).toEqual([ANN, BOB]);
    expect(host.sent.filter((s) => s.endsWith('as Ann'))).toEqual([]);
  });
});

describe('one person alone', () => {
  it.each(Object.entries(presses))('%s goes out as Ann', async (_what, press) => {
    const bobs = host.rowsOf(BOB);
    host.sent = [];
    await press();
    expect(host.sent.length).toBeGreaterThan(0);
    expect(host.sent.filter((s) => s.endsWith('as Bob'))).toEqual([]);
    expect(host.rowsOf(BOB)).toEqual(bobs);
  });

  it('a token in its last minute is refreshed and used', async () => {
    host.otherTab(sessionOf(ANN, 30));
    host.sent = [];
    await new AccountShelf('bst', anns()).save('Mine', EXAMPLE);
    expect(host.sent).toEqual(['POST saved_examples as Ann']);
  });

  it('signed out in another tab: says to sign in again, and sends nothing', async () => {
    host.otherTab(null);
    host.sent = [];
    const problem = await caught(new AccountShelf('bst', anns()).save('Mine', EXAMPLE));
    expect(problem?.message).toBe('Your sign-in has expired. Sign in again.');
    expect(host.sent).toEqual([]);
  });

  it('while the page shows nobody, a list’s link plays the signed-in reader’s own', async () => {
    hears(null);
    host.tables.lesson_lists.find((l) => l.id === annsList)!.items = [
      { note: '', example: { viz: 'bst', title: 'T', notes: '', example: EXAMPLE } },
    ];
    expect((await openPlayList(annsList, true)).title).toBe('Class');
  });
});
