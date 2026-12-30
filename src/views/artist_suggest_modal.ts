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

import { App, Notice, SuggestModal } from 'obsidian';
import { searchArtists } from '../api/musicbrainz';
import { Artist } from '../models/release.model';
import { createDebouncedSearch } from '../utils/debounced_search';
import { errorMessage } from '../utils/errors';
import { parseInput } from '../utils/input';

/** An artist result, or the "don't filter by artist" choice. */
export type ArtistChoice = { kind: 'any' } | { kind: 'artist'; artist: Artist };

const SEARCH_DELAY_MS = 350;

/** Step 1 of a search: pick an artist (or any artist) with live MusicBrainz results. */
export class ArtistSuggestModal extends SuggestModal<ArtistChoice> {
  private onChoose: (choice: ArtistChoice) => void;
  private search = createDebouncedSearch(searchArtists, SEARCH_DELAY_MS);

  constructor(app: App, onChoose: (choice: ArtistChoice) => void) {
    super(app);
    this.onChoose = onChoose;
    this.setPlaceholder('Artist…');
    this.setInstructions([
      { command: '↵', purpose: 'choose artist' },
      { command: 'esc', purpose: 'cancel' },
    ]);
    this.inputEl.enterKeyHint = 'next';
  }

  async getSuggestions(query: string): Promise<ArtistChoice[]> {
    const input = parseInput(query);
    const any: ArtistChoice = { kind: 'any' };
    if (!input.text) return [any];

    try {
      const artists = await this.search(input.text);
      return [...artists.map((artist): ArtistChoice => ({ kind: 'artist', artist })), any];
    } catch (err) {
      new Notice(`Artist search failed: ${errorMessage(err)}`);
      return [any];
    }
  }

  renderSuggestion(choice: ArtistChoice, el: HTMLElement) {
    if (choice.kind === 'any') {
      el.createDiv({ cls: 'music-search-title', text: 'Any artist' });
      el.createDiv({ cls: 'music-search-meta', text: 'Search releases by title only' });
      return;
    }

    const { artist } = choice;
    el.createDiv({ cls: 'music-search-title', text: artist.name });
    const meta = [artist.disambiguation, artist.type, artist.country, artist.beginYear]
      .filter(Boolean)
      .join(' · ');
    if (meta) el.createDiv({ cls: 'music-search-meta', text: meta });
  }

  onChooseSuggestion(choice: ArtistChoice): void {
    this.onChoose(choice);
  }
}
