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

import { requestUrl } from 'obsidian';
import { Artist, Edition, Release, Track, formatDuration } from '../models/release.model';

const MB_API_BASE = 'https://musicbrainz.org/ws/2';
const COVER_ART_BASE = 'https://coverartarchive.org';
const USER_AGENT = 'ObsidianMusicSearch/1.0.0 (https://codeberg.org/gfontenot/obsidian-music-search)';

export interface ReleaseSearchQuery {
  /** Restrict results to this artist's MBID. Omit to search all artists. */
  artistId?: string;
  /** Release title text. With an artistId and no text, lists the artist's releases. */
  text: string;
}

interface MBArtistSearchResult {
  artists: MBArtistItem[];
}

interface MBArtistItem {
  id: string;
  name: string;
  disambiguation?: string;
  type?: string;
  country?: string;
  'life-span'?: { begin?: string };
}

interface MBReleaseGroupBrowseResult {
  'release-groups': MBReleaseGroupItem[];
}

interface MBReleaseGroupSearchResult {
  'release-groups': MBReleaseGroupItem[];
  count: number;
  offset: number;
}

interface MBReleaseGroupItem {
  id: string;
  title: string;
  'first-release-date'?: string;
  'primary-type'?: string;
  'secondary-types'?: string[];
  disambiguation?: string;
  'artist-credit'?: MBArtistCredit[];
  genres?: MBGenre[];
  tags?: MBTag[];
  releases?: MBReleaseStub[];
  relations?: MBUrlRelation[];
  score?: number;
}

interface MBUrlRelation {
  type: string;
  'target-type': string;
  url: {
    resource: string;
  };
}

interface MBReleaseStub {
  id: string;
  title: string;
  date?: string;
  status?: string;
  media?: MBMedium[];
  country?: string;
  disambiguation?: string;
}

interface MBLabelInfo {
  label?: { name?: string } | null;
  'catalog-number'?: string | null;
}

interface MBReleaseDetail extends MBReleaseStub {
  barcode?: string | null;
  'label-info'?: MBLabelInfo[];
}

interface MBArtistCredit {
  artist: {
    id: string;
    name: string;
    'sort-name': string;
  };
  name?: string;
  joinphrase?: string;
}

interface MBMedium {
  format?: string;
  'track-count': number;
  tracks?: MBTrack[];
}

interface MBTrack {
  number: string;
  title: string;
  length?: number;
  position: number;
}

interface MBGenre {
  name: string;
  count: number;
}

interface MBTag {
  name: string;
  count: number;
}

// MusicBrainz allows roughly one request per second per client. Requests are
// spaced out by reserving the next free slot before each fetch.
let minRequestIntervalMs = 1000;
let nextRequestSlot = 0;

/** Test hook: change the spacing between MusicBrainz requests. */
export function setMinRequestInterval(ms: number): void {
  minRequestIntervalMs = ms;
  nextRequestSlot = 0;
}

async function waitForRequestSlot(): Promise<void> {
  const now = Date.now();
  const wait = Math.max(0, nextRequestSlot - now);
  nextRequestSlot = Math.max(now, nextRequestSlot) + minRequestIntervalMs;
  if (wait > 0) await new Promise(resolve => activeWindow.setTimeout(resolve, wait));
}

/** Push every later request back, e.g. after the server asks us to slow down. */
function delayNextRequest(ms: number): void {
  nextRequestSlot = Math.max(nextRequestSlot, Date.now() + ms);
}

const MAX_RETRIES = 3;

/** Thrown when a search is cancelled because newer input replaced it. */
export class SearchCancelledError extends Error {
  constructor() {
    super('Search cancelled');
    this.name = 'SearchCancelledError';
  }
}

function retryAfterMs(headers: Record<string, string> | undefined, attempt: number): number {
  const header = Object.entries(headers ?? {})
    .find(([key]) => key.toLowerCase() === 'retry-after')?.[1];
  const seconds = header ? Number(header) : NaN;
  const backoff = minRequestIntervalMs * 2 ** attempt;
  return Number.isFinite(seconds) ? Math.max(seconds * 1000, backoff) : backoff;
}

/**
 * GET a MusicBrainz URL. When MusicBrainz is overloaded it answers 503 with
 * a Retry-After header; those requests are retried with growing delays.
 * A cancelled `signal` stops the request before it is (re)sent.
 */
async function mbFetch(url: string, signal?: AbortSignal): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new SearchCancelledError();
    await waitForRequestSlot();
    if (signal?.aborted) throw new SearchCancelledError();

    const response = await requestUrl({
      url,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'application/json',
      },
      throw: false,
    });

    if (response.status === 503 && attempt < MAX_RETRIES) {
      delayNextRequest(retryAfterMs(response.headers, attempt));
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`MusicBrainz API error: ${response.status}`);
    }
    return response.json;
  }
}

const LUCENE_SPECIAL = /[+\-!(){}[\]^"~*?:\\/&|]/g;

/**
 * Turn free text into a Lucene term group that tolerates a half-typed last
 * word: "ok comp" becomes (ok comp*).
 */
export function buildTextQuery(text: string): string {
  const tokens = text
    .trim()
    .split(/\s+/)
    .map(t => t.replace(LUCENE_SPECIAL, '\\$&'))
    .filter(Boolean);
  if (tokens.length === 0) return '';
  tokens[tokens.length - 1] += '*';
  return `(${tokens.join(' ')})`;
}

export function buildReleaseQuery(query: ReleaseSearchQuery): string {
  const parts: string[] = [];
  if (query.artistId) parts.push(`arid:${query.artistId}`);
  const text = buildTextQuery(query.text);
  if (text) parts.push(`releasegroup:${text}`);
  return parts.join(' AND ');
}

export async function searchArtists(text: string, signal?: AbortSignal): Promise<Artist[]> {
  const q = buildTextQuery(text);
  if (!q) return [];
  const url = `${MB_API_BASE}/artist?query=${encodeURIComponent(`artist:${q}`)}&limit=10&fmt=json`;
  const data = await mbFetch(url, signal) as MBArtistSearchResult;
  return (data.artists || []).map(a => ({
    mbid: a.id,
    name: a.name,
    disambiguation: a.disambiguation || '',
    type: a.type || '',
    country: a.country || '',
    beginYear: a['life-span']?.begin?.substring(0, 4) || '',
  }));
}

/**
 * Live release search. Results carry no coverUrl: the picker loads
 * thumbnails straight from the Cover Art Archive (see releaseGroupThumbUrl),
 * and the real cover is resolved when the release details are fetched.
 */
export async function searchReleases(query: ReleaseSearchQuery, signal?: AbortSignal): Promise<Release[]> {
  if (query.artistId && !query.text.trim()) {
    return browseArtistReleases(query.artistId, signal);
  }

  const lucene = buildReleaseQuery(query);
  if (!lucene) return [];
  const url = `${MB_API_BASE}/release-group?query=${encodeURIComponent(lucene)}&limit=25&fmt=json&inc=artist-credits+genres`;
  const data = await mbFetch(url, signal) as MBReleaseGroupSearchResult;

  return Promise.all(
    (data['release-groups'] || []).map(rg => mapMBReleaseGroup(rg, '', false))
  );
}

async function browseArtistReleases(artistId: string, signal?: AbortSignal): Promise<Release[]> {
  const url = `${MB_API_BASE}/release-group?artist=${encodeURIComponent(artistId)}&limit=100&fmt=json&inc=artist-credits+genres`;
  const data = await mbFetch(url, signal) as MBReleaseGroupBrowseResult;
  const releases = await Promise.all(
    (data['release-groups'] || []).map(rg => mapMBReleaseGroup(rg, '', false))
  );
  // Newest first
  return releases.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Direct Cover Art Archive thumbnail for a release group (redirects, or 404s if none). */
export function releaseGroupThumbUrl(releaseGroupMbid: string): string {
  return `${COVER_ART_BASE}/release-group/${releaseGroupMbid}/front-250`;
}

function deriveFormat(media: MBMedium[]): string {
  if (!media || media.length === 0) return 'Unknown';
  const counts = new Map<string, number>();
  for (const medium of media) {
    const fmt = medium.format || 'Unknown';
    counts.set(fmt, (counts.get(fmt) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([fmt, n]) => n === 1 ? fmt : `${n}× ${fmt}`)
    .join(' + ');
}

export async function getEditions(releaseGroupMbid: string, groupCoverUrl = ''): Promise<Edition[]> {
  const url = `${MB_API_BASE}/release-group/${releaseGroupMbid}?fmt=json&inc=releases+media`;
  const data = await mbFetch(url) as MBReleaseGroupItem;
  const releases = data.releases || [];

  const mapped = await Promise.all(
    releases.map(async (r): Promise<Edition> => {
      const media = r.media || [];
      const releaseCoverUrl = await getCoverArtUrl(r.id, 'release');
      return {
        mbid: r.id,
        title: r.title,
        date: r.date || '',
        year: r.date ? r.date.substring(0, 4) : '',
        status: r.status || '',
        format: deriveFormat(media),
        trackCount: media.reduce((sum, m) => sum + (m['track-count'] || 0), 0),
        mediaCount: media.length,
        country: r.country || '',
        disambiguation: r.disambiguation || '',
        coverUrl: releaseCoverUrl || groupCoverUrl,
      };
    })
  );

  return mapped.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export async function getReleaseDetails(releaseGroupMbid: string, existingCoverUrl = '', selectedReleaseId?: string): Promise<Release> {
  const url = `${MB_API_BASE}/release-group/${releaseGroupMbid}?fmt=json&inc=artist-credits+releases+genres+tags+url-rels`;
  const data = await mbFetch(url) as MBReleaseGroupItem;

  // Find the primary release to get the tracklist
  const releases = data.releases || [];
  const primaryRelease = selectedReleaseId
    ? (releases.find(r => r.id === selectedReleaseId) ?? pickPrimaryRelease(releases))
    : pickPrimaryRelease(releases);

  let tracks: Track[] = [];
  let trackCount = 0;
  let editionDetails: EditionDetails = {
    country: '', status: '', barcode: '', format: '', label: '', catalogNumber: '',
  };

  if (primaryRelease) {
    const releaseUrl = `${MB_API_BASE}/release/${primaryRelease.id}?fmt=json&inc=recordings+labels`;
    const releaseData = await mbFetch(releaseUrl) as MBReleaseDetail;
    const media = releaseData.media || [];
    editionDetails = mapEditionDetails(releaseData);

    trackCount = media.reduce((sum, m) => sum + (m['track-count'] || 0), 0);

    let trackNum = 1;
    for (const medium of media) {
      for (const t of (medium.tracks || [])) {
        tracks.push({
          number: t.number || String(trackNum),
          title: t.title,
          duration: t.length ? formatDuration(t.length) : '',
          durationMs: t.length || 0,
        });
        trackNum++;
      }
    }
  }

  const relations = data.relations || [];
  const discogsUrl = extractUrlRelation(relations, 'discogs');
  const wikidataUrl = extractUrlRelation(relations, 'wikidata');
  const wikipediaUrl = wikidataUrl ? await getWikipediaUrl(wikidataUrl) : '';

  // Try release-specific cover art first, fall back to release-group art
  let coverUrl = existingCoverUrl;
  if (selectedReleaseId) {
    const releaseCoverUrl = await getCoverArtUrl(selectedReleaseId, 'release');
    if (releaseCoverUrl) coverUrl = releaseCoverUrl;
  }

  const release = await mapMBReleaseGroup(data, coverUrl);
  return {
    ...release,
    ...editionDetails,
    tracks,
    trackCount: trackCount || release.trackCount,
    discogsUrl,
    wikipediaUrl,
  };
}

type EditionDetails = Pick<Release, 'country' | 'status' | 'barcode' | 'format' | 'label' | 'catalogNumber'>;

// Joins the distinct, non-empty values, e.g. for a release on several labels.
function joinUnique(values: (string | null | undefined)[]): string {
  return Array.from(new Set(values.map(v => v?.trim()).filter((v): v is string => !!v))).join(', ');
}

// Details that belong to the chosen edition rather than the release group.
function mapEditionDetails(r: MBReleaseDetail): EditionDetails {
  const media = r.media || [];
  const labelInfo = r['label-info'] || [];
  return {
    country: r.country || '',
    status: r.status || '',
    barcode: r.barcode || '',
    format: media.length > 0 ? deriveFormat(media) : '',
    label: joinUnique(labelInfo.map(li => li.label?.name)),
    catalogNumber: joinUnique(labelInfo.map(li => li['catalog-number'])),
  };
}

function extractUrlRelation(relations: MBUrlRelation[], type: string): string {
  return relations.find(r => r['target-type'] === 'url' && r.type === type)?.url?.resource || '';
}

async function getWikipediaUrl(wikidataUrl: string): Promise<string> {
  try {
    const entityId = wikidataUrl.split('/').pop();
    if (!entityId) return '';
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${entityId}&props=sitelinks/urls&sitefilter=enwiki&format=json&origin=*`;
    const response = await requestUrl({
      url,
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
      throw: false,
    });
    if (response.status < 200 || response.status >= 300) return '';
    const data = response.json as {
      entities: Record<string, { sitelinks?: { enwiki?: { url: string } } }>;
    };
    return data.entities[entityId]?.sitelinks?.enwiki?.url || '';
  } catch {
    return '';
  }
}

function pickPrimaryRelease(releases: MBReleaseStub[]): MBReleaseStub | undefined {
  const official = releases.filter(r => r.status === 'Official');
  const pool = official.length > 0 ? official : releases;
  return pool.slice().sort((a, b) => {
    const da = a.date || '';
    const db = b.date || '';
    return da < db ? -1 : da > db ? 1 : 0;
  })[0];
}

async function getCoverArtUrl(mbid: string, type: 'release-group' | 'release' = 'release-group'): Promise<string> {
  try {
    const url = `${COVER_ART_BASE}/${type}/${mbid}`;
    const response = await requestUrl({
      url,
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
      throw: false,
    });
    if (response.status >= 200 && response.status < 300) {
      const data = response.json as { images: Array<{ front: boolean; image: string; thumbnails: { small: string; large: string } }> };
      const front = data.images?.find(img => img.front);
      if (front) {
        return front.thumbnails?.large || front.thumbnails?.small || front.image;
      }
    }
  } catch {
    // Cover art not available
  }
  return '';
}

async function mapMBReleaseGroup(rg: MBReleaseGroupItem, existingCoverUrl = '', fetchCover = true): Promise<Release> {
  const artistCredit = rg['artist-credit'] || [];
  const artist = artistCredit
    .map(ac => (ac.name || ac.artist?.name || '') + (ac.joinphrase || ''))
    .join('') || 'Unknown Artist';

  const artistMbid = artistCredit[0]?.artist?.id || '';

  const releaseType = [
    rg['primary-type'],
    ...(rg['secondary-types'] || []),
  ].filter(Boolean).join(' + ') || '';

  const allGenres = [
    ...(rg.genres || []),
    ...(rg.tags || []),
  ];
  const genreMap = new Map<string, number>();
  for (const g of allGenres) {
    genreMap.set(g.name, (genreMap.get(g.name) || 0) + g.count);
  }
  const genres = Array.from(genreMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name]) => name);

  const date = rg['first-release-date'] || '';
  const year = date ? date.substring(0, 4) : '';

  let coverUrl = existingCoverUrl;
  if (!coverUrl && fetchCover && rg.id) {
    coverUrl = await getCoverArtUrl(rg.id);
  }

  return {
    mbid: rg.id,
    title: rg.title,
    artist,
    artistMbid,
    date,
    year,
    country: '',
    label: '',
    catalogNumber: '',
    format: '',
    trackCount: 0,
    tracks: [],
    genres,
    coverUrl,
    releaseGroupMbid: rg.id,
    releaseType,
    status: '',
    barcode: '',
    disambiguation: rg.disambiguation || '',
    mbUrl: `https://musicbrainz.org/release-group/${rg.id}`,
    discogsUrl: '',
    wikipediaUrl: '',
  };
}
