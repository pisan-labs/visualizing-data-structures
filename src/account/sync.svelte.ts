/**
 * Preferences and progress follow a signed-in reader's account (app_stepwise.preferences, one
 * row per account). On sign-in the account's copy is read, merged with the one this browser keeps
 * for that reader (../ui/own-copy.ts: what was done here while nobody was signed in joins whoever
 * signs in next; nobody gets another reader's), shown, and written back; after that each change
 * here is written back a few seconds later. Nothing
 * waits for it, and a write that fails leaves the change in the browser, where the next sync
 * finds it. Signed out, or with accounts off, nothing here runs and nothing is sent.
 *
 * A write names the copy of the row it was merged from (its updated_at), and the database
 * refuses it if the row changed meanwhile: the sync then reads the row again, merges, and tries
 * again. So two tabs or two computers never overwrite each other's changes, and since the merge
 * (./sync-merge.ts) keeps the later of every setting, lesson, check and practice try, every copy
 * ends up the same.
 */
import { withoutReset } from '../progress/progress';
import { mergeRecent, parseRecent, RECENT_KEY } from '../progress/recent';
import { readJson, writeJson } from '../engine/storage';
import { applySeen, onSeenChange, seen, showSeenOfCopy } from '../ui/new-since.svelte';
import {
  copyHasAnything,
  copyKey,
  holdCopyOf,
  holdsCopyOf,
  isBeingDeleted,
  keepCopyOf,
  markDeleting,
  removeCopyOf,
  tellCopyChanged,
  tellCopyLeaving,
} from '../ui/own-copy';
import { progress } from '../ui/progress.svelte';
import {
  applyPrefs,
  notify,
  onPrefChange,
  prefsAreStored,
  showPrefsAgain,
  showPrefsOfCopy,
  storedPrefs,
} from '../ui/state.svelte';
import {
  account,
  connectAs,
  hasStoredSession,
  onAccountUser,
  onStoredPerson,
  signOut,
  startupChecked,
} from './account.svelte';
import {
  AccountError,
  asAccountError,
  type AccountPreferences,
  type AccountUser,
  type PersonBackend,
} from './backend';
import { forgetCopied } from './library';
import {
  canonical,
  EPOCH,
  isEmptySynced,
  mergeSynced,
  parsePrefStamps,
  parseSynced,
  PREF_KEYS,
  sameSynced,
  type PrefStamps,
  type Synced,
} from './sync-merge';

/** This browser's side: its copy, and taking the merged one. */
export interface LocalCopy {
  /**
   * From here on, read and apply are about this person's copy, or (null: nobody is signed in)
   * nobody's. Left out where there is only one.
   */
  hold?(userId: string | null): void;
  /** Whether another tab is deleting this person's data now: nothing is read or written meanwhile. */
  beingDeleted?(userId: string): boolean;
  read(): Synced;
  /** Show and store the merged copy (only what changed needs doing). */
  apply(merged: Synced, before: Synced): void;
}

/**
 * - off: signed out
 * - syncing: reading or writing
 * - saved: the account has everything this browser has
 * - offline: the last try failed (the browser keeps everything; the next change tries again)
 * - unavailable: the database has no preferences table yet; nothing more is tried this visit
 */
export type SyncStatus = 'off' | 'syncing' | 'saved' | 'offline' | 'unavailable';

/** How long a change waits before it is written, so a burst of changes is one write. */
export const SYNC_DELAY_MS = 3000;
/** A tab that comes back into view after this long reads the account again. */
const STALE_MS = 60_000;

export class AccountSync {
  status = $state<SyncStatus>('off');
  /** The account's "Email me when StepWise adds new pages (at most once a day)". */
  notifyNewPages = $state(false);
  /** Why the last sync failed, when status is offline. */
  problem = $state('');

  private userId: string | null = null;
  /** The account's row as last read or written; undefined when it must be read. */
  private known: AccountPreferences | null | undefined = undefined;
  private knownAt = 0;
  /** The email choice made here and not yet written. */
  private pendingNotify: boolean | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  /** Bumped on every sign-in and sign-out, so the answer to an older request is ignored. */
  private generation = 0;
  /** Whose data is being deleted now: once for each delete that runs. */
  private deleting: string[] = [];

  constructor(
    /** The calls of the reader with this id. */
    private readonly backend: (userId: string) => Promise<PersonBackend>,
    private readonly local: LocalCopy,
    private readonly delayMs = SYNC_DELAY_MS,
  ) {}

  /** The reader signed in (sync now) or out (stop), or is the same (sync if the last try failed). */
  userChanged(user: AccountUser | null): void {
    const id = user?.id ?? null;
    if (id !== null && this.deleting.includes(id)) {
      // Confirmed again while their data is being deleted: that starts nothing. If somebody else
      // was here in between, the page lets go of that person's copy and sync all the same.
      if (this.userId) {
        this.local.hold?.(null);
        this.stop();
      }
      return;
    }
    // Before anything is read or written: the copy of somebody else who was here is not theirs.
    this.local.hold?.(id);
    if (id === this.userId) {
      // Confirmed again: the connection may be back, so what did not go through is tried now.
      if (this.status === 'offline') {
        this.status = 'syncing';
        void this.run();
      }
      return;
    }
    this.stop();
    this.userId = id;
    if (!id) return;
    this.status = 'syncing';
    void this.run();
  }

  /** Something changed here: write it to the account in a few seconds. */
  changed(): void {
    if (!this.userId || this.status === 'unavailable') return;
    this.cancelTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, this.delayMs);
  }

  /** Write a waiting change now (the page is being hidden). */
  flush(): Promise<unknown> {
    if (!this.timer) return this.chain;
    this.cancelTimer();
    return this.run();
  }

  /** Read the account again if the copy here is old (the tab came back into view), or now. */
  refresh(force = false): Promise<unknown> {
    if (!this.userId || this.status === 'unavailable') return this.chain;
    if (!force && Date.now() - this.knownAt < STALE_MS) return this.chain;
    this.known = undefined;
    return this.run();
  }

  /** Settles once nothing is being read or written. */
  async idle(): Promise<void> {
    let c: Promise<unknown>;
    do {
      c = this.chain;
      await c;
    } while (c !== this.chain);
  }

  /** Turn the email about new pages on or off. Throws AccountError, and then puts it back. */
  async setNotifyNewPages(on: boolean): Promise<void> {
    if (!this.userId) throw new AccountError('expired');
    const before = this.notifyNewPages;
    this.pendingNotify = on;
    this.notifyNewPages = on;
    this.cancelTimer();
    const problem = await this.run();
    if (problem) {
      this.pendingNotify = null;
      this.notifyNewPages = before;
      throw problem;
    }
  }

  /**
   * Stop, and do not start again for this person until the function returned is called, whatever
   * is heard of them meanwhile: their data is being deleted. Anybody else is followed as always.
   */
  stopForDelete(userId: string): () => void {
    this.deleting.push(userId);
    this.stop();
    return () => void this.deleting.splice(this.deleting.indexOf(userId), 1);
  }

  /** Stop syncing (signed out, or the reader's data is being deleted). */
  stop(): void {
    this.generation++;
    this.cancelTimer();
    this.userId = null;
    this.known = undefined;
    this.pendingNotify = null;
    this.notifyNewPages = false;
    this.problem = '';
    this.status = 'off';
  }

  private cancelTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /**
   * True while another tab deletes this person's data. This one then looks again every few seconds,
   * until they are signed out here too, which stops this sync, or the delete has failed.
   */
  private waitsForDelete(userId: string): boolean {
    if (!this.local.beingDeleted?.(userId)) return false;
    this.known = undefined;
    this.changed();
    return true;
  }

  /** One sync after the ones already queued. Resolves with its problem, or null. */
  private run(): Promise<AccountError | null> {
    const gen = this.generation;
    const next = this.chain.then(() => (gen === this.generation ? this.syncOnce(gen) : null));
    this.chain = next;
    return next;
  }

  private async syncOnce(gen: number): Promise<AccountError | null> {
    const live = () => gen === this.generation;
    // The reader this sync is for, whoever the page shows by the time an answer comes.
    const userId = this.userId!;
    this.status = 'syncing';
    try {
      const b = await this.backend(userId);
      if (!live()) return null;
      // Each round reads (when needed), merges, and writes only if the account lacks something.
      // A refused write means the row changed meanwhile, so the next round reads it again.
      for (let round = 0; round < 6; round++) {
        if (this.waitsForDelete(userId)) return null;
        if (this.known === undefined) {
          const row = await b.readPreferences();
          if (!live()) return null;
          this.known = row;
          this.knownAt = Date.now();
        }
        const remote = this.known;
        const here = this.local.read();
        const theirs = remote ? parseSynced(remote) : null;
        const merged = theirs ? mergeSynced(here, theirs) : here;
        if (!sameSynced(merged, here)) this.local.apply(merged, here);
        const notify = this.pendingNotify ?? remote?.notifyNewPages ?? false;
        const upToDate = theirs
          ? sameSynced(merged, theirs) && notify === remote!.notifyNewPages
          : isEmptySynced(merged) && !notify;
        if (upToDate) {
          this.pendingNotify = null;
          this.notifyNewPages = notify;
          this.problem = '';
          this.status = 'saved';
          return null;
        }
        if (this.waitsForDelete(userId)) return null;
        const stored = await b.writePreferences(
          {
            prefs: merged.prefs,
            progress: merged.progress,
            lastRelease: merged.lastRelease,
            notifyNewPages: notify,
          },
          remote?.updatedAt ?? null,
        );
        if (!live()) return null;
        this.known = stored ?? undefined;
        this.knownAt = Date.now();
      }
      throw new AccountError('other');
    } catch (e) {
      const problem = asAccountError(e);
      if (!live()) return null;
      if (problem.kind === 'unavailable') {
        // The database is not ready for this yet (0002_preferences.sql not applied): stay quiet.
        this.status = 'unavailable';
        this.problem = '';
      } else {
        this.status = 'offline';
        this.problem =
          problem.kind === 'large'
            ? 'Your progress is too large to keep in your account.'
            : problem.message;
      }
      this.known = undefined;
      return problem;
    }
  }
}

function showCopy(): void {
  showPrefsOfCopy();
  progress.showCopy();
  showSeenOfCopy();
}

const recentPages = () => parseRecent(readJson<unknown>(copyKey(RECENT_KEY), []));

/**
 * Show what the copy this page holds has in storage now. For a page back from the browser's cache:
 * the copy may have changed hands meanwhile, and not every browser says so with storage events.
 */
function showCopyAgain(): void {
  showPrefsAgain();
  progress.showCopyAgain();
  showSeenOfCopy();
}

/**
 * What nobody's copy holds, while this page holds it. As stored, not as shown: another tab may
 * have joined it to an account already, and it is given once. A reset empties only that copy, so
 * its time stays behind.
 */
function nobodysWork() {
  const { prefs } = browserCopy.read();
  return {
    synced: { prefs, progress: withoutReset(progress.inStorage), lastRelease: seen.last },
    recent: recentPages(),
  };
}

export const NOT_JOINED =
  'This browser has no room to store more, so what was done here before you signed in was not added to your settings and progress. What was stored is still in this browser. Once there is room, it is added to the account signed in here the next time StepWise opens.';

/**
 * Add nobody's work to this person's copy, which the page holds by now, and empty nobody's. All
 * or nothing: when the browser cannot store it, both copies stay as they were (false). If it were
 * shown and synced all the same, the next person to sign in would be given it again.
 */
function join(work: ReturnType<typeof nobodysWork>, userId: string): boolean {
  const putBack = keepCopyOf(userId);
  const own = browserCopy.read();
  // A visitor who has never seen the site gets the latest release as seen: that is no news about
  // somebody who has a release of their own here.
  const lastRelease = own.lastRelease ? null : work.synced.lastRelease;
  browserCopy.apply(mergeSynced({ ...work.synced, lastRelease }, own), own);
  const recentStored =
    !work.recent.length || writeJson(copyKey(RECENT_KEY), mergeRecent(work.recent, recentPages()));
  // With nothing of nobody's in storage (it is blocked), there is nothing to give twice.
  if ((prefsAreStored() && progress.isStored && recentStored) || !copyHasAnything(null)) {
    removeCopyOf(null);
    return true;
  }
  putBack();
  showCopy();
  return false;
}

/** This browser's copy, as the app keeps it: src/ui/state.svelte.ts, progress and new-since. */
const browserCopy: LocalCopy = {
  hold(userId) {
    if (holdsCopyOf(userId)) return;
    tellCopyLeaving();
    // Nobody's work joins whoever signs in. From one person to another there is none to join.
    const work = userId !== null && holdsCopyOf(null) ? nobodysWork() : null;
    holdCopyOf(userId);
    showCopy();
    if (work && userId !== null && !join(work, userId)) notify(NOT_JOINED, 'error');
    tellCopyChanged();
  },
  beingDeleted: isBeingDeleted,
  read() {
    // A setting stored before times were kept counts as older than any choice made since.
    const raw: Record<string, { value: unknown; at: string }> = {};
    for (const [key, p] of Object.entries(storedPrefs()))
      raw[key] = { value: p.value, at: p.at ?? EPOCH };
    return {
      prefs: parsePrefStamps(raw),
      progress: progress.current,
      lastRelease: seen.last,
    };
  },
  apply(merged, before) {
    const changed: PrefStamps = {};
    for (const key of PREF_KEYS) {
      const stamp = merged.prefs[key];
      if (stamp && canonical(stamp) !== canonical(before.prefs[key])) changed[key] = stamp;
    }
    if (Object.keys(changed).length) applyPrefs(changed);
    if (canonical(merged.progress) !== canonical(before.progress))
      progress.mergeIn(merged.progress);
    if (merged.lastRelease !== before.lastRelease) applySeen(merged.lastRelease);
  },
};

/** The app's sync, following the signed-in reader. */
export const sync = new AccountSync((id) => connectAs(id)(), browserCopy);

/**
 * A page that starts with somebody signed in, and finds work in nobody's copy: a tab that had not
 * heard of their sign-in was left or loaded again, or there was no room for it before. It is taken
 * to be theirs, because it would otherwise go to the next person. Quietly: if there is still no
 * room it stays, and the page said so when they signed in.
 */
export function takeLeftBehind(userId: string): void {
  if (!holdsCopyOf(userId) || !copyHasAnything(null)) return;
  // If there is no room, the page goes back to what is stored: not while it holds more than that.
  if (!prefsAreStored() || !progress.isStored) return;
  // Nobody's work is read from storage, so what the page shows stays as it is.
  holdCopyOf(null);
  const work = nobodysWork();
  holdCopyOf(userId);
  if (!join(work, userId)) return;
  tellCopyChanged();
  sync.changed();
}

if (typeof window !== 'undefined') {
  onAccountUser((user) => sync.userChanged(user));
  // An embed keeps to the copy of whoever is signed in, and sends nothing.
  onStoredPerson((id) => browserCopy.hold!(id));
  onPrefChange(() => sync.changed());
  progress.onChange(() => sync.changed());
  onSeenChange(() => sync.changed());
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void sync.flush();
    else void sync.refresh();
  });
  addEventListener('pagehide', () => void sync.flush());
  addEventListener('pageshow', (e) => {
    if (e.persisted) showCopyAgain();
  });
  if (account.user) sync.userChanged(account.user);
  // The page started with the copy of the person whose session was stored. When the check finds
  // that the session is over, nobody is signed in.
  void startupChecked.then(() => {
    if (!account.user && !hasStoredSession()) sync.userChanged(null);
    if (account.user) takeLeftBehind(account.user.id);
  });
}

/** Settles once the account check as the page starts, and the first sync, are over. */
export async function accountSettled(): Promise<void> {
  await startupChecked;
  await sync.idle();
}

/**
 * "Delete my StepWise data": the reader's rows in app_stepwise (saved examples, preferences,
 * lesson lists), then their copy in this browser (settings, progress, the last release seen, the
 * pages opened last), then sign them out here. Throws AccountError, and then nothing here has
 * changed.
 * `user` is the reader the question named: nobody else's data is deleted, whoever is signed in by
 * the time they say yes.
 */
export async function deleteMyData(user: AccountUser | null = account.user): Promise<void> {
  if (!user) throw new AccountError('expired');
  const b = await connectAs(user.id)();
  // The page has moved on to somebody else: leave them and their sync alone.
  if (account.user?.id !== user.id) throw new AccountError('moved');
  // No write may land after the delete: stop until it is over, and let one already sent finish.
  // This person's other tabs wait too.
  const othersGoOn = markDeleting(user.id);
  const deleteEnded = sync.stopForDelete(user.id);
  try {
    await sync.idle();
    await b.deleteMyData();
    // The page lets go of their copy first: nothing may write to it once it is removed.
    if (holdsCopyOf(user.id)) browserCopy.hold!(null);
    removeCopyOf(user.id);
    forgetCopied(user.id);
    // Somebody else who signed in meanwhile stays signed in, whether the page has heard of them
    // (then there is nothing left to do) or not (then signOut finds them).
    if (account.user?.id === user.id) await signOut(false);
  } catch (e) {
    throw asAccountError(e);
  } finally {
    // Whoever the page shows now has their sync: the same person again, if the delete failed.
    othersGoOn();
    deleteEnded();
    sync.userChanged(account.user);
  }
}
