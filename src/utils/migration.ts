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

import { App, TFile } from 'obsidian';
import { DEFAULT_NOTE_TEMPLATE, getTemplateContents, yamlList } from './template';

// Settings from versions before templates became the only way to customise
// notes. They're kept out of MusicSearchSettings and only exist until the
// user migrates or discards them.
export interface LegacySettings {
  templateMode?: 'custom-fields' | 'template-file';
  customFields?: { name: string; value: string }[];
  tags?: string;
  wikiLinkArtist?: boolean;
}

export const LEGACY_KEYS = ['templateMode', 'customFields', 'tags', 'wikiLinkArtist'] as const;

export type MigrationPlan =
  // Nothing the user configured affects their notes: just drop the old keys.
  | { kind: 'none' }
  // The user was on the default template with custom fields, tags, or artist
  // links: write those into a new template file.
  | { kind: 'create-template'; content: string }
  // The user's own template uses {{tags}} or {{artist}} with artist links on:
  // write their tags and/or {{artistLink}} into it.
  | { kind: 'update-template'; file: TFile; content: string };

export function extractLegacySettings(data: Record<string, unknown>): LegacySettings | null {
  if (!LEGACY_KEYS.some(key => key in data)) return null;
  const legacy: LegacySettings = {};
  if (data.templateMode === 'custom-fields' || data.templateMode === 'template-file') {
    legacy.templateMode = data.templateMode;
  }
  if (Array.isArray(data.customFields)) {
    legacy.customFields = data.customFields as { name: string; value: string }[];
  }
  if (typeof data.tags === 'string') {
    legacy.tags = data.tags;
  }
  if (typeof data.wikiLinkArtist === 'boolean') {
    legacy.wikiLinkArtist = data.wikiLinkArtist;
  }
  return legacy;
}

export function legacyTags(legacy: LegacySettings): string[] {
  return (legacy.tags ?? '').split(',').map(t => t.trim()).filter(Boolean);
}

export function legacyCustomFields(legacy: LegacySettings): { name: string; value: string }[] {
  return (legacy.customFields ?? []).filter(f => f.name.trim());
}

// True if the old settings could have changed any note's output. If not, the
// migration can be done silently without reading any files.
export function hasLegacyCustomisations(legacy: LegacySettings): boolean {
  return legacyTags(legacy).length > 0
    || legacyCustomFields(legacy).length > 0
    || legacy.wikiLinkArtist === true;
}

const TAGS_VARIABLE = /\{\{\s*tags\s*\}\}/;
const ARTIST_VARIABLE = /\{\{\s*artist\s*\}\}/;

export function bakeTags(template: string, tags: string[]): string {
  return template.replace(new RegExp(TAGS_VARIABLE, 'g'), yamlList(tags));
}

// The old "Link artist name" setting turned every {{artist}} into a link.
export function linkArtist(template: string): string {
  return template.replace(new RegExp(ARTIST_VARIABLE, 'g'), '{{artistLink}}');
}

export function appendCustomFields(
  template: string,
  fields: { name: string; value: string }[],
): string {
  const active = fields.filter(f => f.name.trim());
  if (active.length === 0) return template;

  const lines = template.split('\n');
  let closingIdx = -1;
  if (lines[0] === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i] === '---') { closingIdx = i; break; }
    }
  }

  const fieldLines = active.map(f => `${f.name.trim()}: ${f.value}`);

  if (closingIdx === -1) {
    return template + '\n' + fieldLines.join('\n');
  }

  return [
    ...lines.slice(0, closingIdx),
    ...fieldLines,
    ...lines.slice(closingIdx),
  ].join('\n');
}

// Builds the template a default-template user was effectively getting:
// the default, their tags in place of the empty list, artist links if they
// were on, and their custom fields. The old default used {{coverUrl}} for
// album-art, so keep that too.
export function buildMigratedTemplate(legacy: LegacySettings): string {
  let template = DEFAULT_NOTE_TEMPLATE
    .replace(/^tags: \[\]$/m, `tags: ${yamlList(legacyTags(legacy))}`)
    .replace(/^album-art: \{\{coverLink\}\}$/m, 'album-art: {{coverUrl}}');
  if (legacy.wikiLinkArtist) template = linkArtist(template);
  return appendCustomFields(template, legacyCustomFields(legacy));
}

// Rewrites a user's own template so it renders as it did with the old
// settings. Custom fields were never applied to user templates, so only tags
// and artist links matter. Returns the template unchanged if neither applies.
export function updateUserTemplate(template: string, legacy: LegacySettings): string {
  let updated = template;
  const tags = legacyTags(legacy);
  if (tags.length > 0) updated = bakeTags(updated, tags);
  if (legacy.wikiLinkArtist) updated = linkArtist(updated);
  return updated;
}

export async function planMigration(
  app: App,
  legacy: LegacySettings,
  templateFile: string,
): Promise<MigrationPlan> {
  if (!hasLegacyCustomisations(legacy)) return { kind: 'none' };

  // Old behaviour: the template file was only used in template-file mode, and
  // only if it existed and had content. Otherwise the default template (plus
  // custom fields) was used.
  let userTemplate: string | null = null;
  if (legacy.templateMode === 'template-file' && templateFile) {
    const content = await getTemplateContents(app, templateFile);
    if (content) userTemplate = content;
  }

  if (userTemplate === null) {
    return { kind: 'create-template', content: buildMigratedTemplate(legacy) };
  }

  const updated = updateUserTemplate(userTemplate, legacy);
  if (updated === userTemplate) return { kind: 'none' };

  const file = app.vault.getAbstractFileByPath(templateFile);
  if (!(file instanceof TFile)) return { kind: 'none' };
  return { kind: 'update-template', file, content: updated };
}
