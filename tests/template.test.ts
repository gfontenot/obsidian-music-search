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

import { replaceVariables, makeFileName, getTemplateContents, yamlList, sanitizeFileName } from '../src/utils/template';
import { Release } from '../src/models/release.model';
import { App, TFile } from 'obsidian';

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
    coverUrl: 'https://example.com/cover.jpg',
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

describe('replaceVariables', () => {
  it('substitutes basic string variables', () => {
    const result = replaceVariables('{{title}} by {{artist}}', makeRelease());
    expect(result).toBe('OK Computer by Radiohead');
  });

  it('substitutes all release fields', () => {
    const release = makeRelease();
    const template = '{{mbid}} {{year}} {{date}} {{country}} {{label}} {{catalogNumber}} {{format}} {{trackCount}} {{releaseType}} {{status}} {{barcode}} {{mbUrl}}';
    const result = replaceVariables(template, release);
    // year and barcode are numeric strings → quoted; mbUrl contains ':' → quoted
    expect(result).toBe('rg-abc123 "1997" 1997-05-21 GB Parlophone NODATA 01 CD 12 Album Official "724384553920" "https://musicbrainz.org/release-group/rg-abc123"');
  });

  it('replaces unknown variables with empty string', () => {
    const result = replaceVariables('{{unknown}}', makeRelease());
    expect(result).toBe('');
  });

  it('formats genres as YAML list', () => {
    const result = replaceVariables('{{genres}}', makeRelease());
    expect(result).toBe('\n  - alternative rock\n  - art rock');
  });

  it('formats empty genres as YAML empty array', () => {
    const result = replaceVariables('{{genres}}', makeRelease({ genres: [] }));
    expect(result).toBe('[]');
  });

  it('formats genresInline as comma-separated string', () => {
    const result = replaceVariables('{{genresInline}}', makeRelease());
    // commas trigger quoting
    expect(result).toBe('"alternative rock, art rock"');
  });

  it('formats tracklist', () => {
    const release = makeRelease({
      tracks: [
        { number: '1', title: 'Airbag', duration: '4:44', durationMs: 284000 },
        { number: '2', title: 'Paranoid Android', duration: '6:23', durationMs: 383000 },
      ],
    });
    const result = replaceVariables('{{trackList}}', release);
    expect(result).toBe('1. Airbag (4:44)\n2. Paranoid Android (6:23)');
  });

  it('omits duration from tracklist when empty', () => {
    const release = makeRelease({
      tracks: [{ number: '1', title: 'No Duration', duration: '', durationMs: 0 }],
    });
    const result = replaceVariables('{{trackList}}', release);
    expect(result).toBe('1. No Duration');
  });

  it('returns empty trackList when no tracks', () => {
    const result = replaceVariables('{{trackList}}', makeRelease({ tracks: [] }));
    expect(result).toBe('');
  });

  it('renders the removed {{tags}} variable as an empty YAML list', () => {
    const result = replaceVariables('tags: {{tags}}', makeRelease());
    expect(result).toBe('tags: []');
  });

  describe('YAML scalar escaping', () => {
    it('quotes values containing a colon', () => {
      const r = makeRelease({ title: '99 Songs of Revolution: Volume 1' });
      expect(replaceVariables('{{title}}', r)).toBe('"99 Songs of Revolution: Volume 1"');
    });

    it('does not quote safe values', () => {
      const r = makeRelease({ title: 'OK Computer' });
      expect(replaceVariables('{{title}}', r)).toBe('OK Computer');
    });

    it('quotes values containing a hash', () => {
      const r = makeRelease({ title: 'Album #1' });
      expect(replaceVariables('{{title}}', r)).toBe('"Album #1"');
    });

    it('escapes internal double-quotes when quoting', () => {
      const r = makeRelease({ title: 'Say "Hello"' });
      expect(replaceVariables('{{title}}', r)).toBe('"Say \\"Hello\\""');
    });

    it('quotes URLs (contain colon)', () => {
      const r = makeRelease({ coverUrl: 'https://example.com/cover.jpg' });
      expect(replaceVariables('{{coverUrl}}', r)).toBe('"https://example.com/cover.jpg"');
    });

    it('returns empty string for empty values without quoting', () => {
      const r = makeRelease({ disambiguation: '' });
      expect(replaceVariables('{{disambiguation}}', r)).toBe('');
    });

    it('quotes a plain year so YAML treats it as a string, not an integer', () => {
      const r = makeRelease({ year: '1997' });
      expect(replaceVariables('{{year}}', r)).toBe('"1997"');
    });

    it('quotes a plain year without needing manual quotes in the template', () => {
      const r = makeRelease({ year: '1997' });
      expect(replaceVariables('release-year: {{year}}', r)).toBe('release-year: "1997"');
    });

    it('quotes other numeric-looking strings (e.g. barcode)', () => {
      const r = makeRelease({ barcode: '724384553920' });
      expect(replaceVariables('{{barcode}}', r)).toBe('"724384553920"');
    });

    it('does not quote trackCount so YAML parses it as a number', () => {
      const r = makeRelease({ trackCount: 12 });
      expect(replaceVariables('{{trackCount}}', r)).toBe('12');
    });

    it('quotes genre list items that contain special characters', () => {
      const r = makeRelease({ genres: ['rock: hard', 'pop & soul', 'indie'] });
      const result = replaceVariables('{{genres}}', r);
      expect(result).toContain('  - "rock: hard"');
      expect(result).toContain('  - "pop & soul"');
      expect(result).toContain('  - indie');
    });
  });

  describe('coverEmbed variable', () => {
    it('renders a wikilink embed for a local path', () => {
      const r = makeRelease({ coverUrl: 'Assets/Radiohead - OK Computer.jpg' });
      expect(replaceVariables('{{coverEmbed}}', r)).toBe('![[Assets/Radiohead - OK Computer.jpg]]');
    });

    it('renders a markdown image for a remote URL', () => {
      const r = makeRelease({ coverUrl: 'https://example.com/cover.jpg' });
      expect(replaceVariables('{{coverEmbed}}', r)).toBe('![](https://example.com/cover.jpg)');
    });

    it('returns empty string when coverUrl is empty', () => {
      const r = makeRelease({ coverUrl: '' });
      expect(replaceVariables('{{coverEmbed}}', r)).toBe('');
    });
  });

  describe('coverLink variable', () => {
    it('renders a quoted wikilink for a local path', () => {
      const r = makeRelease({ coverUrl: 'Assets/Radiohead - OK Computer.jpg' });
      expect(replaceVariables('{{coverLink}}', r)).toBe('"[[Assets/Radiohead - OK Computer.jpg]]"');
    });

    it('keeps YAML-special characters inside the link quoting', () => {
      const r = makeRelease({ coverUrl: "Assets/Guns N' Roses - Appetite & More.jpg" });
      expect(replaceVariables('album-art: {{coverLink}}', r))
        .toBe('album-art: "[[Assets/Guns N\' Roses - Appetite & More.jpg]]"');
    });

    it('renders the plain URL for remote art', () => {
      const r = makeRelease({ coverUrl: 'https://example.com/cover.jpg' });
      expect(replaceVariables('{{coverLink}}', r)).toBe('"https://example.com/cover.jpg"');
    });

    it('returns empty string when coverUrl is empty', () => {
      const r = makeRelease({ coverUrl: '' });
      expect(replaceVariables('{{coverLink}}', r)).toBe('');
    });
  });

  describe('coverLinktext argument', () => {
    const local = makeRelease({ coverUrl: 'Assets/Radiohead - OK Computer.jpg' });

    it('is used for coverLink and coverEmbed', () => {
      const result = replaceVariables('{{coverLink}} {{coverEmbed}}', local, false, 'Radiohead - OK Computer.jpg');
      expect(result).toBe('"[[Radiohead - OK Computer.jpg]]" ![[Radiohead - OK Computer.jpg]]');
    });

    it('does not change coverUrl', () => {
      expect(replaceVariables('{{coverUrl}}', local, false, 'Radiohead - OK Computer.jpg'))
        .toBe('Assets/Radiohead - OK Computer.jpg');
    });

    it('is ignored for remote art', () => {
      const remote = makeRelease({ coverUrl: 'https://example.com/cover.jpg' });
      expect(replaceVariables('{{coverLink}} {{coverEmbed}}', remote, false, 'x.jpg'))
        .toBe('"https://example.com/cover.jpg" ![](https://example.com/cover.jpg)');
    });
  });

  describe('DATE variable', () => {
    it('substitutes {{DATE}} with current date in YYYY-MM-DD format', () => {
      const result = replaceVariables('{{DATE}}', makeRelease());
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('substitutes {{DATE:FORMAT}} with a custom format', () => {
      const result = replaceVariables('{{DATE:YYYY/MM/DD}}', makeRelease());
      expect(result).toMatch(/^\d{4}\/\d{2}\/\d{2}$/);
    });

    it('substitutes {{DATE:YYYY}} with just the year, quoted as a YAML string', () => {
      const result = replaceVariables('{{DATE:YYYY}}', makeRelease());
      expect(result).toMatch(/^"\d{4}"$/);
    });

    it('uses the same timestamp for all DATE occurrences in one call', () => {
      const result = replaceVariables('{{DATE}} {{DATE}}', makeRelease());
      const [a, b] = result.split(' ');
      expect(a).toBe(b);
    });
  });

  it('handles disambiguation field', () => {
    const release = makeRelease({ disambiguation: 'Remaster' });
    expect(replaceVariables('{{disambiguation}}', release)).toBe('Remaster');
  });

  it('handles artistMbid and releaseGroupMbid', () => {
    const result = replaceVariables('{{artistMbid}} {{releaseGroupMbid}}', makeRelease());
    expect(result).toBe('artist-abc rg-abc123');
  });

  describe('wikiLinkArtist', () => {
    it('renders artist as plain text by default', () => {
      expect(replaceVariables('{{artist}}', makeRelease())).toBe('Radiohead');
    });

    it('wraps artist in wiki-link brackets when enabled', () => {
      expect(replaceVariables('{{artist}}', makeRelease(), true)).toBe('"[[Radiohead]]"');
    });

    it('quotes wiki-link when artist name contains YAML-special chars', () => {
      const release = makeRelease({ artist: 'AC/DC' });
      expect(replaceVariables('{{artist}}', release, true)).toBe('"[[AC/DC]]"');
    });
  });
});

describe('makeFileName', () => {
  it('substitutes template variables', () => {
    expect(makeFileName('{{artist}} - {{title}}', makeRelease())).toBe('Radiohead - OK Computer');
  });

  it('removes illegal filename characters', () => {
    const release = makeRelease({ title: 'A/B:C*D?E"F<G>H|I\\J' });
    const name = makeFileName('{{title}}', release);
    expect(name).toBe('ABCDEFGHIJ');
  });

  it('removes characters that break Obsidian links', () => {
    const release = makeRelease({ title: 'Live [Remastered] #1 ^x' });
    expect(makeFileName('{{title}}', release)).toBe('Live Remastered 1 x');
  });

  it('trims whitespace from the result', () => {
    expect(makeFileName('  {{title}}  ', makeRelease())).toBe('OK Computer');
  });
});

describe('sanitizeFileName', () => {
  it('removes filesystem and link-breaking characters and trims', () => {
    expect(sanitizeFileName(' a/b\\c:d*e?f"g<h>i|j#k^l[m]n ')).toBe('abcdefghijklmn');
  });
});

describe('yamlList', () => {
  it('renders items as a block list', () => {
    expect(yamlList(['music', 'albums'])).toBe('\n  - music\n  - albums');
  });

  it('quotes items that need it', () => {
    expect(yamlList(['a: b'])).toBe('\n  - "a: b"');
  });

  it('renders an empty list as []', () => {
    expect(yamlList([])).toBe('[]');
  });
});

describe('getTemplateContents', () => {
  it('returns null for empty path', async () => {
    const app = new App() as any;
    const result = await getTemplateContents(app, '');
    expect(result).toBeNull();
  });

  it('returns file contents when file exists', async () => {
    const mockFile = Object.assign(new TFile(), { path: 'Templates/Music.md' }) as any;
    const app = {
      vault: {
        getAbstractFileByPath: jest.fn().mockReturnValue(mockFile),
        read: jest.fn().mockResolvedValue('# My Template\n{{title}}'),
      },
    } as any;
    const result = await getTemplateContents(app, 'Templates/Music.md');
    expect(result).toBe('# My Template\n{{title}}');
  });

  it('returns empty string for an empty file', async () => {
    const mockFile = Object.assign(new TFile(), { path: 'Templates/Empty.md' }) as any;
    const app = {
      vault: {
        getAbstractFileByPath: jest.fn().mockReturnValue(mockFile),
        read: jest.fn().mockResolvedValue(''),
      },
    } as any;
    const result = await getTemplateContents(app, 'Templates/Empty.md');
    expect(result).toBe('');
  });

  it('returns null when file does not exist', async () => {
    const app = {
      vault: {
        getAbstractFileByPath: jest.fn().mockReturnValue(null),
      },
    } as any;
    const result = await getTemplateContents(app, 'Templates/Missing.md');
    expect(result).toBeNull();
  });
});
