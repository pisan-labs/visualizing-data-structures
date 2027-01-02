import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Timeline } from '../../engine/timeline';
import type { OpCall } from '../../engine/types';
import { LAPTOP_STAGE, PHONE_STAGE } from '../../render/stage';
import { smallestText } from '../../render/text-size';
import { cuckooHashing } from '.';
import { h, keysOf, type CuckooExtra, type CuckooSettings, type CuckooState } from './model';

type T = Timeline<CuckooState, CuckooSettings, CuckooExtra>;
const run = (calls: OpCall[], m = 11): T => new Timeline(cuckooHashing, { m }, 1, calls);

const isPrime = (n: number) => {
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return n >= 2;
};

/**
 * Cuckoo hashing written separately. It finds a cycle the slow, sure way: the walk is
 * deterministic, so it loops forever exactly when a whole configuration (tables, key in hand,
 * table it is headed for) comes back. The model uses the "homeless a third time" rule instead.
 *
 * Where a rehash puts the keys depends on the order they go back in. That order is part of the
 * algorithm shown (the code tabs have it too): the tables as they stand when the starting key is
 * homeless for the third time, T1 then T2, and that key last. So the walk notes that order on its
 * way round, but only a repeated configuration decides that there is a cycle, and the two must agree.
 */
class Reference {
  t: (number | null)[][];
  constructor(public m: number) {
    this.t = [Array(m).fill(null), Array(m).fill(null)];
  }
  slot(i: number, k: number) {
    return i === 0 ? k % this.m : Math.floor(k / this.m) % this.m;
  }
  /** null when every key settles; for an endless walk, the keys in the order to put them back. */
  walk(k: number): number[] | null {
    const seen = new Set<string>();
    let x = k;
    let i = 0;
    let homeless = 0;
    let order: number[] | null = null;
    for (;;) {
      if (x === k && ++homeless === 3)
        order = [...this.t[0]!, ...this.t[1]!, k].filter((y): y is number => y !== null);
      const sig = `${x}|${i}|${this.t[0]!.join(',')}|${this.t[1]!.join(',')}`;
      if (seen.has(sig)) {
        expect(order, `cycle, but ${k} was not homeless three times`).not.toBeNull();
        return order;
      }
      seen.add(sig);
      const j = this.slot(i, x);
      const old = this.t[i]![j]!;
      this.t[i]![j] = x;
      if (old === null) {
        expect(order, `no cycle, but ${k} was homeless three times`).toBeNull();
        return null;
      }
      x = old;
      i = 1 - i;
    }
  }
  insert(k: number) {
    if (this.t[0]![this.slot(0, k)] === k || this.t[1]![this.slot(1, k)] === k) return;
    const order = this.walk(k);
    if (order) this.rehash(order);
  }
  rehash(keys: number[]) {
    for (;;) {
      let m = this.m + 1;
      while (!isPrime(m)) m++;
      this.m = m;
      this.t = [Array(m).fill(null), Array(m).fill(null)];
      if (keys.every((x) => this.walk(x) === null)) return;
    }
  }
  keys() {
    return [...this.t[0]!, ...this.t[1]!].filter((x) => x !== null).sort((a, b) => a! - b!);
  }
}

describe('cuckoo hashing', () => {
  it('kicks keys out by identity and counts the kicks', () => {
    const t = run([61, 4, 26, 125, 37].map((k): OpCall => ['insert', k]));
    const last = t.entries.at(-1)!;
    expect(last.steps.at(-1)!.vars!.kicks).toBe(3);
    expect(last.steps.at(-1)!.say).toContain('37 settles there');
    // 4 moved from T2[0] back to T1[4] with its uid.
    const four = t.entries[1]!.end.t[0][4]!;
    expect(t.endState().t[0][4]!.uid).toBe(four.uid);
  });

  it('starts every step of a search or delete, hit or miss, with the operation', () => {
    const t = run([
      ['insert', 61],
      ['insert', 4],
      ['search', 61],
      ['search', 99],
      ['delete', 99],
      ['delete', 4],
    ]);
    for (const e of t.entries.slice(2)) {
      const call = `${e.call[0]}(${e.call[1]}): `;
      for (const st of e.steps) expect(st.say.startsWith(call)).toBe(true);
    }
    expect(t.entries[3]!.steps.at(-1)!.say).toMatch(/^search\(99\): .* not in the table/);
  });

  it('detects a cycle and rehashes into bigger tables', () => {
    const t = run([5, 126, 247].map((k): OpCall => ['insert', k]));
    const end = t.endState();
    expect(end.m).toBe(13);
    expect(end.rehashes).toBe(1);
    expect(keysOf(end).sort((a, b) => a - b)).toEqual([5, 126, 247]);
    expect(t.entries[2]!.steps.some((s) => s.say.includes('homeless for the third time'))).toBe(
      true,
    );
  });

  it('puts the keys back in the order the tables hold them when the cycle is found', () => {
    // Worked out by hand. With m = 6, before 51 arrives:
    //   T1[2] = 248, T1[3] = 39; T2[0] = 219, T2[2] = 50, T2[5] = 176.
    // 51 is homeless for the third time after 8 kicks, and by then the walk has left
    //   T1[2] = 176, T1[3] = 219; T2[0] = 39, T2[2] = 50, T2[5] = 248.
    // So the rehash with m = 7 inserts 176, 219, 39, 50, 248, 51. There 50 kicks 176 out of T1[1]
    // to T2[4], and 51 kicks 219 out of T1[2] to T2[3]. Starting from the tables before the walk
    // instead (248, 39, 219, 50, 176, 51) would leave 176 in T1[1] and 50 in T2[0].
    const keys = [248, 219, 176, 50, 39, 51];
    const before = [
      [null, null, 248, 39, null, null],
      [219, null, 50, null, null, 176],
    ];
    const after = [
      [null, 50, 51, 248, 39, null, null],
      [null, null, null, 219, 176, null, null],
    ];
    const t = run(
      keys.map((k): OpCall => ['insert', k]),
      6,
    );
    const model = (i: number) => t.entries[i]!.end.t.map((r) => r.map((c) => c?.key ?? null));
    const ref = new Reference(6);
    keys.slice(0, 5).forEach((k) => ref.insert(k));
    expect(model(4)).toEqual(before);
    expect(ref.t).toEqual(before);
    ref.insert(51);
    expect(model(5)).toEqual(after);
    expect(ref.t).toEqual(after);
    expect(t.entries[5]!.steps.at(-1)!.vars!.rehashes).toBe(1);
  });

  it('matches a reference with full cycle detection, and every key sits in one of its nests', () => {
    const key = fc.integer({ min: 0, max: 300 });
    const call: fc.Arbitrary<OpCall> = fc.oneof(
      { weight: 6, arbitrary: key.map((k) => ['insert', k] as OpCall) },
      { weight: 2, arbitrary: key.map((k) => ['search', k] as OpCall) },
      { weight: 2, arbitrary: key.map((k) => ['delete', k] as OpCall) },
      { weight: 1, arbitrary: fc.constantFrom<OpCall>(['clear'], ['insert', 'x']) },
    );
    fc.assert(
      fc.property(
        fc.integer({ min: 5, max: 13 }),
        fc.array(call, { maxLength: 30 }),
        (m, calls) => {
          const t = run(calls, m);
          const ref = new Reference(m);
          calls.forEach(([op, k], i) => {
            const last = t.entries[i]!.steps.at(-1)!;
            if (op === 'clear') ref.t = [Array(ref.m).fill(null), Array(ref.m).fill(null)];
            else if (typeof k !== 'number') return;
            else if (op === 'insert') ref.insert(k);
            else if (op === 'search') {
              const where =
                ref.t[0]![ref.slot(0, k)] === k ? 1 : ref.t[1]![ref.slot(1, k)] === k ? 2 : 0;
              expect(last.vars!.found ? last.vars!.probes : 0).toBe(where);
            } else {
              for (const s of [0, 1])
                if (ref.t[s]![ref.slot(s, k)] === k) ref.t[s]![ref.slot(s, k)] = null;
            }
            const end = t.entries[i]!.end;
            expect(end.m).toBe(ref.m);
            expect(end.t.map((r) => r.map((c) => c?.key ?? null))).toEqual(ref.t);
          });
          for (let i = 0; i < t.length; i++) {
            const s = t.at(i).step.state;
            const uids: number[] = [];
            for (const side of [0, 1] as const)
              s.t[side].forEach((c, j) => {
                if (!c) return;
                uids.push(c.uid);
                expect(h(side, c.key, s.m)).toBe(j);
              });
            expect(new Set(uids).size).toBe(uids.length);
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it('keeps its text readable on a laptop and a phone', () => {
    expect(smallestText(cuckooHashing, LAPTOP_STAGE).px).toBeGreaterThanOrEqual(11);
    expect(smallestText(cuckooHashing, PHONE_STAGE).px).toBeGreaterThanOrEqual(9);
  });
});
