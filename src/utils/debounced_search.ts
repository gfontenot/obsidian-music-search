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

/**
 * Wrap an async search so that rapid calls (one per keystroke) collapse into
 * a single request once typing pauses for `delayMs`.
 *
 * Every caller gets an answer: callers that were superseded by newer input
 * receive the newest query's results, so a suggest list never shows results
 * for text the user has already changed, and no promise is left hanging.
 */
export function createDebouncedSearch<T>(
  search: (query: string) => Promise<T[]>,
  delayMs: number,
): (query: string) => Promise<T[]> {
  let timer: number | undefined;
  let generation = 0;
  let waiters: Array<{ resolve: (v: T[]) => void; reject: (e: unknown) => void }> = [];

  return (query: string) => new Promise<T[]>((resolve, reject) => {
    waiters.push({ resolve, reject });
    if (timer !== undefined) activeWindow.clearTimeout(timer);
    const myGeneration = ++generation;

    timer = activeWindow.setTimeout(() => {
      timer = undefined;
      search(query).then(
        results => {
          if (myGeneration !== generation) return; // newer input is pending
          const batch = waiters;
          waiters = [];
          batch.forEach(w => w.resolve(results));
        },
        err => {
          if (myGeneration !== generation) return;
          const batch = waiters;
          waiters = [];
          batch.forEach(w => w.reject(err));
        },
      );
    }, delayMs);
  });
}
