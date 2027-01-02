import { listeners } from '../engine/listeners';
import { readJson, writeJson } from '../engine/storage';
import type { Level } from '../engine/types';
import { now } from '../progress/progress';
import { copyKey } from './own-copy';

export type Theme = 'auto' | 'light' | 'dark' | 'contrast';
export type Tab = 'learn' | 'bigo' | 'practice' | 'examples' | 'trace' | 'history';
export type CodeView = 'formal' | 'plain' | 'python' | 'java' | 'cpp';

const DEFAULTS = {
  theme: 'auto' as Theme,
  speed: 1,
  detail: 2 as Level,
  tab: 'learn' as Tab,
  codeView: 'formal' as CodeView,
};

const readPrefs = () => ({
  theme: readJson<Theme>(copyKey('theme'), DEFAULTS.theme),
  speed: readJson<number>(copyKey('speed'), DEFAULTS.speed),
  detail: readJson<Level>(copyKey('detail'), DEFAULTS.detail),
  tab: readJson<Tab>(copyKey('tab'), DEFAULTS.tab),
  codeView: readJson<CodeView>(copyKey('codeView'), DEFAULTS.codeView),
});

/**
 * Per-viewer conveniences, remembered in the browser when storage is available, in the copy this
 * page holds (./own-copy.ts).
 */
export const prefs = $state(readPrefs());

type PrefKey = keyof typeof prefs;
const PREF_KEYS = Object.keys(DEFAULTS) as PrefKey[];

// When the reader set each preference, so that a signed-in reader's copies (this browser and
// the account, src/account/sync.svelte.ts) can keep the later choice per preference.
const TIMES = 'pref-times';

/**
 * Choices the browser would not store (its storage is full or blocked), kept for as long as the
 * page is open, so that a signed-in reader's account still gets them.
 */
let unstored: Partial<Record<PrefKey, { value: unknown; at: string }>> = {};

function storePref(key: PrefKey, value: unknown, at: string): void {
  const stored = writeJson(copyKey(key), value);
  if (writeJson(copyKey(TIMES), { ...readTimes(), [key]: at }) && stored) delete unstored[key];
  else unstored[key] = { value, at };
}

/** Whether every preference is stored in the copy this page holds. */
export const prefsAreStored = (): boolean => Object.keys(unstored).length === 0;

const readTimes = (): Record<string, unknown> => {
  const t = readJson<unknown>(copyKey(TIMES), {});
  return t && typeof t === 'object' && !Array.isArray(t) ? (t as Record<string, unknown>) : {};
};

const changes = listeners();
const applied = listeners();

/** Called after the reader changes a preference here. Returns an unsubscribe. */
export const onPrefChange = changes.add;

/** Called after preferences from the account were applied (an open page may follow them). */
export const onPrefsApplied = applied.add;

export function setPref<K extends PrefKey>(key: K, value: (typeof prefs)[K]): void {
  prefs[key] = value;
  storePref(key, value, now());
  changes.emit();
}

/**
 * The preferences stored in this browser, each with when it was set: `at` is null for one stored
 * before times were kept. Preferences never set here are left out. Values are as stored
 * (unchecked).
 */
export function storedPrefs(): Partial<Record<PrefKey, { value: unknown; at: string | null }>> {
  const times = readTimes();
  const out: Partial<Record<PrefKey, { value: unknown; at: string | null }>> = {};
  for (const key of PREF_KEYS) {
    const kept = unstored[key];
    if (kept) {
      out[key] = kept;
      continue;
    }
    const value = readJson<unknown>(copyKey(key), undefined);
    if (value === undefined) continue;
    const at = times[key];
    out[key] = { value, at: typeof at === 'string' ? at : null };
  }
  return out;
}

/** Take preferences from the account, or from nobody's copy: shown at once and stored here with their times. */
export function applyPrefs(given: Partial<Record<PrefKey, { value: unknown; at: string }>>): void {
  for (const key of PREF_KEYS) {
    const p = given[key];
    if (!p) continue;
    (prefs as Record<PrefKey, unknown>)[key] = p.value;
    storePref(key, p.value, p.at);
  }
  applied.emit();
}

/**
 * The page holds another copy now (./own-copy.ts): show that one. The tab open on the page
 * stays open unless they have chosen one; it is not stored as their choice.
 */
export function showPrefsOfCopy(): void {
  unstored = {};
  const tab = readJson<Tab>(copyKey('tab'), prefs.tab);
  Object.assign(prefs, readPrefs(), { tab });
  applied.emit();
}

/**
 * Show the copy this page holds as it is stored now, with what could not be stored. The tab open
 * on the page stays open.
 */
export function showPrefsAgain(): void {
  const next: Record<string, unknown> = { ...readPrefs(), tab: prefs.tab };
  for (const [key, kept] of Object.entries(unstored)) next[key] = kept.value;
  if (PREF_KEYS.every((key) => next[key] === prefs[key])) return;
  Object.assign(prefs, next);
  applied.emit();
}

export interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

export const notices = $state<Notice[]>([]);
let nextNotice = 1;

/** Five seconds, or for a text too long to read in that, about 15 characters a second. */
const showFor = (text: string): number => (text.length > 160 ? text.length * 65 : 5000);

export function notify(text: string, tone: Notice['tone'] = 'info'): void {
  const id = nextNotice++;
  notices.push({ id, text, tone });
  setTimeout(() => {
    const i = notices.findIndex((n) => n.id === id);
    if (i >= 0) notices.splice(i, 1);
  }, showFor(text));
}

export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
