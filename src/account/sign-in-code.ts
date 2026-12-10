/**
 * The emailed sign-in code (owner, 22 November 2026: "it should send a 6 digit code like
 * upvoteme, so all hintwise apps have the same approach"). The platform's sign-in-link service
 * emails 6 digits above the link when asked (`withCode: true`). They work for 10 minutes, once,
 * and only in the browser that asked; 5 wrong codes void them. A right code answers the token
 * hash of the email's link, which supabase-js turns into a session as the link does
 * (`verifyOtp({ token_hash, type: 'email' })`). The numbers and words follow the platform's
 * template (claude-built-apps platform/templates/app/src/lib/auth.ts and
 * platform/src/signin/code.ts).
 */

export const CODE_LENGTH = 6;
export const CODE_MINUTES = 10;

/** The way back to the code box. The email names this label, so it must stay word for word. */
export const ENTER_CODE_LABEL = 'Type a code I asked for in this browser';

/**
 * localStorage: when this browser last asked for a code, so the dialog offers ENTER_CODE_LABEL
 * for the code's lifetime. A time only, never the address or the code (the template's key).
 */
export const CODE_ASKED_KEY = 'hintwise.signInCodeAt';

/**
 * The digits of what was typed or pasted, or null. Spaces and hyphens are dropped ("123 456",
 * "123-456") and full-width digits read as digits (NFKC); anything else, or another number of
 * digits, is not a code.
 */
export function normalizeSignInCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  const digits = value.normalize('NFKC').replace(/[\s-]/g, '');
  return new RegExp(`^[0-9]{${CODE_LENGTH}}$`).test(digits) ? digits : null;
}

/**
 * How typing a code ended:
 * - wrong: `left` more tries for this code (0: it is void now);
 * - void: 5 wrong codes; expired: 10 minutes passed; none: no code for this address from this
 *   browser (another browser asked, it was used, or a newer one replaced it); spent: the code was
 *   right but Auth refused the sign-in (the email's link was used first, or Auth's own expiry);
 * - invalid: not 6 digits, so nothing was sent; error: the code could not be checked (`message`
 *   says why: a lost connection is said as such, never as an expired code).
 */
export type CodeResult =
  | { status: 'signed-in' }
  | { status: 'wrong'; left: number }
  | { status: 'void' | 'expired' | 'none' | 'spent' }
  | { status: 'invalid' | 'error'; message: string };

export const CODE_MESSAGES = {
  required: `Enter the ${CODE_LENGTH}-digit code from the email.`,
  invalid: `A sign-in code is ${CODE_LENGTH} digits. Check the email and type the code again.`,
  void: 'Too many wrong tries for this code, so it no longer works. Send a new code.',
  expired: 'That code has expired. Send a new code.',
  none: 'No code for this address is waiting in this browser. Send a new code, or use the link in the email.',
  spent: 'That code has expired or was already used. Send a new code.',
  /** No answer at all: say so, and do not call the code expired (it may still work). */
  unreachable: 'Could not reach the account server. Check your connection and try again.',
  /** Auth's limit on sign-in tries from one network (HTTP 429 from verifyOtp). */
  rate: 'Too many sign-in tries from this network right now. Wait a minute and try again.',
} as const;

/** The words for a code that did not sign the reader in ('' when it did). */
export function codeMessage(r: CodeResult): string {
  switch (r.status) {
    case 'signed-in':
      return '';
    case 'wrong':
      return r.left > 0
        ? `That code is wrong. Check the email and try again (${r.left} ${r.left === 1 ? 'try' : 'tries'} left).`
        : CODE_MESSAGES.void;
    case 'invalid':
    case 'error':
      return r.message;
    default:
      return CODE_MESSAGES[r.status];
  }
}

const store = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** Note that this browser asked for a code, so the dialog offers ENTER_CODE_LABEL a while. */
export function markCodeAsked(now: number = Date.now()): void {
  try {
    store()?.setItem(CODE_ASKED_KEY, String(now));
  } catch {
    // Not kept: the way back shows only until the page is left.
  }
}

/** Whether this browser asked for a code less than CODE_MINUTES ago. */
export function codeAskedRecently(now: number = Date.now()): boolean {
  try {
    const at = Number(store()?.getItem(CODE_ASKED_KEY));
    return Number.isFinite(at) && at > 0 && now >= at && now - at < CODE_MINUTES * 60_000;
  } catch {
    return false;
  }
}

/** Forget the note (signed in: no code is waiting any more). */
export function forgetCodeAsked(): void {
  try {
    store()?.removeItem(CODE_ASKED_KEY);
  } catch {
    // Nothing to forget.
  }
}
