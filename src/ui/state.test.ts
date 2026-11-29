import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followStoredPref, onPrefChange, prefs, setPref } from './state.svelte';

/** A Storage that lives in memory (Node has no localStorage). */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('followStoredPref (another tab changed a preference)', () => {
  it('shows what the other tab stored, without storing it again or counting it as a change', () => {
    setPref('theme', 'contrast');
    const times = localStorage.getItem('stepwise:pref-times');
    // The other tab turned high contrast off, back to the device.
    localStorage.setItem('stepwise:theme', '"auto"');
    const changed = vi.fn();
    const off = onPrefChange(changed);
    followStoredPref('theme');
    off();
    expect(prefs.theme).toBe('auto');
    expect(changed).not.toHaveBeenCalled();
    expect(localStorage.getItem('stepwise:theme')).toBe('"auto"');
    expect(localStorage.getItem('stepwise:pref-times')).toBe(times);
  });

  it('falls back to the default when the other tab cleared it', () => {
    setPref('theme', 'dark');
    localStorage.clear();
    followStoredPref('theme');
    expect(prefs.theme).toBe('auto');
    expect(localStorage.length).toBe(0);
  });
});
