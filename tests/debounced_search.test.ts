// obsidian-music-search
// Copyright (C) 2026 Gordon Fontenot
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <http://www.gnu.org/licenses/>.

import { createDebouncedSearch } from '../src/utils/debounced_search';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('createDebouncedSearch', () => {
  it('runs one search after typing pauses, using the latest query', async () => {
    const search = jest.fn((q: string) => Promise.resolve([q]));
    const debounced = createDebouncedSearch(search, 300);

    const p1 = debounced('o');
    const p2 = debounced('ok');
    const p3 = debounced('ok c');
    await jest.advanceTimersByTimeAsync(300);

    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0][0]).toBe('ok c');
    // Superseded callers get the newest results instead of hanging.
    await expect(Promise.all([p1, p2, p3])).resolves.toEqual([['ok c'], ['ok c'], ['ok c']]);
  });

  it('does not search before the delay elapses', async () => {
    const search = jest.fn(() => Promise.resolve([]));
    const debounced = createDebouncedSearch(search, 300);
    void debounced('x');
    await jest.advanceTimersByTimeAsync(299);
    expect(search).not.toHaveBeenCalled();
  });

  it('discards a slow response when newer input arrives meanwhile', async () => {
    let resolveSlow!: (v: string[]) => void;
    const search = jest.fn((q: string) =>
      q === 'slow' ? new Promise<string[]>(r => { resolveSlow = r; }) : Promise.resolve([q]));
    const debounced = createDebouncedSearch(search, 100);

    const pSlow = debounced('slow');
    await jest.advanceTimersByTimeAsync(100); // 'slow' request is in flight
    const pFast = debounced('fast');
    resolveSlow(['stale']);
    await jest.advanceTimersByTimeAsync(100);

    await expect(pFast).resolves.toEqual(['fast']);
    await expect(pSlow).resolves.toEqual(['fast']);
  });

  it('aborts the in-flight search when new input arrives', async () => {
    const signals: AbortSignal[] = [];
    const search = jest.fn((q: string, signal: AbortSignal) => {
      signals.push(signal);
      return q === 'first' ? new Promise<string[]>(() => {}) : Promise.resolve([q]);
    });
    const debounced = createDebouncedSearch(search, 100);

    void debounced('first');
    await jest.advanceTimersByTimeAsync(100);
    expect(signals[0].aborted).toBe(false);

    const p = debounced('second');
    expect(signals[0].aborted).toBe(true);
    await jest.advanceTimersByTimeAsync(100);
    await expect(p).resolves.toEqual(['second']);
  });

  it('rejects all waiting callers when the latest search fails', async () => {
    const debounced = createDebouncedSearch(() => Promise.reject(new Error('boom')), 100);
    const p1 = debounced('a');
    const p2 = debounced('b');
    const both = Promise.allSettled([p1, p2]);
    await jest.advanceTimersByTimeAsync(100);
    const results = await both;
    expect(results.every(r => r.status === 'rejected')).toBe(true);
  });
});
