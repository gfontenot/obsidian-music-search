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

import { App, Modal, Setting, TextComponent, normalizePath } from 'obsidian';

export const DEFAULT_TEMPLATE_PATH = 'Music Release Template.md';

// Turns user input into a vault path ending in .md, or null if it's blank.
export function normalizeTemplatePath(raw: string): string | null {
  const trimmed = raw.trim().replace(/^\/+/, '');
  if (!trimmed) return null;
  return normalizePath(/\.md$/i.test(trimmed) ? trimmed : `${trimmed}.md`);
}

// Asks where to write a new template file. Calls onChoose with the path, or
// null if cancelled. Refuses paths that already exist.
export class TemplatePathModal extends Modal {
  private resolved = false;

  constructor(
    app: App,
    private initialPath: string,
    private onChoose: (path: string | null) => void,
  ) {
    super(app);
  }

  private resolve(path: string | null) {
    this.resolved = true;
    this.close();
    this.onChoose(path);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.createEl('h2', { text: 'Create template file' });

    const errorEl = contentEl.createEl('p', { cls: 'mod-warning' });
    errorEl.hide();

    let pathInput: TextComponent;

    new Setting(contentEl)
      .setName('File path')
      .setDesc('Where to save the template in your vault. Existing files are never overwritten.')
      .addText(text => {
        pathInput = text;
        text
          .setValue(this.initialPath)
          .setPlaceholder(DEFAULT_TEMPLATE_PATH);
        text.inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
          if (e.key === 'Enter') this.trySubmit(pathInput.getValue(), errorEl);
        });
        activeWindow.setTimeout(() => text.inputEl.focus(), 50);
      });

    new Setting(contentEl)
      .addButton(btn => btn
        .setButtonText('Cancel')
        .onClick(() => this.resolve(null)))
      .addButton(btn => btn
        .setButtonText('Create')
        .setCta()
        .onClick(() => this.trySubmit(pathInput.getValue(), errorEl)));
  }

  private trySubmit(raw: string, errorEl: HTMLElement) {
    const path = normalizeTemplatePath(raw);
    if (!path) {
      errorEl.setText('Please enter a file path.');
      errorEl.show();
      return;
    }
    if (this.app.vault.getAbstractFileByPath(path)) {
      errorEl.setText(`"${path}" already exists. Please choose a different path.`);
      errorEl.show();
      return;
    }
    this.resolve(path);
  }

  onClose() {
    if (!this.resolved) {
      this.onChoose(null);
    }
    this.contentEl.empty();
  }
}
