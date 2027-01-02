/**
 * Whose settings, progress, last release seen and last pages opened this page holds. A browser
 * that several people use keeps one copy for each of them, and one that is nobody's, so nobody's
 * choices or progress join another person's account (src/account/sync.svelte.ts writes the copy
 * held here to the account signed in, and joins nobody's copy to whoever signs in next).
 *
 * - The plain keys ("theme", "progress") are nobody's: what is done while nobody is signed in.
 * - Each person who signs in has keys of their own ("copy:<account id>:theme").
 *
 * Each page writes only to the copy it holds. So a page that still shows Ann writes to Ann's copy,
 * whatever another tab has done since, and a change of hers that had not reached her account is
 * there when she signs in again. When she signs out the page holds nobody's copy, and nothing done
 * after that is hers.
 */
import { storedUser } from '../account/config';
import { listeners } from '../engine/listeners';
import { readJson, removeJson, writeJson } from '../engine/storage';

/** The keys of one copy. Anything else in storage belongs to the browser, whoever uses it. */
export const COPY_KEYS = [
  'theme',
  'speed',
  'detail',
  'tab',
  'codeView',
  'pref-times',
  'progress',
  'last-release',
  'recent',
] as const;

/** The start of the keys of this person's copy, or (null) of nobody's. */
const prefixOf = (id: string | null): string => (id === null ? '' : `copy:${id}:`);

const readRaw = (id: string | null) =>
  COPY_KEYS.map((key) => [prefixOf(id) + key, readJson<unknown>(prefixOf(id) + key, undefined)]);

/** Whether this browser keeps anything in this person's copy (null: nobody's). */
export const copyHasAnything = (id: string | null): boolean =>
  readRaw(id).some(([, value]) => value !== undefined);

/**
 * Whom a page that is starting shows: the person whose session is stored, or nobody. Somebody
 * without a copy here yet is not shown one until the check as the page starts is over, confirmed
 * or without an answer: if they are still signed in, what nobody's copy holds then joins theirs
 * (and a browser from before there were copies keeps its data there).
 */
function firstHolder(): string | null {
  const id = storedUser()?.id;
  return id !== undefined && copyHasAnything(id) ? id : null;
}

/** Whose copy this page holds; null for nobody's. */
let holder = firstHolder();

/** The storage key of this item in the copy this page holds. */
export const copyKey = (key: (typeof COPY_KEYS)[number]): string => prefixOf(holder) + key;

export const holdsCopyOf = (id: string | null): boolean => holder === id;

/**
 * Whether the person whose copy this page holds still has one. Another tab may have removed it
 * (their data is deleted), and a page that is letting go of it must not start it again.
 */
export const heldCopyIsThere = (): boolean => holder === null || copyHasAnything(holder);

/** Hold this person's copy, or (null) nobody's. What the page shows then has to be read again. */
export function holdCopyOf(id: string | null): void {
  holder = id;
}

/** Forget this person's copy (null: nobody's) in this browser. */
export function removeCopyOf(id: string | null): void {
  for (const key of COPY_KEYS) removeJson(prefixOf(id) + key);
}

/** This person's copy as it is now; the function returned puts it back. */
export function keepCopyOf(id: string): () => void {
  const before = readRaw(id);
  return () => {
    for (const [key, value] of before as [string, unknown][])
      if (value === undefined) removeJson(key);
      else writeJson(key, value);
  };
}

const DELETING = 'deleting';
/** A tab closed in the middle of a delete cannot say that it is over: nobody waits longer. */
export const DELETE_MAX_MS = 120_000;

/**
 * Tell this browser's other tabs that this person's data is being deleted, until the function
 * returned is called. Their own sync waits that long (src/account/sync.svelte.ts).
 */
export function markDeleting(id: string): () => void {
  const mark = { id, at: Date.now(), by: Math.random() };
  writeJson(DELETING, mark);
  return () => {
    // Another tab may have started a delete of its own since.
    if (readJson<Partial<typeof mark> | null>(DELETING, null)?.by === mark.by) removeJson(DELETING);
  };
}

/** Whether some tab is deleting this person's data now. */
export function isBeingDeleted(id: string): boolean {
  const mark = readJson<{ id?: unknown; at?: unknown } | null>(DELETING, null);
  return mark?.id === id && Math.abs(Date.now() - Number(mark.at)) < DELETE_MAX_MS;
}

const leaving = listeners();
const changed = listeners();
/** Called just before the page holds another copy: the last moment to write to this one. */
export const onCopyLeaving = leaving.add;
/** Called once the page holds, and shows, another copy. */
export const onCopyChanged = changed.add;
/** For src/account/sync.svelte.ts, which changes the copy. */
export const tellCopyLeaving = leaving.emit;
export const tellCopyChanged = changed.emit;
