/**
 * One person's calls to the database. The page has one sign-in client, whose session follows
 * whoever is signed in in this browser: another tab can sign Ann out and Bob in while this page
 * still shows Ann. A call made for Ann and sent with that session would be done as Bob, in Bob's
 * account, and row-level security cannot tell. So no table or function is asked through the
 * sign-in client. Each person has a client of their own, and two checks hold every call to them:
 * one before the call starts, and one as each of its requests leaves.
 *
 * Both look at the session `getSession()` answers with, never at an earlier one: a token about to
 * run out is refreshed first, and somebody else may sign in during that refresh.
 */
import { createClient, type AuthError, type Session } from '@supabase/supabase-js';
import { AccountError, type AccountErrorKind } from './backend';
import type { AccountConfig } from './config';
import { refusal, toAccountError } from './errors';

/** The part of the sign-in client used here: whose session this browser holds now. */
export interface SessionSource {
  auth: {
    getSession(): Promise<{ data: { session: Session | null }; error: AuthError | null }>;
  };
}

/**
 * Whom a token is for: the `sub` of its payload, or null when it cannot be read. The signature is
 * not checked (the database does that); this only tells whom the database would take us for.
 */
export function tokenSubject(token: string): string | null {
  try {
    const payload = token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(payload)) as { sub?: unknown } | null;
    return typeof claims?.sub === 'string' ? claims.sub : null;
  } catch {
    return null;
  }
}

/** Why this session may not be used for this person, or null when it is theirs. */
export function problemWith(session: Session | null, personId: string): AccountErrorKind | null {
  if (!session) return 'expired';
  // The session names them, and the token it would send is theirs too.
  return session.user?.id === personId && tokenSubject(session.access_token) === personId
    ? null
    : 'moved';
}

async function sessionNow(source: SessionSource): Promise<Session | null> {
  const { data, error } = await source.auth.getSession();
  if (error) throw toAccountError(error);
  return data.session;
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A tab can hear of a sign-in a moment before it can read the new session: ask for a second. */
const TRIES = 20;
const PAUSE_MS = 50;

export function personClients(
  source: SessionSource,
  config: AccountConfig,
  fetchImpl: typeof fetch,
  pauseMs = PAUSE_MS,
) {
  const make = (accessToken: () => Promise<string | null>) =>
    createClient(config.url, config.anonKey, {
      db: { schema: 'app_stepwise' },
      global: { fetch: fetchImpl },
      accessToken,
    });
  type Client = ReturnType<typeof make>;

  const clients = new Map<string, Client>();
  function clientFor(personId: string): Client {
    let client = clients.get(personId);
    if (!client) {
      client = make(async () => {
        // Asked as each request leaves; the token sent is that of the session checked here.
        const session = await sessionNow(source).catch((e: unknown) => {
          throw refusal(toAccountError(e).kind);
        });
        const problem = problemWith(session, personId);
        if (problem) throw refusal(problem);
        return session!.access_token;
      });
      clients.set(personId, client);
    }
    return client;
  }

  let anonymous: Client | null = null;
  return {
    /**
     * This person's client, once this browser's session is theirs. Throws AccountError, and then
     * nothing was sent: 'moved' when the session is somebody else's, 'expired' when there is none.
     */
    async forPerson(personId: string): Promise<Client> {
      for (let i = 1; ; i++) {
        const problem = problemWith(await sessionNow(source), personId);
        if (!problem) return clientFor(personId);
        if (i === TRIES) throw new AccountError(problem);
        await pause(pauseMs);
      }
    },
    /** Who is signed in now. Throws AccountError('expired') when nobody is. */
    async whoever(): Promise<string> {
      const session = await sessionNow(source);
      if (!session) throw new AccountError('expired');
      return session.user.id;
    },
    /** A client that sends no one's token, for what anyone may read. */
    anonymous: (): Client => (anonymous ??= make(async () => null)),
  };
}

export type PersonClients = ReturnType<typeof personClients>;
/** A person's Data API client, and their id. */
export interface Person {
  id: string;
  client: Awaited<ReturnType<PersonClients['forPerson']>>;
}
