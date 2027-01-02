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

import { App, Modal, Setting } from 'obsidian';
import { LegacySettings, MigrationPlan, legacyCustomFields, legacyTags } from '../utils/migration';

export type MigrationChoice = 'migrate' | 'discard' | 'cancel';

// Lists the old custom fields and tags in `el`, so the user can see what's
// being migrated now that the settings UI for them is gone.
export function renderLegacySummary(el: HTMLElement, legacy: LegacySettings) {
  const fields = legacyCustomFields(legacy);
  const tags = legacyTags(legacy);
  const list = el.createEl('ul');
  if (fields.length > 0) {
    const item = list.createEl('li', { text: 'Custom fields:' });
    const fieldList = item.createEl('ul');
    for (const f of fields) {
      fieldList.createEl('li').createEl('code', { text: `${f.name.trim()}: ${f.value}` });
    }
  }
  if (tags.length > 0) {
    list.createEl('li', { text: `Tags: ${tags.join(', ')}` });
  }
}

export function describePlan(plan: MigrationPlan): string {
  switch (plan.kind) {
    case 'create-template':
      return 'Custom fields and tags are now set in a template file. Migrating creates a template file that contains them, so your notes stay the same.';
    case 'update-template':
      return `The {{tags}} variable is being removed. Migrating replaces {{tags}} in "${plan.file.path}" with your tags, so your notes stay the same.`;
    case 'none':
      return 'Your old settings no longer affect your notes, so they can be removed.';
  }
}

export class MigrationModal extends Modal {
  private resolved = false;

  constructor(
    app: App,
    private legacy: LegacySettings,
    private plan: MigrationPlan,
    private onChoose: (choice: MigrationChoice) => void,
  ) {
    super(app);
  }

  private resolve(choice: MigrationChoice) {
    this.resolved = true;
    this.close();
    this.onChoose(choice);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.createEl('h2', { text: 'Migrate old settings' });
    contentEl.createEl('p', { text: describePlan(this.plan) });
    renderLegacySummary(contentEl, this.legacy);

    new Setting(contentEl)
      .addButton(btn => btn
        .setButtonText('Cancel')
        .onClick(() => this.resolve('cancel')))
      .addButton(btn => btn
        .setButtonText('Discard old settings')
        .setWarning()
        .onClick(() => this.resolve('discard')))
      .addButton(btn => btn
        .setButtonText('Migrate')
        .setCta()
        .onClick(() => this.resolve('migrate')));
  }

  onClose() {
    if (!this.resolved) {
      this.onChoose('cancel');
    }
    this.contentEl.empty();
  }
}
