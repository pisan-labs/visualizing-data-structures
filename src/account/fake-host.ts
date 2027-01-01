/**
 * A stand-in for the Supabase host, for tests that run the real supabase-js: the app_stepwise
 * tables as row-level security leaves them for the person each request's token names, and Auth's
 * refresh. It believes the token's `sub`, as the database does once it has checked the signature.
 *
 * It does not model Postgres itself (constraints, triggers, the policies' own text), PostgREST's
 * embedding of one table in another, or a real second tab with its broadcasts and locks: "another
 * tab" here is a change of the stored session.
 */
import { SESSION_KEY } from './config';

export const ANN = '0000000a-0000-4000-8000-00000000000a';
export const BOB = '0000000b-0000-4000-8000-00000000000b';
export const emailOf = (id: string) => (id === ANN ? 'ann@example.com' : 'bob@example.com');
export const nameOf = (id: string | null) => (id === ANN ? 'Ann' : id === BOB ? 'Bob' : 'nobody');

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** A session of this person whose token lasts `seconds`; `token` for one that holds another's. */
export function sessionOf(id: string, seconds = 3600, token?: string) {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  const own = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated', name: 'Zoë ?>' })}.c2ln`;
  return {
    access_token: token ?? own,
    refresh_token: `refresh-${nameOf(id)}`,
    token_type: 'bearer',
    expires_in: seconds,
    expires_at: exp,
    user: { id, email: emailOf(id), aud: 'authenticated', role: 'authenticated' },
  };
}

type Row = Record<string, unknown> & { owner: string };
type Table = 'saved_examples' | 'preferences' | 'lesson_lists' | 'lesson_list_items';

export function createFakeHost() {
  const tables: Record<Table, Row[]> = {
    saved_examples: [],
    preferences: [],
    lesson_lists: [],
    lesson_list_items: [],
  };
  const stored = new Map<string, string>();
  let ids = 0;
  const at = () => new Date(Date.parse('2026-12-31T09:00:00Z') + ++ids * 1000).toISOString();

  const host = {
    tables,
    /**
     * Every request for a table or a function, as "POST saved_examples as Ann", and Auth's for the
     * person signed in ("POST auth/v1/logout as Ann").
     */
    sent: [] as string[],
    /** The browser's storage, which its tabs share. */
    storage: {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => void stored.set(k, v),
      removeItem: (k: string) => void stored.delete(k),
    },
    /** Another tab signs this person in (null: signs out). This page has not heard of it. */
    otherTab(session: ReturnType<typeof sessionOf> | null) {
      if (session) stored.set(SESSION_KEY, JSON.stringify(session));
      else stored.delete(SESSION_KEY);
    },
    /** Runs once, when this request has been answered and before the page hears the answer. */
    after: null as { request: string; run: () => void } | null,
    /** Runs while Auth answers a refresh. */
    duringRefresh: null as (() => void) | null,
    /** The database has no delete_my_data function (0002 not applied). */
    noDeleteFunction: false,
    /** What one person's rows are, for comparing before and after. */
    rowsOf: (id: string) =>
      structuredClone(
        Object.fromEntries(
          Object.entries(tables).map(([name, rows]) => [name, rows.filter((r) => r.owner === id)]),
        ),
      ),
    add(table: Table, owner: string, fields: Record<string, unknown>): Row {
      const when = at();
      const row: Row = {
        id: `00000000-0000-4000-8000-${(++ids).toString(16).padStart(12, '0')}`,
        created_at: when,
        updated_at: when,
        notes: '',
        shared: false,
        ...fields,
        owner,
      };
      tables[table].push(row);
      return row;
    },
    fetch: (async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      const method = init.method ?? 'GET';
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      if (url.pathname === '/auth/v1/token') {
        const id = body?.refresh_token === 'refresh-Bob' ? BOB : ANN;
        host.duringRefresh?.();
        return json(sessionOf(id));
      }
      const auth = url.pathname === '/auth/v1/user' || url.pathname === '/auth/v1/logout';
      if (!auth && !url.pathname.startsWith('/rest/v1/')) return json({}, 404);
      const path = url.pathname.replace(/^\/(rest\/v1\/|(?=auth))/, '');
      const me = subject(new Headers(init.headers).get('authorization'));
      const request = `${method} ${path}`;
      host.sent.push(`${request} as ${nameOf(me)}`);
      const answer = auth
        ? json(me ? sessionOf(me).user : {}, me ? 200 : 401)
        : answerRest(path, method, url, body, me, new Headers(init.headers));
      if (host.after?.request === request) {
        const { run } = host.after;
        host.after = null;
        run();
      }
      return answer;
    }) as typeof fetch,
  };

  function answerRest(
    path: string,
    method: string,
    url: URL,
    body: Record<string, unknown> | undefined,
    me: string | null,
    headers: Headers,
  ): Response {
    if (path === 'rpc/ensure_profile' || path === 'rpc/reorder_lesson_list')
      return new Response(null, { status: 204 });
    if (path === 'rpc/shared_example' || path === 'rpc/shared_lesson_list') return json([]);
    if (path === 'rpc/delete_my_data') {
      if (host.noDeleteFunction) return json({ code: 'PGRST202', message: 'no function' }, 404);
      for (const name of Object.keys(tables) as Table[])
        tables[name] = tables[name].filter((r) => r.owner !== me);
      return json({});
    }
    const name = path as Table;
    if (!me) return json({ code: '42501', message: 'permission denied' }, 401);
    const one = (headers.get('accept') ?? '').includes('vnd.pgrst.object');
    const out = (rows: Row[], status = 200) =>
      !one
        ? json(rows, status)
        : rows.length === 1
          ? json(rows[0], status)
          : json({ code: 'PGRST116', message: 'no rows' }, 406);
    if (method === 'POST') return out([host.add(name, me, { ...body, items: [] })], 201);
    // Row-level security: only the token's own rows, whatever the filters say.
    const hit = tables[name].filter(
      (r) =>
        r.owner === me &&
        [...url.searchParams].every(
          ([k, v]) => !v.startsWith('eq.') || String(r[k]) === v.slice(3),
        ),
    );
    if (method === 'PATCH') for (const r of hit) Object.assign(r, body, { updated_at: at() });
    if (method === 'DELETE') tables[name] = tables[name].filter((r) => !hit.includes(r));
    return out(hit);
  }

  return host;
}

export type FakeHost = ReturnType<typeof createFakeHost>;

function subject(authorization: string | null): string | null {
  const payload = authorization?.split('.')[1];
  if (!payload) return null;
  return (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string }).sub ?? null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
