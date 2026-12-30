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
 * What the user typed into a search prompt.
 *
 * Only free text exists today. Direct lookups (a MusicBrainz ID, a Discogs
 * URL or ID) are meant to become new variants here, so both prompts can
 * offer "open this release directly" without changing their search code.
 */
export type SearchInput = { kind: 'text'; text: string };

export function parseInput(raw: string): SearchInput {
  return { kind: 'text', text: raw.trim() };
}
