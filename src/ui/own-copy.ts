/**
 * Whose settings, progress and last release seen this page holds. A browser that several people
 * use keeps one copy for each of them, so nobody's choices or progress join another person's
 * account (src/account/sync.svelte.ts writes the copy held here to the account signed in).
 *
 * - The plain keys ("theme", "progress") are the first copy. It belongs to nobody until somebody
 *   signs in; then it is theirs, with what was in it, and it stays theirs.
 * - Everyone after them has keys of their own ("copy:<account id>:theme"), empty at first, so they
 *   start from what their account holds.
 *
 * Nothing is ever moved from one copy to another, and each page writes only to the copy it holds.
 * So a page that still shows Ann writes to Ann's copy, whatever another tab has done since, and a
 * change of hers that had not reached her account is there when she signs in again. Signing out
 * leaves the copy on show, as it always has: what is done signed out after that goes into it.
 */
import { readJson, removeJson, writeJson } from '../engine/storage';

/** The account the plain keys belong to. */
const FIRST = 'copy-first';
/** The account whose copy was on show last: the one a page that is starting shows. */
const LAST = 'copy-last';

const readId = (key: string): string | null => {
  const id = readJson<unknown>(key, null);
  return typeof id === 'string' ? id : null;
};

/** The start of the keys of this person's copy. */
const prefixOf = (id: string, first: string | null): string => (id === first ? '' : `copy:${id}:`);

/** Whose copy this page holds; null for one that is nobody's yet. */
let holder = readId(LAST);
let prefix = holder === null ? '' : prefixOf(holder, readId(FIRST));

/** The storage key of this item in the copy this page holds. */
export const copyKey = (key: string): string => prefix + key;

export const holdsCopyOf = (id: string): boolean => holder === id;

/**
 * This person is signed in: hold their copy from here on. True when that is another copy than
 * before, and then what the page shows has to be read again.
 */
export function holdCopyOf(id: string): boolean {
  // Where storage is blocked, the page itself knows whose the first copy is.
  const first = readId(FIRST) ?? (prefix === '' ? holder : null) ?? id;
  writeJson(FIRST, first);
  writeJson(LAST, id);
  const before = prefix;
  holder = id;
  prefix = prefixOf(id, first);
  return prefix !== before;
}

/** Remove these items from this person's copy, when this page holds somebody else's. */
export function removeFromCopyOf(id: string, keys: readonly string[]): void {
  for (const key of keys) removeJson(prefixOf(id, readId(FIRST)) + key);
}
