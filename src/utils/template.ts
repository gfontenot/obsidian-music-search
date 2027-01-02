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
import { Release } from '../models/release.model';

export const DEFAULT_NOTE_TEMPLATE = `---
tags: []
artist: {{artist}}
title: {{title}}
genres: {{genres}}
album-art: {{coverUrl}}
album-type: {{releaseType}}
track-count: {{trackCount}}
release-date: {{date}}
release-year: {{year}}
disambiguation: {{disambiguation}}
mbid: {{mbid}}
artist-mbid: {{artistMbid}}
link-musicbrainz: {{mbUrl}}
link-discogs: {{discogsUrl}}
link-wikipedia: {{wikipediaUrl}}
---
{{coverEmbed}}
## Tracklist

{{trackList}}
`;

// Wraps a scalar value in double-quotes if it contains characters that would
// break YAML parsing (colons, hashes, brackets, etc.). Safe values are
// returned as-is. Internal backslashes and double-quotes are escaped.
function toYamlScalar(value: string): string {
  if (!value) return value;
  const needsQuoting =
    /[:#[{}\],|>!%@`&*'"\n\r]/.test(value) ||
    /^[-?~\s]/.test(value) ||
    /\s$/.test(value) ||
    /^(true|false|yes|no|on|off|null)$/i.test(value) ||
    /^\d+(\.\d+)?$/.test(value);
  if (!needsQuoting) return value;
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '') + '"';
}

// Renders items as a block-style YAML list, or an empty flow list.
export function yamlList(items: string[]): string {
  return items.length > 0
    ? '\n' + items.map(i => `  - ${toYamlScalar(i)}`).join('\n')
    : '[]';
}

// coverLinktext is how to refer to local cover art in wikilinks (usually just
// the file name); it defaults to the art's full vault path.
export function replaceVariables(
  template: string,
  release: Release,
  wikiLinkArtist = false,
  coverLinktext?: string,
): string {

  // Build tracklist string
  const trackList = release.tracks.length > 0
    ? release.tracks.map(t => `${t.number}. ${t.title}${t.duration ? ` (${t.duration})` : ''}`).join('\n')
    : '';

  // Build genres as YAML list or comma-separated
  const genresYaml = yamlList(release.genres);
  const genresInline = release.genres.join(', ');

  // coverEmbed: Obsidian wikilink for local paths, markdown image for remote URLs
  const coverIsRemote = /^https?:\/\//.test(release.coverUrl);
  const coverTarget = coverLinktext || release.coverUrl;
  const coverEmbed = release.coverUrl
    ? coverIsRemote
      ? `![](${release.coverUrl})`
      : `![[${coverTarget}]]`
    : '';

  // coverLink: wikilink for local paths (for frontmatter), plain URL for remote.
  // Wikilinks can only point at vault files, so remote art can't be linked.
  const coverLink = release.coverUrl && !coverIsRemote
    ? `[[${coverTarget}]]`
    : release.coverUrl;

  const vars: Record<string, string> = {
    // YAML block values — not escaped, must be used as-is in the template
    // No longer documented. Kept so older templates still produce valid YAML.
    tags: '[]',
    genres: genresYaml,
    trackList,
    coverEmbed,
    trackCount: String(release.trackCount),
    // Scalar values — escaped so they're safe in YAML frontmatter
    title: toYamlScalar(release.title),
    artist: wikiLinkArtist ? toYamlScalar(`[[${release.artist}]]`) : toYamlScalar(release.artist),
    artistMbid: toYamlScalar(release.artistMbid),
    date: toYamlScalar(release.date),
    year: toYamlScalar(release.year),
    country: toYamlScalar(release.country),
    label: toYamlScalar(release.label),
    catalogNumber: toYamlScalar(release.catalogNumber),
    format: toYamlScalar(release.format),
    genresInline: toYamlScalar(genresInline),
    coverUrl: toYamlScalar(release.coverUrl),
    coverLink: toYamlScalar(coverLink),
    mbid: toYamlScalar(release.mbid),
    mbUrl: toYamlScalar(release.mbUrl),
    discogsUrl: toYamlScalar(release.discogsUrl),
    wikipediaUrl: toYamlScalar(release.wikipediaUrl),
    releaseGroupMbid: toYamlScalar(release.releaseGroupMbid),
    releaseType: toYamlScalar(release.releaseType),
    status: toYamlScalar(release.status),
    barcode: toYamlScalar(release.barcode),
    disambiguation: toYamlScalar(release.disambiguation),
  };

  const now = new Date();
  return template.replace(/\{\{([^}]+)\}\}/g, (_match, key: string) => {
    const trimmed = key.trim();
    if (trimmed === 'DATE' || trimmed.startsWith('DATE:')) {
      const fmt = trimmed === 'DATE' ? 'YYYY-MM-DD' : trimmed.slice(5);
      return toYamlScalar(formatDate(now, fmt));
    }
    return vars[trimmed] !== undefined ? vars[trimmed] : '';
  });
}

function formatDate(date: Date, format: string): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return format
    .replace('YYYY', String(date.getFullYear()))
    .replace('MM', pad(date.getMonth() + 1))
    .replace('DD', pad(date.getDate()))
    .replace('HH', pad(date.getHours()))
    .replace('mm', pad(date.getMinutes()))
    .replace('ss', pad(date.getSeconds()));
}

// Returns null if there's no file at the path, so callers can tell a missing
// template apart from an empty one.
export async function getTemplateContents(app: App, templatePath: string): Promise<string | null> {
  if (!templatePath) return null;
  const file = app.vault.getAbstractFileByPath(templatePath);
  if (file instanceof TFile) {
    return await app.vault.read(file);
  }
  return null;
}

export function makeFileName(template: string, release: Release): string {
  const rawVars: Record<string, string> = {
    title: release.title,
    artist: release.artist,
    artistMbid: release.artistMbid,
    year: release.year,
    date: release.date,
    country: release.country,
    label: release.label,
    catalogNumber: release.catalogNumber,
    format: release.format,
    releaseType: release.releaseType,
    status: release.status,
    barcode: release.barcode,
    disambiguation: release.disambiguation,
    mbid: release.mbid,
    releaseGroupMbid: release.releaseGroupMbid,
  };

  const now = new Date();
  const name = template.replace(/\{\{([^}]+)\}\}/g, (_match, key: string) => {
    const trimmed = key.trim();
    if (trimmed === 'DATE' || trimmed.startsWith('DATE:')) {
      const fmt = trimmed === 'DATE' ? 'YYYY-MM-DD' : trimmed.slice(5);
      return formatDate(now, fmt);
    }
    return rawVars[trimmed] ?? '';
  });

  return sanitizeFileName(name);
}

// Removes characters that aren't allowed in file names on common platforms
// (\ / : * ? " < > |) or that break Obsidian links to the file (# ^ [ ] |).
export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|#^[\]]/g, '').trim();
}
