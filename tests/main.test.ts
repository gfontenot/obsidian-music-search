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
import { Release } from '../src/models/release.model';
import { DuplicateResult } from '../src/views/duplicate_note_modal';

global.fetch = jest.fn().mockResolvedValue({
  ok: true,
  status: 200,
  json: () => Promise.resolve({}),
  arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
}) as typeof fetch;

function makeTFile(path: string): TFile {
  const f = new TFile();
  f.path = path;
  return f;
}

jest.mock('../src/views/duplicate_note_modal', () => ({
  DuplicateNoteModal: jest.fn().mockImplementation(
    (_app: unknown, _filePath: string, _folder: string, onChoose: (result: DuplicateResult) => void) => ({
      open: () => onChoose(mockDuplicateResult),
    })
  ),
}));

jest.mock('../src/views/migration_modal', () => ({
  MigrationModal: jest.fn().mockImplementation(
    (_app: unknown, _legacy: unknown, _plan: unknown, onChoose: (choice: string) => void) => ({
      open: () => onChoose(mockMigrationChoice),
    })
  ),
}));

jest.mock('../src/views/template_path_modal', () => ({
  DEFAULT_TEMPLATE_PATH: 'Music Release Template.md',
  TemplatePathModal: jest.fn().mockImplementation(
    (_app: unknown, _initial: string, onChoose: (path: string | null) => void) => ({
      open: () => onChoose(mockTemplatePath),
    })
  ),
}));

// Controlled by each test
let mockDuplicateResult: DuplicateResult = { action: 'ignore' };
let mockMigrationChoice = 'migrate';
let mockTemplatePath: string | null = 'Templates/Music.md';

function makeRelease(overrides: Partial<Release> = {}): Release {
  return {
    mbid: 'rg-abc123',
    title: 'OK Computer',
    artist: 'Radiohead',
    artistMbid: 'artist-abc',
    date: '1997-05-21',
    year: '1997',
    country: 'GB',
    label: 'Parlophone',
    catalogNumber: 'NODATA 01',
    format: 'CD',
    trackCount: 12,
    tracks: [],
    genres: ['alternative rock', 'art rock'],
    coverUrl: '',
    releaseGroupMbid: 'rg-abc123',
    releaseType: 'Album',
    status: 'Official',
    barcode: '724384553920',
    disambiguation: '',
    mbUrl: 'https://musicbrainz.org/release-group/rg-abc123',
    discogsUrl: '',
    wikipediaUrl: '',
    ...overrides,
  };
}

function makeApp(overrides: Record<string, unknown> = {}) {
  return {
    vault: {
      getAbstractFileByPath: jest.fn().mockReturnValue(null),
      create: jest.fn().mockResolvedValue(makeTFile('Radiohead - OK Computer.md')),
      modify: jest.fn().mockResolvedValue(undefined),
      createBinary: jest.fn().mockResolvedValue(undefined),
      createFolder: jest.fn().mockResolvedValue(undefined),
    },
    workspace: {
      getLeaf: jest.fn().mockReturnValue({ openFile: jest.fn() }),
    },
    metadataCache: {
      // Like Obsidian when the file name is unique in the vault
      fileToLinktext: jest.fn((file: TFile) => file.path.split('/').pop()),
    },
    ...overrides,
  } as any;
}

async function makePlugin(app: ReturnType<typeof makeApp>) {
  const { default: MusicSearchPlugin } = await import('../src/main');
  const plugin = new MusicSearchPlugin(app, {} as any);
  await plugin.loadSettings();
  plugin.settings.openNewNote = false;
  return plugin;
}

describe('createNote', () => {
  it('creates a new file when none exists', async () => {
    const app = makeApp();
    const plugin = await makePlugin(app);

    await plugin.createNote(makeRelease());

    expect(app.vault.create).toHaveBeenCalledTimes(1);
    const [calledPath] = app.vault.create.mock.calls[0] as [string, string];
    expect(calledPath).toBe('Radiohead - OK Computer.md');
  });

  it('does not create or modify when duplicate action is ignore', async () => {
    const app = makeApp({
      vault: {
        getAbstractFileByPath: jest.fn().mockReturnValue(makeTFile('Radiohead - OK Computer.md')),
        create: jest.fn(),
        modify: jest.fn(),
        createBinary: jest.fn(),
        createFolder: jest.fn().mockResolvedValue(undefined),
      },
    });
    mockDuplicateResult = { action: 'ignore' };
    const plugin = await makePlugin(app);

    await plugin.createNote(makeRelease());

    expect(app.vault.create).not.toHaveBeenCalled();
    expect(app.vault.modify).not.toHaveBeenCalled();
  });

  it('calls vault.modify and not vault.create when duplicate action is replace', async () => {
    const existingFile = makeTFile('Radiohead - OK Computer.md');
    const app = makeApp({
      vault: {
        getAbstractFileByPath: jest.fn().mockReturnValue(existingFile),
        create: jest.fn(),
        modify: jest.fn().mockResolvedValue(undefined),
        createBinary: jest.fn(),
        createFolder: jest.fn().mockResolvedValue(undefined),
      },
    });
    mockDuplicateResult = { action: 'replace' };
    const plugin = await makePlugin(app);

    await plugin.createNote(makeRelease());

    expect(app.vault.modify).toHaveBeenCalledTimes(1);
    expect(app.vault.modify.mock.calls[0][0]).toBe(existingFile);
    expect(app.vault.create).not.toHaveBeenCalled();
  });

  it('creates a file using the user-provided name when save-both', async () => {
    const existingFile = makeTFile('Radiohead - OK Computer.md');
    const app = makeApp({
      vault: {
        getAbstractFileByPath: jest.fn().mockImplementation((path: string) => {
          if (path === 'Radiohead - OK Computer.md') return existingFile;
          return null;
        }),
        create: jest.fn().mockResolvedValue(makeTFile('Radiohead - OK Computer (Deluxe).md')),
        modify: jest.fn(),
        createBinary: jest.fn(),
        createFolder: jest.fn().mockResolvedValue(undefined),
      },
    });
    mockDuplicateResult = { action: 'save-both', name: 'Radiohead - OK Computer (Deluxe)' };
    const plugin = await makePlugin(app);

    await plugin.createNote(makeRelease());

    expect(app.vault.create).toHaveBeenCalledTimes(1);
    const [calledPath] = app.vault.create.mock.calls[0] as [string, string];
    expect(calledPath).toBe('Radiohead - OK Computer (Deluxe).md');
    expect(app.vault.modify).not.toHaveBeenCalled();
  });

  it('downloads cover art under the user-provided name when save-both and artFolder set', async () => {
    const existingFile = makeTFile('Radiohead - OK Computer.md');
    const existingArt = makeTFile('Art/Radiohead - OK Computer.jpg');
    const app = makeApp({
      vault: {
        // Note exists; original art also exists (typical duplicate scenario)
        getAbstractFileByPath: jest.fn().mockImplementation((path: string) => {
          if (path === 'Radiohead - OK Computer.md') return existingFile;
          if (path === 'Art/Radiohead - OK Computer.jpg') return existingArt;
          return null;
        }),
        create: jest.fn().mockResolvedValue(makeTFile('My Custom Name.md')),
        modify: jest.fn(),
        createBinary: jest.fn().mockResolvedValue(undefined),
        createFolder: jest.fn().mockResolvedValue(undefined),
      },
    });
    mockDuplicateResult = { action: 'save-both', name: 'My Custom Name' };
    const plugin = await makePlugin(app);
    plugin.settings.artFolder = 'Art';

    await plugin.createNote(makeRelease({ coverUrl: 'https://example.com/cover.jpg' }));

    // Original art was reused (no new download); only the custom-name art is new
    expect(app.vault.createBinary).toHaveBeenCalledTimes(1);
    const [artPath] = app.vault.createBinary.mock.calls[0] as [string, ArrayBuffer];
    expect(artPath).toBe('Art/My Custom Name.jpg');

    // Note content should embed the new local art path
    const [, noteContent] = app.vault.create.mock.calls[0] as [string, string];
    expect(noteContent).toContain('Art/My Custom Name.jpg');
  });

  it('does not re-download art when artFolder is not configured', async () => {
    const existingFile = makeTFile('Radiohead - OK Computer.md');
    const app = makeApp({
      vault: {
        getAbstractFileByPath: jest.fn().mockImplementation((path: string) => {
          if (path === 'Radiohead - OK Computer.md') return existingFile;
          return null;
        }),
        create: jest.fn().mockResolvedValue(makeTFile('My Custom Name.md')),
        modify: jest.fn(),
        createBinary: jest.fn(),
        createFolder: jest.fn().mockResolvedValue(undefined),
      },
    });
    mockDuplicateResult = { action: 'save-both', name: 'My Custom Name' };
    const plugin = await makePlugin(app);
    // artFolder is '' by default — no art download

    await plugin.createNote(makeRelease({ coverUrl: 'https://example.com/cover.jpg' }));

    expect(app.vault.createBinary).not.toHaveBeenCalled();
    expect(app.vault.create).toHaveBeenCalledTimes(1);
    const [calledPath] = app.vault.create.mock.calls[0] as [string, string];
    expect(calledPath).toBe('My Custom Name.md');
  });
});

async function makePluginWithData(app: ReturnType<typeof makeApp>, data: Record<string, unknown>) {
  const { default: MusicSearchPlugin } = await import('../src/main');
  const plugin = new MusicSearchPlugin(app, {} as any);
  const saved: unknown[] = [];
  plugin.loadData = jest.fn().mockResolvedValue(data);
  plugin.saveData = jest.fn((d: unknown) => { saved.push(JSON.parse(JSON.stringify(d))); return Promise.resolve(); });
  await plugin.loadSettings();
  plugin.settings.openNewNote = false;
  return { plugin, saved };
}

const OLD_KEYS = ['templateMode', 'customFields', 'tags', 'wikiLinkArtist'];

describe('loadSettings', () => {
  it('silently drops old settings that never affected notes', async () => {
    const { plugin, saved } = await makePluginWithData(makeApp(), {
      folder: 'Music', templateMode: 'custom-fields', customFields: [], tags: '', wikiLinkArtist: false,
    });
    expect(plugin.legacy).toBeNull();
    expect(saved).toHaveLength(1);
    for (const key of OLD_KEYS) expect(saved[0]).not.toHaveProperty(key);
    expect(plugin.settings.folder).toBe('Music');
  });

  it('keeps customised old settings on disk until migrated', async () => {
    const { plugin, saved } = await makePluginWithData(makeApp(), { tags: 'music' });
    expect(plugin.legacy).toEqual({ tags: 'music' });
    expect(plugin.settings).not.toHaveProperty('tags');
    await plugin.saveSettings();
    expect(saved[0]).toHaveProperty('tags', 'music');
  });

  it('clears a template path that custom-fields mode ignored', async () => {
    const { plugin, saved } = await makePluginWithData(makeApp(), {
      templateMode: 'custom-fields', templateFile: 'Old.md', customFields: [], tags: '',
    });
    expect(plugin.settings.templateFile).toBe('');
    expect(saved[0]).toHaveProperty('templateFile', '');
  });

  it('clears the ignored template path even while a migration is pending', async () => {
    mockMigrationChoice = 'discard';
    const { plugin } = await makePluginWithData(makeApp(), {
      templateMode: 'custom-fields', templateFile: 'Old.md', tags: 'music',
    });
    expect(plugin.settings.templateFile).toBe('');
    await plugin.ensureMigrated();
    expect(plugin.settings.templateFile).toBe('');
  });

  it('keeps the template path in template-file mode', async () => {
    const { plugin } = await makePluginWithData(makeApp(), {
      templateMode: 'template-file', templateFile: 'T.md', customFields: [], tags: '',
    });
    expect(plugin.settings.templateFile).toBe('T.md');
  });

  it('keeps the template path when there were no old settings', async () => {
    const { plugin } = await makePluginWithData(makeApp(), { templateFile: 'T.md' });
    expect(plugin.settings.templateFile).toBe('T.md');
  });

  it('does not save when there were no old settings', async () => {
    const { saved } = await makePluginWithData(makeApp(), { folder: 'Music' });
    expect(saved).toHaveLength(0);
  });
});

describe('ensureMigrated', () => {
  const legacyData = { templateMode: 'custom-fields', customFields: [{ name: 'owned', value: 'false' }], tags: 'music' };

  it('returns true without prompting when already migrated', async () => {
    const { MigrationModal } = await import('../src/views/migration_modal');
    (MigrationModal as unknown as jest.Mock).mockClear();
    const { plugin } = await makePluginWithData(makeApp(), {});
    expect(await plugin.ensureMigrated()).toBe(true);
    expect(MigrationModal).not.toHaveBeenCalled();
  });

  it('keeps old settings and returns false when cancelled', async () => {
    mockMigrationChoice = 'cancel';
    const app = makeApp();
    const { plugin } = await makePluginWithData(app, legacyData);
    expect(await plugin.ensureMigrated()).toBe(false);
    expect(plugin.legacy).not.toBeNull();
    expect(app.vault.create).not.toHaveBeenCalled();
  });

  it('drops old settings when discarded', async () => {
    mockMigrationChoice = 'discard';
    const app = makeApp();
    const { plugin, saved } = await makePluginWithData(app, legacyData);
    expect(await plugin.ensureMigrated()).toBe(true);
    expect(plugin.legacy).toBeNull();
    for (const key of OLD_KEYS) expect(saved[saved.length - 1]).not.toHaveProperty(key);
    expect(app.vault.create).not.toHaveBeenCalled();
  });

  it('writes a template with the old settings and selects it', async () => {
    mockMigrationChoice = 'migrate';
    mockTemplatePath = 'Templates/Music.md';
    const app = makeApp();
    const { plugin, saved } = await makePluginWithData(app, legacyData);
    expect(await plugin.ensureMigrated()).toBe(true);

    expect(app.vault.createFolder).toHaveBeenCalledWith('Templates');
    const [path, content] = app.vault.create.mock.calls[0] as [string, string];
    expect(path).toBe('Templates/Music.md');
    expect(content).toContain('tags: \n  - music');
    expect(content).toContain('owned: false');
    expect(plugin.settings.templateFile).toBe('Templates/Music.md');
    expect(plugin.legacy).toBeNull();
    for (const key of OLD_KEYS) expect(saved[saved.length - 1]).not.toHaveProperty(key);
  });

  it('returns false and keeps old settings if the path prompt is cancelled', async () => {
    mockMigrationChoice = 'migrate';
    mockTemplatePath = null;
    const app = makeApp();
    const { plugin } = await makePluginWithData(app, legacyData);
    expect(await plugin.ensureMigrated()).toBe(false);
    expect(plugin.legacy).not.toBeNull();
    expect(app.vault.create).not.toHaveBeenCalled();
    mockTemplatePath = 'Templates/Music.md';
  });

  it('writes tags into a user template that uses {{tags}}', async () => {
    mockMigrationChoice = 'migrate';
    const templateFile = makeTFile('T.md');
    const app = makeApp();
    app.vault.getAbstractFileByPath = jest.fn((p: string) => (p === 'T.md' ? templateFile : null));
    app.vault.read = jest.fn().mockResolvedValue('tags: {{tags}}');
    const { plugin } = await makePluginWithData(app, { templateMode: 'template-file', templateFile: 'T.md', tags: 'music' });
    expect(await plugin.ensureMigrated()).toBe(true);
    expect(app.vault.modify).toHaveBeenCalledWith(templateFile, 'tags: \n  - music');
    expect(plugin.settings.templateFile).toBe('T.md');
  });
});

describe('createTemplateFromDefault', () => {
  it('writes the default template and selects it', async () => {
    mockTemplatePath = 'Templates/Music.md';
    const app = makeApp();
    const { plugin } = await makePluginWithData(app, {});
    await plugin.createTemplateFromDefault();
    const { DEFAULT_NOTE_TEMPLATE } = await import('../src/utils/template');
    expect(app.vault.create).toHaveBeenCalledWith('Templates/Music.md', DEFAULT_NOTE_TEMPLATE);
    expect(plugin.settings.templateFile).toBe('Templates/Music.md');
  });

  it('creates only the migrated template when old settings need one', async () => {
    mockMigrationChoice = 'migrate';
    const app = makeApp();
    const { plugin } = await makePluginWithData(app, { tags: 'music' });
    await plugin.createTemplateFromDefault();
    expect(app.vault.create).toHaveBeenCalledTimes(1);
    expect(app.vault.create.mock.calls[0][1]).toContain('  - music');
  });
});

describe('resolveTemplate', () => {
  it('uses the default when no template file is set', async () => {
    const { plugin } = await makePluginWithData(makeApp(), {});
    const { DEFAULT_NOTE_TEMPLATE } = await import('../src/utils/template');
    expect(await plugin.resolveTemplate()).toBe(DEFAULT_NOTE_TEMPLATE);
  });

  it('uses the template file when it has content', async () => {
    const app = makeApp();
    app.vault.getAbstractFileByPath = jest.fn().mockReturnValue(makeTFile('T.md'));
    app.vault.read = jest.fn().mockResolvedValue('# {{title}}');
    const { plugin } = await makePluginWithData(app, { templateFile: 'T.md' });
    expect(await plugin.resolveTemplate()).toBe('# {{title}}');
  });

  it('falls back to the default for a missing or empty file', async () => {
    const { DEFAULT_NOTE_TEMPLATE } = await import('../src/utils/template');
    const missing = await makePluginWithData(makeApp(), { templateFile: 'Missing.md' });
    expect(await missing.plugin.resolveTemplate()).toBe(DEFAULT_NOTE_TEMPLATE);

    const app = makeApp();
    app.vault.getAbstractFileByPath = jest.fn().mockReturnValue(makeTFile('T.md'));
    app.vault.read = jest.fn().mockResolvedValue('  \n');
    const empty = await makePluginWithData(app, { templateFile: 'T.md' });
    expect(await empty.plugin.resolveTemplate()).toBe(DEFAULT_NOTE_TEMPLATE);
  });
});

describe('cover art links', () => {
  it('links local art by the linktext Obsidian generates for the note', async () => {
    const art = makeTFile('Art/Radiohead - OK Computer.jpg');
    const app = makeApp();
    app.vault.getAbstractFileByPath = jest.fn((p: string) => (p === art.path ? art : null));
    const { plugin } = await makePluginWithData(app, { folder: 'Music', artFolder: 'Art' });

    await plugin.createNote(makeRelease({ coverUrl: 'https://example.com/cover.jpg' }));

    expect(app.metadataCache.fileToLinktext).toHaveBeenCalledWith(art, 'Music/Radiohead - OK Computer.md');
    const [, content] = app.vault.create.mock.calls[0] as [string, string];
    expect(content).toContain('![[Radiohead - OK Computer.jpg]]');
    // {{coverUrl}} stays the full path
    expect(content).toContain('album-art: Art/Radiohead - OK Computer.jpg');
  });

  it('uses the full path when Obsidian says the name is not unique', async () => {
    const art = makeTFile('Art/Radiohead - OK Computer.jpg');
    const app = makeApp();
    app.vault.getAbstractFileByPath = jest.fn((p: string) => (p === art.path ? art : null));
    app.metadataCache.fileToLinktext = jest.fn((file: TFile) => file.path);
    const { plugin } = await makePluginWithData(app, { artFolder: 'Art' });

    await plugin.createNote(makeRelease({ coverUrl: 'https://example.com/cover.jpg' }));

    const [, content] = app.vault.create.mock.calls[0] as [string, string];
    expect(content).toContain('![[Art/Radiohead - OK Computer.jpg]]');
  });

  it('links the renamed art relative to the renamed note when saving both', async () => {
    const existingNote = makeTFile('Radiohead - OK Computer.md');
    const renamedArt = makeTFile('Art/My Custom Name.jpg');
    const app = makeApp();
    app.vault.getAbstractFileByPath = jest.fn((p: string) => {
      if (p === existingNote.path) return existingNote;
      if (p === renamedArt.path) return renamedArt;
      return null;
    });
    mockDuplicateResult = { action: 'save-both', name: 'My Custom Name' };
    const { plugin } = await makePluginWithData(app, { artFolder: 'Art' });

    await plugin.createNote(makeRelease({ coverUrl: 'https://example.com/cover.jpg' }));

    expect(app.metadataCache.fileToLinktext).toHaveBeenLastCalledWith(renamedArt, 'My Custom Name.md');
    const [, content] = app.vault.create.mock.calls[0] as [string, string];
    expect(content).toContain('![[My Custom Name.jpg]]');
  });

  it('does not look up linktext for remote art', async () => {
    const app = makeApp();
    const { plugin } = await makePluginWithData(app, {});

    await plugin.createNote(makeRelease({ coverUrl: 'https://example.com/cover.jpg' }));

    expect(app.metadataCache.fileToLinktext).not.toHaveBeenCalled();
    const [, content] = app.vault.create.mock.calls[0] as [string, string];
    expect(content).toContain('![](https://example.com/cover.jpg)');
  });
});

describe('pendingMigration', () => {
  it('returns null and silently removes old settings that do not affect notes', async () => {
    const { MigrationModal } = await import('../src/views/migration_modal');
    (MigrationModal as unknown as jest.Mock).mockClear();
    const app = makeApp();
    app.vault.getAbstractFileByPath = jest.fn().mockReturnValue(makeTFile('T.md'));
    app.vault.read = jest.fn().mockResolvedValue('title: {{title}}');
    const { plugin, saved } = await makePluginWithData(app, {
      templateMode: 'template-file',
      templateFile: 'T.md',
      customFields: [{ name: 'owned', value: 'false' }],
    });

    expect(await plugin.pendingMigration()).toBeNull();
    expect(plugin.legacy).toBeNull();
    for (const key of OLD_KEYS) expect(saved[saved.length - 1]).not.toHaveProperty(key);
    expect(MigrationModal).not.toHaveBeenCalled();
  });

  it('returns the plan and keeps old settings when there is something to migrate', async () => {
    const { plugin } = await makePluginWithData(makeApp(), { tags: 'music' });
    const plan = await plugin.pendingMigration();
    expect(plan?.kind).toBe('create-template');
    expect(plugin.legacy).not.toBeNull();
  });

  it('returns null when already migrated', async () => {
    const { plugin } = await makePluginWithData(makeApp(), {});
    expect(await plugin.pendingMigration()).toBeNull();
  });
});
