/**
 * The Supabase adapter. This module and @supabase/supabase-js load together, on demand, as one
 * chunk (account.svelte.ts imports it with a dynamic import()), so a signed-out visit never
 * downloads either. The tables, policies and functions are in supabase/migrations: everything
 * StepWise keeps lives in the app_stepwise schema of the shared HintWise project.
 */
import { createClient, type Session, type User } from '@supabase/supabase-js';
import { readJson, writeJson } from '../engine/storage';
import {
  AccountError,
  isExampleId,
  type AccountBackend,
  type AccountExample,
  type AccountExamplePatch,
  type AccountPreferences,
  type AccountUser,
  type AuthReturn,
  type NewAccountExample,
  type PersonBackend,
  type PreferencesFields,
  type SharedExample,
} from './backend';
import { SESSION_KEY, storedUser, type AccountConfig } from './config';
import { toAccountError } from './errors';
import { readSharedLessonList, supabaseLessonLists } from './lists-supabase';
import { browserId, checkSignInCode, requestSignInLink } from './link-service';
import { personClients, problemWith, type Person } from './person-client';

/** A request that gets no answer in this long counts as unreachable. */
const TIMEOUT_MS = 15_000;
/** How long a sign-out waits for the token to be refreshed. */
const SIGN_OUT_WAIT_MS = 4000;
/** How often, and how long apart, the storage is looked at after news of a change. */
const LOOKS = 20;
const LOOK_PAUSE_MS = 50;

/** Whether localStorage takes a write, as supabase-js asks it when it starts. */
function canStore(): boolean {
  try {
    localStorage.setItem('stepwise:can-store', '1');
    localStorage.removeItem('stepwise:can-store');
    return true;
  } catch {
    return false;
  }
}

const COLUMNS = 'id, viz, title, notes, example, shared, created_at, updated_at';

interface Row {
  id: string;
  viz: string;
  title: string;
  notes: string;
  example: unknown;
  shared: boolean;
  created_at: string;
  updated_at: string;
}

const fromRow = (r: Row): AccountExample => ({
  id: r.id,
  viz: r.viz,
  title: r.title,
  notes: r.notes,
  example: r.example,
  shared: r.shared,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const PREF_COLUMNS = 'prefs, progress, last_release, notify_new_pages, updated_at';

interface PrefRow {
  prefs: unknown;
  progress: unknown;
  last_release: string | null;
  notify_new_pages: boolean;
  updated_at: string;
}

const fromPrefRow = (r: PrefRow): AccountPreferences => ({
  prefs: r.prefs,
  progress: r.progress,
  lastRelease: r.last_release,
  notifyNewPages: r.notify_new_pages === true,
  updatedAt: r.updated_at,
});

const toPrefRow = (f: PreferencesFields) => ({
  prefs: f.prefs,
  progress: f.progress,
  last_release: f.lastRelease,
  notify_new_pages: f.notifyNewPages,
});

const toUser = (u: User | null | undefined): AccountUser | null =>
  u ? { id: u.id, email: u.email ?? null } : null;

/** fetch with a time limit, so a request that hangs fails like one that was refused. */
function fetchWithTimeout(base: typeof fetch): typeof fetch {
  return (input, init = {}) => {
    const limit = AbortSignal.timeout(TIMEOUT_MS);
    const signal =
      init.signal && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([init.signal, limit])
        : (init.signal ?? limit);
    return base(input, { ...init, signal });
  };
}

export interface SupabaseOptions {
  /** For tests: the pause between two looks for a person's session (./person-client.ts). */
  pauseMs?: number;
  /** For tests: how long a sign-out waits for a token that has run out. */
  signOutWaitMs?: number;
  /** For tests: answer requests without a network. */
  fetch?: typeof fetch;
  /** For tests: keep the session somewhere other than localStorage. */
  storage?: {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
  };
}

/** Run an account call; anything it throws becomes an AccountError. */
async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    throw toAccountError(e);
  }
}

/** Accounts whose HintWise profile this browser has made sure of (platform.ensure_profile). */
const PROFILES = 'account-profiles';

export function createSupabaseBackend(
  config: AccountConfig,
  options: SupabaseOptions = {},
): AccountBackend {
  const baseFetch: typeof fetch = options.fetch ?? ((...a) => fetch(...a));
  // For signing in and out, and for whose session this browser holds: never for anyone's rows.
  const client = createClient(config.url, config.anonKey, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      // The app takes ?code= and ?error= out of the address before it routes, because the
      // page rewrites its address as the reader works, and hands them to completeSignIn. So
      // supabase-js finds nothing there, and a real address is never read twice.
      detectSessionInUrl: true,
      storageKey: SESSION_KEY,
      ...(options.storage ? { storage: options.storage } : {}),
    },
    global: { fetch: fetchWithTimeout(baseFetch) },
  });
  const people = personClients(client, config, fetchWithTimeout(baseFetch), options.pauseMs);

  /**
   * Make sure the shared HintWise profile exists, once per account in this browser. Best
   * effort: nothing waits for it, and a failure only means it is tried again next time.
   */
  function ensureProfile(user: AccountUser | null) {
    if (!user) return;
    const done = readJson<string[]>(PROFILES, []);
    if (Array.isArray(done) && done.includes(user.id)) return;
    people
      .forPerson(user.id)
      .then((own) => own.schema('platform').rpc('ensure_profile'))
      .then(
        ({ error }) => {
          if (!error) writeJson(PROFILES, [...(Array.isArray(done) ? done : []), user.id]);
        },
        () => {},
      );
  }

  const sessionStore = () => options.storage ?? localStorage;
  /** The session as stored, its token perhaps run out. */
  function storedSession(): Session | null {
    try {
      const session = JSON.parse(sessionStore().getItem(SESSION_KEY) ?? 'null') as Session | null;
      return session?.user ? session : null;
    } catch {
      return null;
    }
  }

  /**
   * supabase-js keeps the session in memory when it cannot write to localStorage as it starts.
   * What is stored then says nothing about this page.
   */
  const inStorage = canStore();
  /** Whose session is stored; undefined when that cannot be told. */
  const whoIsStored = () => (inStorage ? storedUser(sessionStore) : undefined);

  const sessionUser = (session: Session | null): AccountUser | null => toUser(session?.user);

  return {
    ...personBackend(async () => {
      const id = await people.whoever();
      return { id, client: await people.forPerson(id) };
    }),
    forPerson: (id) => personBackend(async () => ({ id, client: await people.forPerson(id) })),

    sendSignInLink: (email, returnTo, turnstileToken) =>
      guard(() =>
        requestSignInLink(
          config,
          {
            email,
            redirectTo: returnTo,
            app: 'stepwise',
            browserId: browserId(),
            withCode: true,
            ...(turnstileToken ? { turnstileToken } : {}),
          },
          baseFetch,
        ),
      ),

    checkSignInCode: (email, code) =>
      guard(() =>
        checkSignInCode(
          config,
          { action: 'verify', email: email.trim(), code, browserId: browserId() },
          baseFetch,
        ),
      ),

    signInWithGoogle: (returnTo) =>
      guard(async () => {
        // supabase-js leaves for Google's page by itself.
        const { error } = await client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: returnTo, queryParams: { prompt: 'select_account' } },
        });
        if (error) throw toAccountError(error);
      }),

    completeSignIn: (ret: AuthReturn) =>
      guard(async () => {
        if (ret.kind === 'error') {
          // Supabase's own words ("Email link is invalid or has expired") are plain enough.
          throw new AccountError(
            'link',
            ret.description ? `Sign-in did not work: ${ret.description}` : undefined,
          );
        }
        // An emailed link (the sign-in-link service), or a right sign-in code, carries a token
        // to verify, in any browser; Google's return carries a code for this browser's PKCE
        // verifier.
        const { data, error } =
          ret.kind === 'token'
            ? await client.auth.verifyOtp({ token_hash: ret.tokenHash, type: 'email' })
            : await client.auth.exchangeCodeForSession(
                ret.code,
                ret.flowId ? { flowId: ret.flowId } : undefined,
              );
        if (error) throw toAccountError(error);
        const user = toUser(data.user ?? data.session?.user);
        if (!user) throw new AccountError('link');
        ensureProfile(user);
        return user;
      }),

    signOut: (personId) =>
      guard(async () => {
        // Whoever is stored is who would be signed out: make sure it is the one who asked.
        // A token that has run out is refreshed first, which takes 25 seconds to fail with no
        // network: wait a little, then go by what is stored.
        const look = await Promise.race([
          client.auth.getSession(),
          new Promise<null>((r) => setTimeout(r, options.signOutWaitMs ?? SIGN_OUT_WAIT_MS, null)),
        ]);
        const answered = look !== null && !look.error;
        const session = answered ? look.data.session : storedSession();
        const problem = session && personId ? problemWith(session, personId) : null;
        if (problem) {
          if (session!.user.id === personId) throw new AccountError(problem);
          return sessionUser(session);
        }
        // supabase-js keeps a session it cannot refresh, also on signing out. Take it away first;
        // it then has no token to tell the server with, and ends the session here.
        if (!answered && session) sessionStore().removeItem(SESSION_KEY);
        // Only this site in this browser: a global sign-out would end every HintWise app's
        // session. supabase-js forgets the session here even when the server cannot be told.
        await client.auth.signOut({ scope: 'local' });
        return null;
      }),

    currentUser: () =>
      guard(async () => {
        const { data } = await client.auth.getSession();
        // None that can be used: it is over, and supabase-js has removed it; or its token has run
        // out and could not be renewed for want of a connection, and it is still stored. Then
        // that person is still signed in here, and the page shows them.
        if (!data.session) return whoIsStored() ?? null;
        // Ask the server whether the session still holds. If it cannot be reached, trust the
        // stored one: the reader stays signed in and each call says when it fails.
        const { data: fresh, error } = await client.auth.getUser();
        if (error) {
          if (toAccountError(error).kind === 'unreachable') {
            // As it is by now: another tab may have signed them out while this waited.
            const stored = whoIsStored();
            return stored === undefined ? sessionUser(data.session) : stored;
          }
          await client.auth.signOut({ scope: 'local' });
          return null;
        }
        const user = toUser(fresh.user);
        // The stored session decides whom the page shows.
        const stored = whoIsStored();
        if (stored !== undefined && stored?.id !== user?.id) return stored;
        ensureProfile(user);
        return user;
      }),

    onUserChange(listener) {
      // The stored session decides whom the page shows: what supabase-js says is passed on once the
      // storage agrees (it may take a moment), and otherwise whoever is stored.
      let latest = 0;
      async function pass(said: AccountUser | null, turn: number) {
        for (let look = 1; ; look++) {
          const stored = whoIsStored();
          if (stored === undefined || stored?.id === said?.id) return listener(said);
          if (look === LOOKS) {
            // Nobody, it says, though a session is kept that could not be renewed: that is no news.
            if (said) listener(stored);
            return;
          }
          await new Promise((r) => setTimeout(r, options.pauseMs ?? LOOK_PAUSE_MS));
          if (turn !== latest) return;
        }
      }
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const turn = ++latest;
        // Callbacks run inside supabase-js's own bookkeeping: hand the change over afterwards.
        setTimeout(() => void pass(sessionUser(session), turn), 0);
      });
      return () => data.subscription.unsubscribe();
    },

    readSharedExample: (id: string) =>
      guard(async () => {
        if (!isExampleId(id)) return null;
        // Readers without an account get no access to the table itself: a function returns a
        // shared row's content and nothing else.
        const { data, error, status } = await people
          .anonymous()
          .rpc('shared_example', { p_id: id })
          .maybeSingle();
        if (error) throw toAccountError(error, status);
        return (data as SharedExample | null) ?? null;
      }),
    readSharedLessonList: (id) => guard(() => readSharedLessonList(people.anonymous(), id)),
  };
}

/** The calls on a person's rows. `person` checks, before each call, that the session is theirs. */
function personBackend(person: () => Promise<Person>): PersonBackend {
  return {
    listExamples: (viz) =>
      guard(async () => {
        const { id: owner, client } = await person();
        const { data, error, status } = await client
          .from('saved_examples')
          .select(COLUMNS)
          .eq('owner', owner)
          .eq('viz', viz)
          .order('updated_at', { ascending: false });
        if (error) throw toAccountError(error, status);
        return (data as Row[]).map(fromRow);
      }),

    createExample: (input: NewAccountExample) =>
      guard(async () => {
        const { client } = await person();
        const { data, error, status } = await client
          .from('saved_examples')
          .insert({
            viz: input.viz,
            title: input.title,
            notes: input.notes ?? '',
            example: input.example,
            shared: input.shared ?? false,
          })
          .select(COLUMNS)
          .single();
        if (error) throw toAccountError(error, status);
        return fromRow(data as Row);
      }),

    updateExample: (id: string, patch: AccountExamplePatch) =>
      guard(async () => {
        if (!isExampleId(id)) throw new AccountError('missing');
        const { client } = await person();
        const { data, error, status } = await client
          .from('saved_examples')
          .update(patch)
          .eq('id', id)
          .select(COLUMNS)
          .single();
        if (error) throw toAccountError(error, status);
        return fromRow(data as Row);
      }),

    deleteExample: (id: string) =>
      guard(async () => {
        if (!isExampleId(id)) throw new AccountError('missing');
        const { client } = await person();
        const { data, error, status } = await client
          .from('saved_examples')
          .delete()
          .eq('id', id)
          .select('id');
        if (error) throw toAccountError(error, status);
        if (!data?.length) throw new AccountError('missing');
      }),

    ...supabaseLessonLists(person),
    readPreferences: () =>
      guard(async () => {
        const { id: owner, client } = await person();
        const { data, error, status } = await client
          .from('preferences')
          .select(PREF_COLUMNS)
          .eq('owner', owner)
          .maybeSingle();
        if (error) throw toAccountError(error, status);
        return data ? fromPrefRow(data as PrefRow) : null;
      }),

    writePreferences: (fields, seen) =>
      guard(async () => {
        const { id: owner, client } = await person();
        if (seen === null) {
          const { data, error, status } = await client
            .from('preferences')
            .insert({ owner, ...toPrefRow(fields) })
            .select(PREF_COLUMNS)
            .single();
          // Another tab or computer made the row first.
          if (error?.code === '23505') return null;
          if (error) throw toAccountError(error, status);
          return fromPrefRow(data as PrefRow);
        }
        // Only if the row is still the copy the fields were merged from.
        const { data, error, status } = await client
          .from('preferences')
          .update(toPrefRow(fields))
          .eq('owner', owner)
          .eq('updated_at', seen)
          .select(PREF_COLUMNS)
          .maybeSingle();
        if (error) throw toAccountError(error, status);
        return data ? fromPrefRow(data as PrefRow) : null;
      }),

    deleteMyData: () =>
      guard(async () => {
        const { id: owner, client } = await person();
        // One call deletes this reader's rows in every app_stepwise table (0002_preferences.sql).
        const { error, status } = await client.rpc('delete_my_data');
        if (!error) return;
        const problem = toAccountError(error, status);
        if (problem.kind !== 'unavailable') throw problem;
        // The database has no delete_my_data yet: delete table by table, skipping missing ones.
        // One that fails says what is gone already. Preferences go last, because a failed delete
        // starts the sync again, which would write them back.
        const gone: string[] = [];
        for (const [name, words] of [
          ['lesson_lists', 'your lesson lists'],
          ['saved_examples', 'your saved examples'],
          ['preferences', 'your preferences'],
        ] as const) {
          const { error: e, status: st } = await client.from(name).delete().eq('owner', owner);
          if (!e) {
            gone.push(words);
            continue;
          }
          const why = toAccountError(e, st);
          if (why.kind === 'unavailable') continue;
          throw gone.length
            ? new AccountError(why.kind, `Deleted so far: ${gone.join(' and ')}. ${why.message}`)
            : why;
        }
      }),
  };
}
