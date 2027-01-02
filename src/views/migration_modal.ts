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

// Lists the old settings that the plan moves, so the user can see what's
// being migrated now that the settings UI for them is gone.
export function renderLegacySummary(el: HTMLElement, legacy: LegacySettings, plan: MigrationPlan) {
  // Custom fields were never applied to a user's own template.
  const fields = plan.kind === 'create-template' ? legacyCustomFields(legacy) : [];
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
  if (legacy.wikiLinkArtist) {
    list.createEl('li', { text: 'Link artist name: on. {{artist}} becomes {{artistLink}}.' });
  }
}

export function describePlan(plan: MigrationPlan): string {
  switch (plan.kind) {
    case 'create-template':
      return 'These settings are now set in a template file instead. Migrating creates a template file that contains them, so your notes stay the same.';
    case 'update-template':
      return `These settings are now set in your template instead. Migrating updates "${plan.file.path}" to include them, so your notes stay the same.`;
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
    renderLegacySummary(contentEl, this.legacy, this.plan);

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
