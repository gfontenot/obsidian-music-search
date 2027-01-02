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

import { AbstractInputSuggest, App, PluginSettingTab, Setting, TFile, TFolder } from 'obsidian';
import type MusicSearchPlugin from '../main';
import { describePlan, renderLegacySummary } from '../views/migration_modal';

export interface MusicSearchSettings {
  folder: string;
  fileNameTemplate: string;
  templateFile: string;
  artFolder: string;
  openNewNote: boolean;
  showCoverInSearch: boolean;
  editionSelection: boolean;
}

export const DEFAULT_SETTINGS: MusicSearchSettings = {
  folder: '',
  fileNameTemplate: '{{artist}} - {{title}}',
  templateFile: '',
  artFolder: '',
  openNewNote: true,
  showCoverInSearch: true,
  editionSelection: true,
};

abstract class PathSuggest<T extends TFile | TFolder> extends AbstractInputSuggest<T> {
  constructor(
    app: App,
    inputEl: HTMLInputElement,
    private handleSelect: (value: string) => void,
  ) {
    super(app, inputEl);
  }

  abstract getSuggestions(query: string): T[];

  renderSuggestion(item: T, el: HTMLElement) {
    el.setText(item.path);
  }

  selectSuggestion(item: T) {
    this.setValue(item.path);
    this.handleSelect(item.path);
    this.close();
  }
}

class FolderSuggest extends PathSuggest<TFolder> {
  getSuggestions(query: string): TFolder[] {
    return this.app.vault.getAllFolders(false)
      .filter(f => f.path.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 50);
  }
}

class FileSuggest extends PathSuggest<TFile> {
  getSuggestions(query: string): TFile[] {
    return this.app.vault.getMarkdownFiles()
      .filter(f => f.path.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 50);
  }
}

export class MusicSearchSettingTab extends PluginSettingTab {
  plugin: MusicSearchPlugin;

  constructor(app: App, plugin: MusicSearchPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    // Note destination folder
    new Setting(containerEl)
      .setName('Note destination folder')
      .setDesc('Where to save new music notes. Leave empty for vault root.')
      .addText(text => {
        new FolderSuggest(this.app, text.inputEl, (value) => {
          this.plugin.settings.folder = value.trim();
          void this.plugin.saveSettings();
        });
        text
          .setPlaceholder('e.g. Music/Releases')
          .setValue(this.plugin.settings.folder)
          .onChange(async (value) => {
            this.plugin.settings.folder = value.trim();
            await this.plugin.saveSettings();
          });
      });

    // File name template
    new Setting(containerEl)
      .setName('Note file name template')
      .setDesc('Template for the note file name. Available: {{title}}, {{artist}}, {{artistMbid}}, {{year}}, {{date}}, {{releaseType}}, {{disambiguation}}, {{mbid}}, {{releaseGroupMbid}}, {{format}}, {{label}}, {{catalogNumber}}, {{country}}, {{barcode}}, {{status}}, {{DATE}}, and {{DATE:FORMAT}}. Characters that are not allowed in file names or links are removed.')
      .addText(text => text
        .setPlaceholder('{{artist}} - {{title}} ({{year}})')
        .setValue(this.plugin.settings.fileNameTemplate)
        .onChange(async (value) => {
          this.plugin.settings.fileNameTemplate = value;
          await this.plugin.saveSettings();
        }));

    // Open new note
    new Setting(containerEl)
      .setName('Open note after creation')
      .setDesc('Automatically open the newly created note.')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.openNewNote)
        .onChange(async (value) => {
          this.plugin.settings.openNewNote = value;
          await this.plugin.saveSettings();
        }));

    // Album art folder
    new Setting(containerEl)
      .setName('Album art folder')
      .setDesc('Folder to save downloaded cover art. When set, {{coverUrl}} resolves to the local vault path, and {{coverLink}} and {{coverEmbed}} link to the local file instead of a remote URL. Leave empty to keep remote URLs.')
      .addText(text => {
        new FolderSuggest(this.app, text.inputEl, (value) => {
          this.plugin.settings.artFolder = value.trim();
          void this.plugin.saveSettings();
        });
        text
          .setPlaceholder('e.g. Assets/Album Art')
          .setValue(this.plugin.settings.artFolder)
          .onChange(async (value) => {
            this.plugin.settings.artFolder = value.trim();
            await this.plugin.saveSettings();
          });
      });

    // Show cover art in search
    new Setting(containerEl)
      .setName('Show cover art in search results')
      .setDesc('Display album artwork next to search results. Requires fetching from Cover Art Archive.')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showCoverInSearch)
        .onChange(async (value) => {
          this.plugin.settings.showCoverInSearch = value;
          await this.plugin.saveSettings();
        }));

    // Edition selection
    new Setting(containerEl)
      .setName('Edition selection')
      .setDesc('Show a second picker after selecting a release, listing all individual editions (CD, vinyl, digital, etc.) so you can choose the exact version. Disable to always use the earliest official edition.')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.editionSelection)
        .onChange(async (value) => {
          this.plugin.settings.editionSelection = value;
          await this.plugin.saveSettings();
        }));

    // Note template
    new Setting(containerEl).setName('Note template').setHeading();

    // Filled in once we know whether there's a migration to decide on.
    void this.renderMigration(containerEl.createDiv());

    let createSetting: Setting | undefined;
    // Only offer to create a template when the user doesn't have one.
    const refreshCreateSetting = () => createSetting?.settingEl.toggle(!this.hasTemplateFile());

    new Setting(containerEl)
      .setName('Template file')
      .setDesc('Path to a template note in your vault. All available {{variables}} will be substituted. Leave empty to use the default template.')
      .addText(text => {
        new FileSuggest(this.app, text.inputEl, (value) => {
          this.plugin.settings.templateFile = value.trim();
          refreshCreateSetting();
          void this.plugin.saveSettings();
        });
        text
          .setPlaceholder('e.g. Templates/Music Release Template.md')
          .setValue(this.plugin.settings.templateFile)
          .onChange(async (value) => {
            this.plugin.settings.templateFile = value.trim();
            refreshCreateSetting();
            await this.plugin.saveSettings();
          });
      });

    createSetting = new Setting(containerEl)
      .setName('Create template file')
      .setDesc('Save the default template to a file in your vault as a starting point, and use it as your template.')
      .addButton(btn => btn
        .setButtonText('Create')
        .onClick(async () => {
          await this.plugin.createTemplateFromDefault();
          this.display();
        }));
    refreshCreateSetting();

    // Template variables reference
    new Setting(containerEl).setName('Available template variables').setHeading();
    containerEl.createEl('p', {
      text: 'Variables described as "Edition" come from the edition you pick, or from the earliest official edition when edition selection is off.',
      cls: 'setting-item-description',
    });

    const varTable = containerEl.createEl('table', { cls: 'music-search-var-table' });

    const headers = varTable.createEl('tr');
    ['Variable', 'YAML type', 'Description'].forEach(h => {
      headers.createEl('th', { text: h });
    });

    const variables: [string, string, string][] = [
      ['{{title}}', 'string', 'Album/release title'],
      ['{{artist}}', 'string', 'Artist name(s)'],
      ['{{artistLink}}', 'string', 'Artist name as a wikilink ("[[Radiohead]]")'],
      ['{{artistMbid}}', 'string', 'Artist MusicBrainz ID'],
      ['{{year}}', 'string', 'First release year (e.g. "1997")'],
      ['{{date}}', 'string', 'First release date (e.g. "1997-05-21")'],
      ['{{trackCount}}', 'number', 'Number of tracks'],
      ['{{trackList}}', 'string', 'Formatted tracklist (use in note body, not frontmatter)'],
      ['{{genres}}', 'string[]', 'Genres as a YAML list'],
      ['{{genresInline}}', 'string', 'Genres as a comma-separated string'],
      ['{{coverUrl}}', 'string', 'Cover art URL (or local vault path if art folder is set)'],
      ['{{coverLink}}', 'string', 'Cover art as a wikilink ("[[name.jpg]]", or the full path if the name is not unique) when the art folder is set, or the remote URL otherwise'],
      ['{{coverEmbed}}', 'string', 'Embedded cover art — ![[name.jpg]] for local files, ![](url) for remote. Use in the note body, not frontmatter.'],
      ['{{mbid}}', 'string', 'MusicBrainz release group ID'],
      ['{{releaseGroupMbid}}', 'string', 'MusicBrainz release group ID (alias for {{mbid}})'],
      ['{{mbUrl}}', 'string', 'MusicBrainz release group URL'],
      ['{{discogsUrl}}', 'string', 'Discogs master release URL'],
      ['{{wikipediaUrl}}', 'string', 'Wikipedia article URL'],
      ['{{releaseType}}', 'string', 'Release type (Album, Single, EP, etc.)'],
      ['{{disambiguation}}', 'string', 'Disambiguation comment'],
      ['{{format}}', 'string', 'Edition format, e.g. CD or 2× 12" Vinyl + CD'],
      ['{{label}}', 'string', 'Edition record label(s), comma-separated'],
      ['{{catalogNumber}}', 'string', 'Edition catalog number(s), comma-separated'],
      ['{{country}}', 'string', 'Edition release country code (e.g. "GB")'],
      ['{{barcode}}', 'string', 'Edition barcode'],
      ['{{status}}', 'string', 'Edition status (Official, Promotion, Bootleg, etc.)'],
      ['{{DATE}}', 'string', 'Current date (YYYY-MM-DD). Use {{DATE:FORMAT}} for custom format, e.g. {{DATE:YYYY/MM/DD}}'],
    ];

    for (const [variable, type, desc] of variables) {
      const row = varTable.createEl('tr');
      row.createEl('td', { text: variable, cls: 'music-search-var-table-variable' });
      row.createEl('td', { text: type, cls: 'music-search-var-table-type' });
      row.createEl('td', { text: desc });
    }

    // Default template description
    new Setting(containerEl).setName('Default template').setHeading();
    containerEl.createEl('p', {
      text: 'The default template generates a note with YAML frontmatter containing all available data and the full track list. It is used when no template file is set. To customise it, create a template file and edit it.',
    });
  }

  private hasTemplateFile(): boolean {
    const path = this.plugin.settings.templateFile;
    return !!path && this.app.vault.getAbstractFileByPath(path) instanceof TFile;
  }

  private async renderMigration(el: HTMLElement) {
    const plan = await this.plugin.pendingMigration();
    const legacy = this.plugin.legacy;
    if (!plan || !legacy) return;

    el.createEl('p', { text: describePlan(plan) });
    renderLegacySummary(el, legacy, plan);
    new Setting(el)
      .setName('Migrate old settings')
      .addButton(btn => btn
        .setButtonText('Discard')
        .setWarning()
        .onClick(async () => {
          await this.plugin.migrateFromSettings('discard');
          this.display();
        }))
      .addButton(btn => btn
        .setButtonText('Migrate')
        .setCta()
        .onClick(async () => {
          await this.plugin.migrateFromSettings('migrate');
          this.display();
        }));
  }
}
