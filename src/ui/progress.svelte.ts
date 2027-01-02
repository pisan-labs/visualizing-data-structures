import { listeners } from '../engine/listeners';
import { readJson, writeJson } from '../engine/storage';
import {
  emptyProgress,
  mergeProgress,
  now,
  parseProgress,
  PROGRESS_KEY,
  resetProgress,
  type Progress,
} from '../progress/progress';
import { copyKey } from './own-copy';

export { now };

const stored = (): Progress => parseProgress(readJson<unknown>(copyKey(PROGRESS_KEY), null));

/**
 * The reader's progress (src/progress/progress.ts), shared by the pages and the catalog. Each
 * change merges in what another tab may have stored meanwhile before it writes, and a change in
 * another tab shows here at once.
 */
class ProgressStore {
  current = $state.raw<Progress>(typeof localStorage === 'undefined' ? emptyProgress() : stored());
  private changes = listeners();
  /** Whether the browser stored the last change (false: its storage is full or blocked). */
  isStored = true;

  private keep(next: Progress): void {
    this.current = next;
    this.isStored = writeJson(copyKey(PROGRESS_KEY), next);
  }

  /**
   * What the copy this page holds has in storage, which another tab may have given to an account
   * and emptied; what could not be stored is known to this page only.
   */
  get inStorage(): Progress {
    return this.isStored ? stored() : mergeProgress(this.current, stored());
  }

  /** Called after the reader's own changes here (the account sync writes them back). */
  onChange(listener: () => void): () => void {
    return this.changes.add(listener);
  }

  update(change: (p: Progress) => Progress): void {
    const next = change(mergeProgress(this.current, stored()));
    this.keep(next);
    this.changes.emit();
  }

  /** "Reset my progress": empty here, and a reset time that empties other copies when merged. */
  reset(): void {
    const next = resetProgress(now());
    this.keep(next);
    this.changes.emit();
  }

  /** Merge in another copy (the account's). Not a change of the reader's, so nobody is told. */
  mergeIn(other: Progress): void {
    const next = mergeProgress(mergeProgress(this.current, stored()), other);
    this.keep(next);
  }

  /** The page holds another copy now (./own-copy.ts): show that one, and only that. */
  showCopy(): void {
    this.isStored = true;
    this.current = stored();
  }

  /**
   * The same copy, read again after a time in which this page heard nothing. Everything done here
   * is in storage, except what could not be stored, so nothing else of what was shown stays.
   */
  showCopyAgain(): void {
    this.current = this.inStorage;
  }

  /**
   * Another tab wrote: take its changes. When it removed the progress (nobody's joined somebody's
   * account, or the data was deleted), it is gone here too, or the next change would bring it back.
   */
  reload(): void {
    const gone = readJson<unknown>(copyKey(PROGRESS_KEY), null) === null;
    this.current = gone && this.isStored ? emptyProgress() : mergeProgress(this.current, stored());
  }
}

export const progress = new ProgressStore();

if (typeof addEventListener === 'function') {
  addEventListener('storage', (e) => {
    if (e.key === null || e.key === `stepwise:${copyKey(PROGRESS_KEY)}`) progress.reload();
  });
}
