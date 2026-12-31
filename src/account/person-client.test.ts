import type { Session } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from './backend';
import { toAccountError } from './errors';
import { ANN, BOB, createFakeHost, sessionOf } from './fake-host';
import { personClients, tokenSubject } from './person-client';

type Answer = ReturnType<typeof sessionOf> | null | Error;

/** Clients over a sign-in client that answers each `getSession()` with the next of these. */
function over(...answers: Answer[]) {
  const host = createFakeHost();
  const getSession = vi.fn(async () => {
    const a = answers.length > 1 ? answers.shift()! : answers[0]!;
    return a instanceof Error
      ? { data: { session: null }, error: a as never }
      : { data: { session: a as unknown as Session | null }, error: null };
  });
  const people = personClients(
    { auth: { getSession } },
    { url: 'https://auth.example.test', anonKey: 'anon' },
    host.fetch,
  );
  return { host, people, getSession };
}
const lost = () => Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' });

describe('whom a token is for', () => {
  it('reads the sub of a base64url payload, or nothing', () => {
    expect(tokenSubject(sessionOf(ANN).access_token)).toBe(ANN);
    // Characters base64url writes differently, and no padding.
    const payload = Buffer.from(JSON.stringify({ sub: ANN, x: '>>>???~~~' })).toString('base64url');
    expect(payload).toMatch(/[-_]/);
    expect(tokenSubject(`h.${payload}.s`)).toBe(ANN);
    for (const bad of ['', 'a.b', 'a.!!.c', `h.${btoa('null')}.s`, `h.${btoa('{"sub":1}')}.s`])
      expect(tokenSubject(bad), bad).toBeNull();
  });
});

describe('one person’s client', () => {
  it('waits for a session this tab cannot read yet', async () => {
    const { host, people } = over(sessionOf(BOB), null, sessionOf(ANN));
    const client = await people.forPerson(ANN);
    await client.from('saved_examples').select('id');
    expect(host.sent).toEqual(['GET saved_examples as Ann']);
  });

  it('refuses after about a second, by who is signed in', async () => {
    await expect(over(sessionOf(BOB)).people.forPerson(ANN)).rejects.toMatchObject({
      kind: 'moved',
    });
    await expect(over(null).people.forPerson(ANN)).rejects.toMatchObject({ kind: 'expired' });
    const unreadable = over(sessionOf(ANN, 3600, 'not-a-token'));
    await expect(unreadable.people.forPerson(ANN)).rejects.toMatchObject({ kind: 'moved' });
    // The session names Bob, whatever its token says.
    const mixed = over(sessionOf(BOB, 3600, sessionOf(ANN).access_token));
    await expect(mixed.people.forPerson(ANN)).rejects.toMatchObject({ kind: 'moved' });
  });

  it('does not wait when the session could not be read for want of a connection', async () => {
    const { people, getSession } = over(lost());
    await expect(people.forPerson(ANN)).rejects.toMatchObject({ kind: 'unreachable' });
    expect(getSession).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['moved', sessionOf(BOB)],
    ['moved', sessionOf(ANN, 3600, sessionOf(BOB).access_token)],
    ['expired', null],
    ['unreachable', lost()],
  ] as const)('asks again as a request leaves, once: %s', async (kind, later) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { host, people, getSession } = over(sessionOf(ANN), later);
    const client = await people.forPerson(ANN);
    await Promise.resolve();
    getSession.mockClear();
    const { error, status } = await client.from('saved_examples').select('id');
    expect(toAccountError(error, status)).toMatchObject({ kind, message: MESSAGES[kind] });
    expect(host.sent).toEqual([]);
    // Not tried again: supabase-js repeats a read that failed in any other way.
    expect(getSession).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('sends the token of the very session it checked', async () => {
    const { host, people, getSession } = over(sessionOf(ANN));
    const client = await people.forPerson(ANN);
    getSession.mockClear();
    // Whoever asks a second time gets Bob.
    getSession.mockResolvedValue({
      data: { session: sessionOf(BOB) as unknown as Session },
      error: null,
    });
    getSession.mockResolvedValueOnce({
      data: { session: sessionOf(ANN) as unknown as Session },
      error: null,
    });
    await client.from('saved_examples').select('id');
    expect(host.sent).toEqual(['GET saved_examples as Ann']);
  });

  it('asks for what anyone may read with nobody’s token', async () => {
    const { host, people, getSession } = over(sessionOf(ANN));
    await people.anonymous().rpc('shared_example', { p_id: 'x' });
    expect(host.sent).toEqual(['POST rpc/shared_example as nobody']);
    expect(getSession).not.toHaveBeenCalled();
  });
});

it('the refusal never says to reload', () => {
  expect(MESSAGES.moved).not.toMatch(/reload|refresh/i);
});
