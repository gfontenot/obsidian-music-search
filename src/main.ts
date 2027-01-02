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

import { Notice, Plugin, TFile, TFolder, normalizePath, requestUrl } from 'obsidian';
import { MusicSearchSettings, DEFAULT_SETTINGS, MusicSearchSettingTab } from './settings/settings';
import { ArtistSuggestModal } from './views/artist_suggest_modal';
import { ReleaseSuggestModal, LoadingProgressModal } from './views/release_suggest_modal';
import { DuplicateNoteModal, DuplicateResult } from './views/duplicate_note_modal';
import { getReleaseDetails, getEditions, releaseGroupThumbUrl } from './api/musicbrainz';
import { Edition, Release } from './models/release.model';
import { EditionSuggestModal } from './views/edition_suggest_modal';
import { DEFAULT_NOTE_TEMPLATE, replaceVariables, getTemplateContents, makeFileName } from './utils/template';
import { errorMessage } from './utils/errors';
import {
  LEGACY_KEYS, LegacySettings, MigrationPlan,
  extractLegacySettings, hasLegacyCustomisations, planMigration,
} from './utils/migration';
import { MigrationChoice, MigrationModal } from './views/migration_modal';
import { DEFAULT_TEMPLATE_PATH, TemplatePathModal } from './views/template_path_modal';

export default class MusicSearchPlugin extends Plugin {
  settings!: MusicSearchSettings;
  // Old settings that haven't been migrated yet. null once migration is done.
  legacy: LegacySettings | null = null;

  async onload() {
    await this.loadSettings();

    // Ribbon icon
    this.addRibbonIcon('music', 'Create new music release note', () => {
      this.createNewReleaseNote();
    });

    // Command palette
    this.addCommand({
      id: 'search-music-release',
      name: 'Search music release',
      callback: () => this.createNewReleaseNote(),
    });

    this.addCommand({
      id: 'create-template-file',
      name: 'Create note template file',
      callback: () => { void this.createTemplateFromDefault(); },
    });

    // Settings tab
    this.addSettingTab(new MusicSearchSettingTab(this.app, this));

  }

  onunload() {}

  loadData(): Promise<Record<string, unknown> | null> {
    return super.loadData() as Promise<Record<string, unknown> | null>;
  }

  async loadSettings() {
    const data = { ...(await this.loadData() ?? {}) };
    this.legacy = extractLegacySettings(data);
    for (const key of LEGACY_KEYS) delete data[key];
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data as Partial<MusicSearchSettings>);

    // Before templates, a template file path was ignored unless template-file
    // mode was chosen. Now any path is used, so clear a leftover one to keep
    // these users on the default template.
    if (this.legacy && this.legacy.templateMode !== 'template-file') {
      this.settings.templateFile = '';
    }

    // Old settings that never changed any note can be dropped without asking.
    if (this.legacy && !hasLegacyCustomisations(this.legacy)) {
      this.legacy = null;
      await this.saveSettings();
    }
  }

  async saveSettings() {
    // Keep unmigrated old settings on disk until the user migrates or discards them.
    await this.saveData(this.legacy ? { ...this.settings, ...this.legacy } : this.settings);
  }

  private async finishMigration() {
    this.legacy = null;
    await this.saveSettings();
  }

  // Runs before anything that depends on the template. Returns false if the
  // user cancelled, in which case the caller should stop.
  async ensureMigrated(): Promise<boolean> {
    const plan = await this.pendingMigration();
    return plan ? this.promptMigration(plan) : true;
  }

  // The migration the user still needs to decide on, or null if there isn't
  // one. Old settings that don't affect any note are removed silently.
  async pendingMigration(): Promise<MigrationPlan | null> {
    if (!this.legacy) return null;
    const plan = await planMigration(this.app, this.legacy, this.settings.templateFile);
    if (plan.kind === 'none') {
      await this.finishMigration();
      return null;
    }
    return plan;
  }

  private async promptMigration(plan: MigrationPlan): Promise<boolean> {
    const legacy = this.legacy;
    if (!legacy) return true;
    if (plan.kind === 'none') {
      await this.finishMigration();
      return true;
    }

    const choice = await new Promise<MigrationChoice>(resolve => {
      new MigrationModal(this.app, legacy, plan, resolve).open();
    });
    if (choice === 'cancel') return false;
    if (choice === 'discard') {
      await this.finishMigration();
      new Notice('Old settings discarded.');
      return true;
    }
    return this.applyMigration(plan);
  }

  private async applyMigration(plan: MigrationPlan): Promise<boolean> {
    switch (plan.kind) {
      case 'none':
        await this.finishMigration();
        new Notice('Nothing to migrate. Old settings removed.');
        return true;
      case 'update-template':
        try {
          await this.app.vault.modify(plan.file, plan.content);
        } catch (err) {
          new Notice(`Failed to update template: ${errorMessage(err)}`);
          return false;
        }
        await this.finishMigration();
        new Notice(`Moved your old settings into ${plan.file.path}`);
        return true;
      case 'create-template': {
        const path = await this.writeTemplateFile(plan.content);
        if (!path) return false;
        await this.finishMigration();
        new Notice(`Moved your old settings into ${path}`);
        return true;
      }
    }
  }

  // Migrate or discard from the settings tab, without the prompt.
  async migrateFromSettings(choice: 'migrate' | 'discard') {
    if (!this.legacy) return;
    if (choice === 'discard') {
      await this.finishMigration();
      new Notice('Old settings discarded.');
      return;
    }
    const plan = await planMigration(this.app, this.legacy, this.settings.templateFile);
    await this.applyMigration(plan);
  }

  // Asks for a path, writes `content` there, and makes it the note template.
  // Returns the path, or null if cancelled or the write failed.
  private async writeTemplateFile(content: string): Promise<string | null> {
    const path = await new Promise<string | null>(resolve => {
      new TemplatePathModal(this.app, DEFAULT_TEMPLATE_PATH, resolve).open();
    });
    if (!path) return null;

    try {
      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
      if (parent) await this.ensureFolderExists(parent);
      await this.app.vault.create(path, content);
    } catch (err) {
      new Notice(`Failed to create template: ${errorMessage(err)}`);
      return null;
    }

    this.settings.templateFile = path;
    await this.saveSettings();
    return path;
  }

  // Writes the default template to a file as a starting point for customising.
  async createTemplateFromDefault() {
    if (this.legacy) {
      const plan = await planMigration(this.app, this.legacy, this.settings.templateFile);
      // Migrating already creates a template, with the user's old settings in it.
      if (plan.kind === 'create-template') {
        await this.promptMigration(plan);
        return;
      }
      if (!(await this.promptMigration(plan))) return;
    }

    const path = await this.writeTemplateFile(DEFAULT_NOTE_TEMPLATE);
    if (path) new Notice(`Created template: ${path}`);
  }

  createNewReleaseNote() {
    void (async () => {
      if (await this.ensureMigrated()) this.openSearch();
    })();
  }

  private openSearch() {
    new ArtistSuggestModal(this.app, (choice) => {
      const artist = choice.kind === 'artist' ? choice.artist : undefined;

      new ReleaseSuggestModal(
        this.app,
        artist,
        (selected) => {
          const fetchAndCreate = (releaseId?: string, titleOverride?: string) => {
            void (async () => {
              const loading = new LoadingProgressModal(this.app, 'Fetching release details…');
              loading.open();
              try {
                let release = await getReleaseDetails(selected.mbid, selected.coverUrl, releaseId);
                if (titleOverride && titleOverride !== release.title) {
                  release = { ...release, title: titleOverride };
                }
                await this.createNote(release);
              } catch (err) {
                new Notice(`Failed to fetch release details: ${errorMessage(err)}`);
              } finally {
                loading.close();
              }
            })();
          };

          if (this.settings.editionSelection) {
            void (async () => {
              const subLoading = new LoadingProgressModal(this.app, 'Fetching editions…');
              subLoading.open();
              let editions: Edition[];
              try {
                editions = await getEditions(selected.mbid, releaseGroupThumbUrl(selected.mbid));
              } catch (err) {
                new Notice(`Failed to fetch editions: ${errorMessage(err)}`);
                return;
              } finally {
                subLoading.close();
              }

              if (editions.length > 1) {
                new EditionSuggestModal(this.app, editions, (chosen) => {
                  fetchAndCreate(chosen.mbid, chosen.title);
                }, this.settings.showCoverInSearch).open();
              } else if (editions.length === 1) {
                fetchAndCreate(editions[0].mbid, editions[0].title);
              } else {
                fetchAndCreate();
              }
            })();
          } else {
            fetchAndCreate();
          }
        },
        this.settings.showCoverInSearch,
      ).open();
    }).open();
  }

  // The template file if one is set and usable, otherwise the default.
  async resolveTemplate(): Promise<string> {
    const path = this.settings.templateFile;
    if (!path) return DEFAULT_NOTE_TEMPLATE;

    const content = await getTemplateContents(this.app, path);
    if (content === null) {
      new Notice(`Template file not found: ${path}. Using default template.`);
      return DEFAULT_NOTE_TEMPLATE;
    }
    if (!content.trim()) {
      new Notice(`Template file is empty: ${path}. Using default template.`);
      return DEFAULT_NOTE_TEMPLATE;
    }
    return content;
  }

  async createNote(release: Release) {
    const templateContent = await this.resolveTemplate();

    let fileName = makeFileName(this.settings.fileNameTemplate, release);

    // Download cover art locally if a folder is configured
    let releaseForNote = release;
    if (this.settings.artFolder && release.coverUrl) {
      const localPath = await this.downloadCoverArt(release, fileName);
      if (localPath) {
        releaseForNote = { ...release, coverUrl: localPath };
      }
    }

    // Determine folder
    const folder = this.settings.folder
      ? normalizePath(this.settings.folder)
      : '';

    // Ensure folder exists
    if (folder) {
      await this.ensureFolderExists(folder);
    }

    let filePath = normalizePath(
      folder ? `${folder}/${fileName}.md` : `${fileName}.md`
    );

    const render = (rel: Release, notePath: string) => replaceVariables(
      templateContent, rel, this.coverLinktext(rel.coverUrl, notePath),
    );
    let noteContent = render(releaseForNote, filePath);

    // Check if file already exists
    const existing = this.app.vault.getAbstractFileByPath(filePath);
    if (existing instanceof TFile) {
      const result = await new Promise<DuplicateResult>(resolve => {
        new DuplicateNoteModal(this.app, filePath, folder, resolve).open();
      });

      if (result.action === 'ignore') {
        if (this.settings.openNewNote) {
          await this.app.workspace.getLeaf(false).openFile(existing);
        }
        return;
      }

      if (result.action === 'replace') {
        await this.app.vault.modify(existing, noteContent);
        new Notice(`Replaced: ${fileName}`);
        if (this.settings.openNewNote) {
          await this.app.workspace.getLeaf(false).openFile(existing);
        }
        return;
      }

      // 'save-both': use user-chosen name, re-download art, regenerate content
      fileName = result.name;
      filePath = normalizePath(folder ? `${folder}/${fileName}.md` : `${fileName}.md`);

      if (this.settings.artFolder && release.coverUrl) {
        const localPath = await this.downloadCoverArt(release, fileName);
        const newRelease = localPath ? { ...release, coverUrl: localPath } : release;
        noteContent = render(newRelease, filePath);
      }
    }

    // Create the file
    try {
      const file = await this.app.vault.create(filePath, noteContent);
      new Notice(`Created: ${fileName}`);

      if (this.settings.openNewNote) {
        await this.app.workspace.getLeaf(false).openFile(file);
      }
    } catch (err) {
      new Notice(`Failed to create note: ${errorMessage(err)}`);
    }
  }

  // How a note at notePath should refer to local cover art in a wikilink:
  // the bare file name when it's unique in the vault, else the full path.
  // Undefined for remote or missing art.
  private coverLinktext(coverPath: string, notePath: string): string | undefined {
    if (!coverPath || /^https?:\/\//.test(coverPath)) return undefined;
    const file = this.app.vault.getAbstractFileByPath(coverPath);
    if (!(file instanceof TFile)) return undefined;
    return this.app.metadataCache.fileToLinktext(file, notePath);
  }

  async downloadCoverArt(release: Release, fileName: string): Promise<string | null> {
    try {
      const folder = normalizePath(this.settings.artFolder);
      await this.ensureFolderExists(folder);

      const ext = release.coverUrl.match(/\.(jpe?g|png|gif|webp)(\?|$)/i)?.[1] ?? 'jpg';
      const filePath = normalizePath(`${folder}/${fileName}.${ext}`);

      // Reuse existing file if already downloaded
      const existing = this.app.vault.getAbstractFileByPath(filePath);
      if (existing instanceof TFile) return filePath;

      const response = await requestUrl({ url: release.coverUrl, throw: false });
      if (response.status < 200 || response.status >= 300) return null;
      await this.app.vault.createBinary(filePath, response.arrayBuffer);
      return filePath;
    } catch {
      return null;
    }
  }

  async ensureFolderExists(folderPath: string) {
    const parts = folderPath.split('/');
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (!existing) {
        await this.app.vault.createFolder(current);
      } else if (!(existing instanceof TFolder)) {
        throw new Error(`${current} exists but is not a folder`);
      }
    }
  }
}
