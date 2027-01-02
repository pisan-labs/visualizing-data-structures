/**
 * The reader's account, for the UI. With accounts off (no configuration) nothing here does
 * anything. Otherwise supabase-js loads only when it is needed: the reader opens Sign in, a
 * session is already stored, a sign-in comes back in the address, or a #saved= link opens.
 */
import { listeners } from '../engine/listeners';
import { notify } from '../ui/state.svelte';
import { readAuthReturn, stashReturn, takeStash } from './auth-return';
import {
  AccountError,
  asAccountError,
  type AccountBackend,
  type AccountUser,
  type AuthReturn,
  type LinkAnswer,
  type PersonBackend,
  type SharedExample,
} from './backend';
import { accountConfig, SESSION_KEY, storedUser } from './config';
import {
  CODE_MESSAGES,
  CODE_MINUTES,
  forgetCodeAsked,
  markCodeAsked,
  normalizeSignInCode,
  type CodeResult,
} from './sign-in-code';

export const account = $state({
  /** False when accounts are off: no account UI anywhere. */
  enabled: accountConfig() !== null,
  user: null as AccountUser | null,
  /** A stored session is being checked, or a sign-in is being finished. */
  checking: false,
  /**
   * An emailed sign-in link came back while someone is signed in here: the account menu asks
   * before using it. Whom the link is for is not known: its `email_hint` is in the address, where
   * anyone can write one, so a link never swaps the account without the reader's yes.
   */
  switchTo: null as { ret: AuthReturn } | null,
  /**
   * An emailed sign-in link came back while nobody is signed in here: the account menu asks the
   * reader to finish. The link is used only on that click, because mail scanners (Microsoft Safe
   * Links among them) open links in a browser that runs scripts, and a single-use link they
   * verified would be spent before the reader clicks it.
   */
  finishLink: null as { ret: AuthReturn } | null,
});

const userChanges = listeners<[AccountUser | null]>();

/**
 * Called with the reader the page shows, or null, each time that is settled: signing in or out,
 * here or in another tab, and also when it is the same as before (a page that shows nobody may
 * still hold the copy it started with; a sync that failed is tried again). Returns an unsubscribe.
 */
export const onAccountUser = userChanges.add;

const storedChanges = listeners<[string | null]>();

/**
 * Called in an embed, which shows no account and never loads the account service, with whose
 * session this browser holds (an id, or null): as the page starts, and when another tab changes it.
 */
export const onStoredPerson = storedChanges.add;

/**
 * A right code whose sign-in did not go through for want of a connection: its token (the email's
 * link) still works, and the service has already spent the code, so a next try with the same code
 * uses the token. Only the same code, for the same address, within the code's 10 minutes from the
 * check; anything else is checked as typed. Dropped when the dialog closes, the address changes,
 * a new email is sent, or anyone signs in.
 */
let held: { email: string; code: string; at: number; ret: AuthReturn } | null = null;

function setUser(user: AccountUser | null): void {
  account.user = user;
  // Signed in: no code is waiting any more, so the dialog stops offering the way back to one.
  if (user) {
    forgetCodeAsked();
    held = null;
  }
  userChanges.emit(user);
}

let markChecked: () => void = () => {};
/**
 * Settles once the check as the page starts is over: a stored session checked, a sign-in that
 * came back finished, or nothing to check.
 */
export const startupChecked: Promise<void> = new Promise((resolve) => (markChecked = resolve));

/** True while this page signs somebody out. */
let signingOut = false;
const SIGNED_OUT =
  'You are signed out here, so your settings and progress do not show. Anything kept in your account shows again when you sign in.';

/** Show whoever's session this browser holds now. */
function follow(user: AccountUser | null): void {
  // Another tab signed them out, or the session ended: their settings and progress go from view,
  // so say why. "Sign out" and a delete here have words of their own.
  if (!user && account.user && !signingOut) notify(SIGNED_OUT);
  setUser(user);
}

type Factory = () => Promise<AccountBackend>;

const supabase: Factory = async () => {
  const config = accountConfig();
  if (!config) throw new AccountError('off');
  const { createSupabaseBackend } = await import('./supabase');
  return createSupabaseBackend(config);
};

let factory: Factory = supabase;
let backend: Promise<AccountBackend> | null = null;

/**
 * The account service, loaded the first time it is asked for. Throws AccountError. For a
 * person's rows use connectAs.
 */
export function connect(): Promise<AccountBackend> {
  if (!account.enabled) return Promise.reject(new AccountError('off'));
  backend ??= factory().then(
    (b) => {
      b.onUserChange(follow);
      return b;
    },
    (e: unknown) => {
      // Try again next time (the chunk may not have loaded because the network was down).
      backend = null;
      throw asAccountError(e);
    },
  );
  return backend;
}

/**
 * The calls of one person, for work done in their name: `connectAs(id)` keeps whom the page shows
 * now, and the function it returns connects as them, however long after. A call is sent only while
 * they are the one signed in in this browser (else it throws AccountError('moved')).
 */
export const connectAs =
  (personId: string): (() => Promise<PersonBackend>) =>
  async () =>
    (await connect()).forPerson(personId);

/** For unit tests: use this backend, or load it so (null puts the real one back). */
export function useBackendForTests(b: AccountBackend | Factory | null): void {
  factory = typeof b === 'function' ? b : b ? async () => b : supabase;
  backend = null;
  account.enabled = b !== null || accountConfig() !== null;
  account.switchTo = null;
  account.finishLink = null;
  held = null;
  if (account.user) setUser(null);
}

/** Whether supabase-js has a session stored in this browser (without loading it). */
export function hasStoredSession(): boolean {
  try {
    return localStorage.getItem(SESSION_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Show whoever's session this browser holds now: another tab changed it, or this page is back from
 * the browser's cache. A page that started signed out has no account service to tell it; without
 * this it would go on writing to nobody's copy.
 */
function followStored(embed: boolean): void {
  const user = storedUser();
  // There is a session, and it cannot be read: leave it to the account service.
  if (user === undefined) return;
  if (embed) return storedChanges.emit(user?.id ?? null);
  // The sync that starts for them loads the account service, which tells this page from here on.
  follow(user);
}

let started = false;

/**
 * Run once as the app starts, before it reads the address: take a sign-in return out of the
 * address (putting the reader's page back), and check a stored session.
 */
export function startAccounts(): void {
  if (started) return;
  started = true;
  if (!account.enabled) return markChecked();
  // Embeds never sign in and show no account UI, so they leave a stored session alone.
  const embed = /(?:^#|&)embed=1(?:&|$)/.test(location.hash);
  addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY || e.key === null) followStored(embed);
  });
  addEventListener('pageshow', (e) => {
    if (e.persisted) followStored(embed);
  });
  const { ret, search, hash } = readAuthReturn(location.search, location.hash);
  if (ret) {
    const back = takeStash();
    try {
      history.replaceState(
        history.state,
        '',
        back ? back.path + back.hash : location.pathname + search + hash,
      );
    } catch {
      // The address keeps the parameters; the page still works.
    }
    void finishSignIn(ret).finally(markChecked);
    return;
  }
  if (embed) followStored(embed);
  else if (hasStoredSession()) return void refresh().finally(markChecked);
  markChecked();
}

async function refresh(): Promise<void> {
  account.checking = true;
  try {
    const user = await (await connect()).currentUser();
    setUser(user);
    // There was a session, and it is over.
    if (!user && !hasStoredSession()) notify(SIGNED_OUT);
  } catch (e) {
    notify(asAccountError(e).message, 'error');
    // It could not be checked (the account service did not load). Whoever is stored is still
    // signed in here, and the page may hold their copy: show them, never "Sign in".
    setUser(storedUser() ?? null);
  } finally {
    account.checking = false;
  }
}

async function finishSignIn(ret: AuthReturn, ask = true): Promise<void> {
  account.checking = true;
  try {
    const b = await connect();
    if (ask && ret.kind === 'token') {
      const current = hasStoredSession() ? await b.currentUser().catch(() => null) : null;
      if (current) {
        // Someone is signed in here, and the link may be for another account: ask first.
        setUser(current);
        account.switchTo = { ret };
      } else {
        // Nobody is: wait for the reader's click (finishLink).
        account.finishLink = { ret };
      }
      return;
    }
    const user = await b.completeSignIn(ret);
    setUser(user);
    notify(user.email ? `Signed in as ${user.email}.` : 'Signed in.');
  } catch (e) {
    notify(asAccountError(e).message, 'error');
    // A failed return (an old link, another browser's Google return) leaves an earlier sign-in
    // in place.
    if (hasStoredSession()) await refresh();
  } finally {
    account.checking = false;
  }
}

/** The reader chose to switch to the account an emailed link signs in to. */
export async function confirmSwitch(): Promise<void> {
  const pending = account.switchTo;
  account.switchTo = null;
  if (pending) await finishSignIn(pending.ret, false);
}

/** The reader chose to stay signed in as they are: the link is left unused. */
export function declineSwitch(): void {
  account.switchTo = null;
}

/** The reader clicked Finish signing in: now the emailed link is used. */
export async function confirmFinish(): Promise<void> {
  const pending = account.finishLink;
  account.finishLink = null;
  if (pending) await finishSignIn(pending.ret, false);
}

/** The reader closed the question: the link is left unused (it can be opened again). */
export function declineFinish(): void {
  account.finishLink = null;
}

const here = () => location.origin + location.pathname;

/**
 * Ask for the sign-in email: a 6-digit code, and a link that comes back to this page (the page's
 * hash is put aside in this tab, since the link's address has none). Throws AccountError.
 */
export async function sendSignInLink(email: string, turnstileToken?: string): Promise<LinkAnswer> {
  const b = await connect();
  const answer = await b.sendSignInLink(email, here(), turnstileToken);
  if (answer.status === 'sent') {
    stashReturn(location.pathname, location.hash);
    // A new email replaces the last one's token, so a held one no longer works.
    held = null;
    if (answer.withCode) markCodeAsked();
  }
  return answer;
}

/**
 * Sign in with the code emailed to `email`: the service checks it (in this browser only), and a
 * right one answers the email link's token, which supabase-js verifies as the link would. Never
 * throws: the result says what happened, in words for the reader (codeMessage).
 */
export async function signInWithCode(email: string, typed: string): Promise<CodeResult> {
  const to = email.trim();
  const code = normalizeSignInCode(typed);
  const keep =
    held !== null &&
    held.email === to &&
    held.code === code &&
    Date.now() - held.at < CODE_MINUTES * 60_000
      ? held
      : null;
  if (!keep) held = null;
  if (!code) {
    const message = typed.trim() ? CODE_MESSAGES.invalid : CODE_MESSAGES.required;
    return { status: 'invalid', message };
  }
  let ret: AuthReturn;
  let at: number;
  if (keep) {
    ({ ret, at } = keep);
  } else {
    try {
      const answer = await (await connect()).checkSignInCode(to, code);
      if (answer.status !== 'verified') return answer;
      ret = { kind: 'token', tokenHash: answer.tokenHash, type: 'email' };
      at = Date.now();
    } catch (e) {
      const err = asAccountError(e);
      return {
        status: 'error',
        message: err.kind === 'unreachable' ? CODE_MESSAGES.unreachable : err.message,
      };
    }
  }
  try {
    const user = await (await connect()).completeSignIn(ret);
    setUser(user);
    notify(user.email ? `Signed in as ${user.email}.` : 'Signed in.');
    return { status: 'signed-in' };
  } catch (e) {
    const err = asAccountError(e);
    // No answer, or Auth's limit per network: the token still works, so keep it for a next try
    // with the same code (the 10 minutes still count from the check).
    if (err.kind === 'unreachable' || err.kind === 'rate') {
      held = { email: to, code, at, ret };
      return { status: 'error', message: CODE_MESSAGES[err.kind] };
    }
    // Auth refused the token: the email's link was used first, or it expired.
    held = null;
    return { status: 'spent' };
  }
}

/** The reader left the code box (the dialog closed, or another address). */
export function dropHeldCode(): void {
  held = null;
}

/** Leave for Google's sign-in, which comes back to this page. Throws AccountError. */
export async function continueWithGoogle(): Promise<void> {
  const b = await connect();
  stashReturn(location.pathname, location.hash);
  await b.signInWithGoogle(here());
}

/** How the page names a person: their address, or their id when there is none. */
export const nameOf = (user: AccountUser): string => user.email ?? user.id;

/**
 * Sign out the reader the page shows. When another tab has signed somebody else in meanwhile, that
 * person stays signed in, and the page shows them from here on.
 */
export async function signOut(say = true): Promise<void> {
  // Who pressed: the page may hear of somebody else while it waits.
  const leaving = account.user;
  let staying: AccountUser | null = null;
  signingOut = true;
  try {
    const b = await connect().catch(() => null);
    if (b) staying = await b.signOut(leaving?.id);
    else {
      // The account service did not load: end the session here; the server is not told.
      if (storedUser()?.id === leaving?.id) localStorage.removeItem(SESSION_KEY);
      staying = storedUser() ?? null;
    }
  } catch (e) {
    notify(asAccountError(e).message, 'error');
    return;
  } finally {
    setUser(staying);
    signingOut = false;
  }
  if (!say) return;
  if (staying && leaving)
    notify(
      `${nameOf(leaving)} was no longer signed in here: ${nameOf(staying)} has signed in since, and stays signed in.`,
    );
  else
    notify(
      'Signed out, so your settings and progress do not show. Anything kept in your account shows again when you sign in.',
    );
}

/** The example a #saved=<id> link names. Throws AccountError with a message for the reader. */
export async function openShared(id: string): Promise<SharedExample> {
  if (!account.enabled) {
    throw new AccountError(
      'off',
      'This link opens an example saved in an account, and accounts are not available here.',
    );
  }
  const found = await (await connect()).readSharedExample(id);
  if (!found) {
    throw new AccountError(
      'missing',
      'That saved example is not available. Its owner may have deleted it or stopped sharing it.',
    );
  }
  return found;
}
