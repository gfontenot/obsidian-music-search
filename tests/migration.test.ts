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

import { TFile } from 'obsidian';
import {
  appendCustomFields, bakeTags, buildMigratedTemplate, extractLegacySettings,
  hasLegacyCustomisations, linkArtist, planMigration,
} from '../src/utils/migration';
import { DEFAULT_NOTE_TEMPLATE } from '../src/utils/template';

function makeApp(files: Record<string, string> = {}) {
  return {
    vault: {
      getAbstractFileByPath: jest.fn((path: string) =>
        path in files ? Object.assign(new TFile(), { path }) : null),
      read: jest.fn((file: TFile) => Promise.resolve(files[file.path])),
    },
  } as any;
}

describe('extractLegacySettings', () => {
  it('returns null when no old keys are present', () => {
    expect(extractLegacySettings({ folder: 'Music' })).toBeNull();
  });

  it('pulls out the old keys', () => {
    const legacy = extractLegacySettings({
      folder: 'Music',
      templateMode: 'custom-fields',
      customFields: [{ name: 'owned', value: 'false' }],
      tags: 'music',
      wikiLinkArtist: true,
    });
    expect(legacy).toEqual({
      templateMode: 'custom-fields',
      customFields: [{ name: 'owned', value: 'false' }],
      tags: 'music',
      wikiLinkArtist: true,
    });
  });
});

describe('hasLegacyCustomisations', () => {
  it('is false for default old settings', () => {
    expect(hasLegacyCustomisations({ templateMode: 'custom-fields', customFields: [], tags: '' })).toBe(false);
  });

  it('ignores blank field names and blank tags', () => {
    expect(hasLegacyCustomisations({ customFields: [{ name: ' ', value: 'x' }], tags: ' , ' })).toBe(false);
  });

  it('is false when artist links were off', () => {
    expect(hasLegacyCustomisations({ wikiLinkArtist: false })).toBe(false);
  });

  it('is true when artist links were on', () => {
    expect(hasLegacyCustomisations({ wikiLinkArtist: true })).toBe(true);
  });

  it('is true with tags or fields', () => {
    expect(hasLegacyCustomisations({ tags: 'music' })).toBe(true);
    expect(hasLegacyCustomisations({ customFields: [{ name: 'owned', value: 'false' }] })).toBe(true);
  });
});

describe('bakeTags', () => {
  it('replaces every {{tags}} with a YAML list', () => {
    expect(bakeTags('tags: {{tags}}\nx: {{ tags }}', ['a', 'b']))
      .toBe('tags: \n  - a\n  - b\nx: \n  - a\n  - b');
  });
});

describe('linkArtist', () => {
  it('replaces every {{artist}} but not other artist variables', () => {
    expect(linkArtist('a: {{artist}}\nb: {{ artist }}\nc: {{artistMbid}}'))
      .toBe('a: {{artistLink}}\nb: {{artistLink}}\nc: {{artistMbid}}');
  });
});

describe('buildMigratedTemplate', () => {
  it('uses {{artistLink}} when artist links were on', () => {
    const result = buildMigratedTemplate({ wikiLinkArtist: true });
    expect(result).toContain('artist: {{artistLink}}\n');
    expect(result).toContain('artist-mbid: {{artistMbid}}\n');
  });

  it('keeps {{artist}} when artist links were off', () => {
    const result = buildMigratedTemplate({ wikiLinkArtist: false, tags: 'music' });
    expect(result).toContain('artist: {{artist}}\n');
  });

  it('puts tags and custom fields into the default template', () => {
    const result = buildMigratedTemplate({
      customFields: [{ name: 'owned', value: 'false' }],
      tags: 'music, albums',
    });
    expect(result).toContain('tags: \n  - music\n  - albums\nartist: {{artist}}');
    expect(result).toContain('link-wikipedia: {{wikipediaUrl}}\nowned: false\n---');
    expect(result).not.toContain('{{tags}}');
  });

  it('keeps {{coverUrl}} for album-art, as the old default template had', () => {
    const result = buildMigratedTemplate({ tags: 'music' });
    expect(result).toContain('album-art: {{coverUrl}}\n');
    expect(result).not.toContain('{{coverLink}}');
  });

  it('keeps the default tags line when there are no tags', () => {
    const result = buildMigratedTemplate({ customFields: [{ name: 'owned', value: 'false' }] });
    expect(result).toContain('tags: []\n');
  });
});

describe('planMigration', () => {
  it('needs nothing when there are no customisations', async () => {
    const plan = await planMigration(makeApp(), { templateMode: 'custom-fields', customFields: [], tags: '' }, '');
    expect(plan).toEqual({ kind: 'none' });
  });

  it('creates a template for default-template users with customisations', async () => {
    const legacy = { templateMode: 'custom-fields' as const, tags: 'music' };
    const plan = await planMigration(makeApp(), legacy, '');
    expect(plan).toEqual({ kind: 'create-template', content: buildMigratedTemplate(legacy) });
  });

  it('ignores the template file in custom-fields mode', async () => {
    const app = makeApp({ 'T.md': 'tags: {{tags}}' });
    const plan = await planMigration(app, { templateMode: 'custom-fields', tags: 'music' }, 'T.md');
    expect(plan.kind).toBe('create-template');
  });

  it('creates a template when template-file mode pointed at a missing file', async () => {
    const plan = await planMigration(makeApp(), { templateMode: 'template-file', tags: 'music' }, 'Missing.md');
    expect(plan.kind).toBe('create-template');
  });

  it('creates a template when template-file mode pointed at an empty file', async () => {
    const app = makeApp({ 'T.md': '' });
    const plan = await planMigration(app, { templateMode: 'template-file', tags: 'music' }, 'T.md');
    expect(plan.kind).toBe('create-template');
  });

  it('updates a user template that uses {{tags}}', async () => {
    const app = makeApp({ 'T.md': 'tags: {{tags}}' });
    const plan = await planMigration(app, { templateMode: 'template-file', tags: 'music' }, 'T.md');
    expect(plan.kind).toBe('update-template');
    if (plan.kind !== 'update-template') return;
    expect(plan.file.path).toBe('T.md');
    expect(plan.content).toBe('tags: \n  - music');
  });

  it('creates a template for default-template users with artist links on', async () => {
    const plan = await planMigration(makeApp(), { templateMode: 'custom-fields', wikiLinkArtist: true }, '');
    expect(plan.kind).toBe('create-template');
    if (plan.kind !== 'create-template') return;
    expect(plan.content).toContain('artist: {{artistLink}}');
  });

  it('switches {{artist}} to {{artistLink}} in a user template', async () => {
    const app = makeApp({ 'T.md': 'artist: {{artist}}' });
    const plan = await planMigration(app, { templateMode: 'template-file', wikiLinkArtist: true }, 'T.md');
    expect(plan.kind).toBe('update-template');
    if (plan.kind !== 'update-template') return;
    expect(plan.content).toBe('artist: {{artistLink}}');
  });

  it('updates tags and artist links together in a user template', async () => {
    const app = makeApp({ 'T.md': 'tags: {{tags}}\nartist: {{artist}}' });
    const plan = await planMigration(
      app, { templateMode: 'template-file', tags: 'music', wikiLinkArtist: true }, 'T.md',
    );
    expect(plan.kind).toBe('update-template');
    if (plan.kind !== 'update-template') return;
    expect(plan.content).toBe('tags: \n  - music\nartist: {{artistLink}}');
  });

  it('needs nothing when artist links were on but a user template has no {{artist}}', async () => {
    const app = makeApp({ 'T.md': 'title: {{title}}' });
    const plan = await planMigration(app, { templateMode: 'template-file', wikiLinkArtist: true }, 'T.md');
    expect(plan).toEqual({ kind: 'none' });
  });

  it('needs nothing when a user template does not use {{tags}}', async () => {
    const app = makeApp({ 'T.md': 'title: {{title}}' });
    const plan = await planMigration(
      app,
      { templateMode: 'template-file', tags: 'music', customFields: [{ name: 'owned', value: 'false' }] },
      'T.md',
    );
    expect(plan).toEqual({ kind: 'none' });
  });

  it('needs nothing for a user template when only custom fields were set', async () => {
    const app = makeApp({ 'T.md': 'tags: {{tags}}' });
    const plan = await planMigration(
      app,
      { templateMode: 'template-file', customFields: [{ name: 'owned', value: 'false' }] },
      'T.md',
    );
    expect(plan).toEqual({ kind: 'none' });
  });
});

it('the default template has no {{tags}} variable', () => {
  expect(DEFAULT_NOTE_TEMPLATE).not.toContain('{{tags}}');
  expect(DEFAULT_NOTE_TEMPLATE).toMatch(/^tags: \[\]$/m);
});

describe('appendCustomFields', () => {
  const frontmatterTemplate = '---\ntitle: {{title}}\n---\n\nBody here.';

  it('returns template unchanged when fields array is empty', () => {
    expect(appendCustomFields(frontmatterTemplate, [])).toBe(frontmatterTemplate);
  });

  it('returns template unchanged when all field names are empty', () => {
    expect(appendCustomFields(frontmatterTemplate, [{ name: '', value: 'x' }])).toBe(frontmatterTemplate);
  });

  it('inserts field lines before the closing ---', () => {
    const result = appendCustomFields(frontmatterTemplate, [{ name: 'owned', value: 'false' }]);
    expect(result).toBe('---\ntitle: {{title}}\nowned: false\n---\n\nBody here.');
  });

  it('inserts multiple fields in order', () => {
    const result = appendCustomFields(frontmatterTemplate, [
      { name: 'owned', value: 'false' },
      { name: 'rating', value: '5' },
    ]);
    expect(result).toBe('---\ntitle: {{title}}\nowned: false\nrating: 5\n---\n\nBody here.');
  });

  it('skips fields with blank names but includes others', () => {
    const result = appendCustomFields(frontmatterTemplate, [
      { name: '', value: 'ignored' },
      { name: 'owned', value: 'false' },
    ]);
    expect(result).toBe('---\ntitle: {{title}}\nowned: false\n---\n\nBody here.');
  });

  it('trims whitespace from field names', () => {
    const result = appendCustomFields(frontmatterTemplate, [{ name: '  owned  ', value: 'false' }]);
    expect(result).toBe('---\ntitle: {{title}}\nowned: false\n---\n\nBody here.');
  });

  it('preserves body content after frontmatter', () => {
    const result = appendCustomFields(frontmatterTemplate, [{ name: 'owned', value: 'false' }]);
    expect(result).toContain('\n\nBody here.');
  });

  it('appends at end when template has no frontmatter', () => {
    const noFrontmatter = 'Just some text.';
    const result = appendCustomFields(noFrontmatter, [{ name: 'owned', value: 'false' }]);
    expect(result).toBe('Just some text.\nowned: false');
  });

  it('field values may contain template variables', () => {
    const result = appendCustomFields(frontmatterTemplate, [{ name: 'release-year', value: '{{year}}' }]);
    expect(result).toContain('release-year: {{year}}');
  });

});
