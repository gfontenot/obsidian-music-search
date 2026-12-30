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

import { App, Modal, Notice, SuggestModal } from 'obsidian';
import { releaseGroupThumbUrl, searchReleases } from '../api/musicbrainz';
import { Artist, Release } from '../models/release.model';
import { createDebouncedSearch } from '../utils/debounced_search';
import { errorMessage } from '../utils/errors';
import { parseInput } from '../utils/input';

const SEARCH_DELAY_MS = 350;

/**
 * Step 2 of a search: live release search, scoped to an artist when one was
 * picked. With an artist and no text, lists that artist's releases.
 */
export class ReleaseSuggestModal extends SuggestModal<Release> {
  private artist?: Artist;
  private onChoose: (release: Release) => void;
  private showCovers: boolean;
  private search = createDebouncedSearch(
    (text: string, signal: AbortSignal) => searchReleases({ artistId: this.artist?.mbid, text }, signal),
    SEARCH_DELAY_MS,
  );
  private artistReleases?: Promise<Release[]>;

  constructor(app: App, artist: Artist | undefined, onChoose: (release: Release) => void, showCovers = true) {
    super(app);
    this.artist = artist;
    this.onChoose = onChoose;
    this.showCovers = showCovers;
    this.setPlaceholder(artist ? `Release by ${artist.name}…` : 'Release title…');
    this.setInstructions([
      { command: '↵', purpose: 'choose release' },
      { command: 'esc', purpose: 'cancel' },
    ]);
    this.inputEl.enterKeyHint = 'search';
    this.emptyStateText = artist ? 'No releases found.' : 'Type a release title.';
  }

  async getSuggestions(query: string): Promise<Release[]> {
    const input = parseInput(query);
    try {
      if (!input.text) {
        if (!this.artist) return [];
        // The artist's full list doesn't change while the prompt is open.
        this.artistReleases ??= searchReleases({ artistId: this.artist.mbid, text: '' });
        return await this.artistReleases;
      }
      return await this.search(input.text);
    } catch (err) {
      this.artistReleases = undefined;
      new Notice(`Release search failed: ${errorMessage(err)}`);
      return [];
    }
  }

  renderSuggestion(release: Release, el: HTMLElement) {
    el.addClass('music-search-suggestion');
    const wrapper = el.createDiv({ cls: 'music-search-suggestion-wrapper' });

    if (this.showCovers) {
      const imgWrapper = wrapper.createDiv({ cls: 'music-search-cover' });
      const img = imgWrapper.createEl('img');
      img.loading = 'lazy';
      img.alt = release.title;
      img.addEventListener('error', () => {
        // No cover in the Cover Art Archive: swap in the placeholder.
        imgWrapper.empty();
        imgWrapper.className = 'music-search-cover-placeholder';
        imgWrapper.setText('🎵');
      });
      img.src = releaseGroupThumbUrl(release.mbid);
    }

    const info = wrapper.createDiv({ cls: 'music-search-info' });
    info.createDiv({ cls: 'music-search-title', text: `${release.artist} – ${release.title}` });

    const metaParts: string[] = [];
    if (release.year) metaParts.push(release.year);
    if (release.releaseType) metaParts.push(release.releaseType);
    if (release.genres.length > 0) metaParts.push(release.genres.slice(0, 2).join(', '));
    if (release.disambiguation) metaParts.push(`(${release.disambiguation})`);
    info.createDiv({ cls: 'music-search-meta', text: metaParts.join(' · ') });
  }

  onChooseSuggestion(release: Release): void {
    this.onChoose(release);
  }
}

export class LoadingProgressModal extends Modal {
  constructor(app: App, private message: string) {
    super(app);
  }

  onOpen() {
    this.contentEl.empty();
    this.contentEl.createEl('p', { text: this.message, cls: 'music-search-loading-message' });
  }

  onClose() {
    this.contentEl.empty();
  }
}
