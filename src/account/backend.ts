/**
 * What the site needs from an account service. The Supabase adapter (./supabase.ts) is the real
 * one and loads on demand; ./fake.ts is an in-memory stand-in for unit tests.
 *
 * Every method throws only AccountError, whose message is short and safe to show as is. Callers
 * show it and carry on: an account that cannot be reached never stops the rest of the page.
 */

import type { LessonListBackend } from './lists';

export interface AccountUser {
  id: string;
  email: string | null;
}

/** An example saved in an account. `example` is untrusted: run it through validateExample. */
export interface AccountExample {
  id: string;
  viz: string;
  title: string;
  notes: string;
  example: unknown;
  shared: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NewAccountExample {
  viz: string;
  title: string;
  notes?: string;
  example: unknown;
  shared?: boolean;
}

export type AccountExamplePatch = Partial<Pick<AccountExample, 'title' | 'notes' | 'shared'>> & {
  example?: unknown;
};

/** What a shared example's link may read: no owner, id or dates. */
export interface SharedExample {
  viz: string;
  title: string;
  notes: string;
  example: unknown;
}

/**
 * A sign-in to finish: `?code=` from Google (the PKCE flow) to exchange for a session, a token
 * hash to verify (from an emailed link's `?token_hash=`, or the answer to a right sign-in code),
 * or `?error=...&error_description=...`. The link's `email_hint` is not kept: anyone can write
 * one into a link, so nothing is shown or decided from it.
 */
export type AuthReturn =
  | { kind: 'code'; code: string; flowId?: string }
  | { kind: 'token'; tokenHash: string; type: string }
  | { kind: 'error'; code: string; description: string };

/**
 * What the platform's sign-in-link service answered: the email is on its way (`withCode`: with a
 * 6-digit code above the link; false when the service could only send the link); or wait until
 * `retryAt` (an ISO time) before asking again for this address; or prove the reader is a person
 * first (a Cloudflare Turnstile check with `siteKey`; `failed` when the last check did not pass).
 */
export type LinkAnswer =
  | { status: 'sent'; withCode: boolean }
  | { status: 'wait'; retryAt: string }
  | { status: 'challenge'; siteKey: string; failed: boolean };

/**
 * What the service answered to a typed code: right (`tokenHash` is the email's link, to verify
 * like one); wrong, with `left` tries (0: void now); void after 5 wrong tries; expired after 10
 * minutes; or none waiting for this address in this browser.
 */
export type CodeAnswer =
  | { status: 'verified'; tokenHash: string }
  | { status: 'wrong'; left: number }
  | { status: 'void' | 'expired' | 'none' };

/**
 * The reader's row in app_stepwise.preferences. `prefs` and `progress` are untrusted: parse them
 * (src/account/sync-merge.ts) before use.
 */
export interface AccountPreferences {
  prefs: unknown;
  progress: unknown;
  lastRelease: string | null;
  notifyNewPages: boolean;
  /** The row's version: a write names the version it was merged from (compare and swap). */
  updatedAt: string;
}

export type PreferencesFields = Omit<AccountPreferences, 'updatedAt'>;

/**
 * The calls that read or change one person's rows. From `AccountBackend.forPerson(id)` they are
 * sent only while this browser's session is that person's; otherwise nothing is sent and they
 * throw AccountError('moved').
 */
export interface PersonBackend extends Omit<LessonListBackend, 'readSharedLessonList'> {
  /** This reader's examples for one page, most recently changed first. */
  listExamples(viz: string): Promise<AccountExample[]>;
  createExample(input: NewAccountExample): Promise<AccountExample>;
  updateExample(id: string, patch: AccountExamplePatch): Promise<AccountExample>;
  deleteExample(id: string): Promise<void>;
  /** This reader's preferences row, or null when there is none yet. */
  readPreferences(): Promise<AccountPreferences | null>;
  /**
   * Write the row, but only if it is still the copy read: `seen` is that copy's updatedAt, or
   * null when there was no row. Returns the row as stored, or null when it changed meanwhile (in
   * another tab or on another computer): read it again, merge, and try again.
   */
  writePreferences(
    fields: PreferencesFields,
    seen: string | null,
  ): Promise<AccountPreferences | null>;
  /**
   * Delete every row this reader has in app_stepwise: saved examples, preferences and lesson
   * lists. The account itself (shared by every HintWise app) stays.
   */
  deleteMyData(): Promise<void>;
}

/**
 * The whole service; lesson lists (./lists.ts) are part of it. Its own PersonBackend calls act
 * for whoever is signed in as each one starts. The page shows one person, so what is done for
 * them goes through `forPerson` (connectAs in ./account.svelte.ts).
 */
export interface AccountBackend extends PersonBackend, LessonListBackend {
  /** The calls of one person, by id: the one the page shows. */
  forPerson(personId: string): PersonBackend;
  /**
   * Ask the platform to email a 6-digit sign-in code and a link that brings the reader back to
   * `returnTo` (an address without query or hash). `turnstileToken` answers a challenge. Throws
   * AccountError with the service's own message when it refuses.
   */
  sendSignInLink(email: string, returnTo: string, turnstileToken?: string): Promise<LinkAnswer>;
  /**
   * Check a typed code (6 digits) for `email`, with this browser's id. Throws AccountError: no
   * answer ('unreachable'), or the service's own message.
   */
  checkSignInCode(email: string, code: string): Promise<CodeAnswer>;
  /** Leave for Google's sign-in page, which comes back to `returnTo`. */
  signInWithGoogle(returnTo: string): Promise<void>;
  /** Finish a sign-in that came back in the address. */
  completeSignIn(ret: AuthReturn): Promise<AccountUser>;
  /**
   * Sign out in this browser. With a person's id, only them: when somebody else is signed in by
   * now, nothing is sent and nothing ends, and the answer is who that is (otherwise null).
   */
  signOut(personId?: string): Promise<AccountUser | null>;
  /** The signed-in reader, or null. */
  currentUser(): Promise<AccountUser | null>;
  /** Called when the reader signs in or out, here or in another tab. Returns an unsubscribe. */
  onUserChange(listener: (user: AccountUser | null) => void): () => void;
  /** A shared example, signed in or not; null when it is missing, private or deleted. */
  readSharedExample(id: string): Promise<SharedExample | null>;
}

export type AccountErrorKind =
  | 'off'
  | 'unreachable'
  | 'expired'
  | 'moved'
  | 'rate'
  | 'email'
  | 'link'
  | 'browser'
  | 'missing'
  | 'full'
  | 'large'
  | 'unavailable'
  | 'other';

export const MESSAGES: Record<AccountErrorKind, string> = {
  off: 'Accounts are not available on this site.',
  unreachable:
    'Could not reach the account server. Try again in a minute; the rest of the page still works.',
  expired: 'Your sign-in has expired. Sign in again.',
  // Never "reload": the page would then be the other person's, and so would the next press.
  moved:
    'This browser could not confirm the sign-in for this account, so the request was not sent. Someone else may have signed in here. Copy anything you have not saved, then open StepWise in a new tab to see which account is signed in before you try again.',
  rate: 'Too many sign-in emails right now. Try Google, or wait a minute and try again.',
  email: 'That email address does not look right.',
  link: 'That sign-in link has expired or was already used. Ask for a new one.',
  browser: 'Open the sign-in link in the same browser you asked for it from.',
  missing: 'That example is no longer in your account.',
  full: 'Your account holds as many examples as it can (1000). Delete some to save more.',
  large: 'This example is too large to keep in an account. Download it as a file instead.',
  unavailable: 'This part of your account is not ready yet. Try again later.',
  other: 'Something went wrong with your account. Try again in a minute.',
};

/** A problem with the account, in words a reader understands. Show `message` as is. */
export class AccountError extends Error {
  override name = 'AccountError';
  constructor(
    readonly kind: AccountErrorKind,
    message: string = MESSAGES[kind],
    /** For 'rate': how many seconds the server asked us to wait, when it said. */
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** The most examples one account holds; the database enforces the same number. */
export const MAX_EXAMPLES = 1000;

/** Field limits, the same as the database's check constraints. */
export const LIMITS = { title: 200, notes: 2000, exampleBytes: 262_144 } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a string can be a saved example's id (a UUID). Anything else is never looked up. */
export const isExampleId = (s: string): boolean => UUID.test(s);

/**
 * Any failure as an AccountError. The backends throw only AccountError; anything else is a
 * part of the site that did not load (no network) or a bug.
 */
export function asAccountError(e: unknown): AccountError {
  if (e instanceof AccountError) return e;
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return new AccountError(/fetch|network|load failed|import/i.test(text) ? 'unreachable' : 'other');
}

/**
 * The example to open, with the name and notes it has in the account (a rename changes only
 * the row's title). Still untrusted: the page runs it through validateExample.
 */
export function exampleOf(row: AccountExample | SharedExample): unknown {
  const ex = row.example;
  if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return ex;
  return { ...ex, title: row.title, ...(row.notes ? { notes: row.notes } : {}) };
}
