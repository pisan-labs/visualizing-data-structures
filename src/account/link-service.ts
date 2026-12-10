/**
 * Email sign-in goes through the HintWise platform's sign-in-link service, which sends the email
 * (through Resend), limits how often one address gets one, and may ask for a Cloudflare
 * Turnstile check first. The email carries a 6-digit code (`withCode: true`), checked by the same
 * service, above a link that comes back to the page with ?token_hash=, which works in any
 * browser. Google sign-in does not use it. See supabase/README.md for the contract.
 */
import { AccountError, type CodeAnswer, type LinkAnswer } from './backend';
import type { AccountConfig } from './config';

/**
 * This browser's id for the service, made once and shared by every HintWise app on this
 * browser's sites (a platform convention, so not under our "stepwise:" prefix). The service uses
 * it to tell repeated requests from one browser apart; it is a random id and says nothing else.
 */
export const BROWSER_ID_KEY = 'hintwise.browserId';

/** The service's rule for a browser id: 8 to 64 letters, digits, dashes or underscores. */
const BROWSER_ID = /^[\w-]{8,64}$/;

/**
 * The id while this browser cannot keep one (storage blocked): one for the page's life, because a
 * sign-in code works only with the id that asked for it.
 */
let pageId: string | null = null;

export function browserId(): string {
  try {
    const have = localStorage.getItem(BROWSER_ID_KEY);
    if (have && BROWSER_ID.test(have)) return have;
  } catch {
    // Unreadable: make one.
  }
  const id = pageId ?? crypto.randomUUID();
  try {
    localStorage.setItem(BROWSER_ID_KEY, id);
    if (localStorage.getItem(BROWSER_ID_KEY) === id) return id;
  } catch {
    // Not kept (a private window).
  }
  pageId = id;
  return id;
}

/** For unit tests: forget the page's id. */
export function forgetPageBrowserId(): void {
  pageId = null;
}

export interface LinkRequest {
  email: string;
  /** The page's origin and path only: the service drops a query and a hash. */
  redirectTo: string;
  app: 'stepwise';
  browserId: string;
  /** Ask for the 6-digit code above the link (only a literal true counts). */
  withCode: true;
  turnstileToken?: string;
}

export interface CodeCheck {
  action: 'verify';
  email: string;
  /** 6 digits (normalizeSignInCode). */
  code: string;
  /** The same id the code was asked with. */
  browserId: string;
}

const TIMEOUT_MS = 15_000;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** POST a body to the service: its HTTP status and JSON answer ({} when it is not JSON). */
async function post(
  config: AccountConfig,
  body: LinkRequest | CodeCheck,
  fetchFn: typeof fetch,
): Promise<{ res: Response; d: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetchFn(`${config.url}/functions/v1/sign-in-link`, {
      method: 'POST',
      headers: { apikey: config.anonKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AccountError('unreachable');
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Not JSON: judged by the status alone.
  }
  return { res, d: isRecord(data) ? data : {} };
}

/** The service's own message, or the usual words for its status. */
function refused(res: Response, d: Record<string, unknown>): AccountError {
  const message =
    typeof d.message === 'string' && d.message.trim() ? d.message.trim().slice(0, 200) : '';
  if (message) return new AccountError('other', message);
  return new AccountError(res.status >= 500 || res.status === 0 ? 'unreachable' : 'other');
}

/**
 * Ask for the email: a code and a link. Throws AccountError: unreachable, or the service's
 * message when it refuses.
 */
export async function requestSignInLink(
  config: AccountConfig,
  body: LinkRequest,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<LinkAnswer> {
  const { res, d } = await post(config, body, fetchFn);
  // withCode false: the code could not be stored, so the email went with the link only.
  if (res.ok && d.status === 'sent') return { status: 'sent', withCode: d.withCode === true };
  if (res.status === 429) {
    const at = typeof d.retryAt === 'string' ? Date.parse(d.retryAt) : NaN;
    // A wait with no time given: a minute, the shortest the service asks for.
    const retryAt = new Date(Number.isFinite(at) ? at : Date.now() + 60_000).toISOString();
    return { status: 'wait', retryAt };
  }
  if (res.status === 403 && d.status === 'challenge' && typeof d.siteKey === 'string' && d.siteKey)
    return { status: 'challenge', siteKey: d.siteKey, failed: d.failed === true };
  throw refused(res, d);
}

/**
 * Check a typed code. Throws AccountError: unreachable (no answer, or a server error without
 * words), or the service's message (a bad address, not 6 digits).
 */
export async function checkSignInCode(
  config: AccountConfig,
  body: CodeCheck,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<CodeAnswer> {
  const { res, d } = await post(config, body, fetchFn);
  if (res.ok && d.status === 'verified' && typeof d.tokenHash === 'string' && d.tokenHash)
    return { status: 'verified', tokenHash: d.tokenHash };
  if (d.status === 'wrong' && typeof d.left === 'number' && Number.isInteger(d.left) && d.left >= 0)
    return { status: 'wrong', left: d.left };
  if (d.status === 'void' || d.status === 'expired' || d.status === 'none')
    return { status: d.status };
  throw refused(res, d);
}
