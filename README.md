# Music Search

An [Obsidian](https://obsidian.md) plugin that searches the [MusicBrainz](https://musicbrainz.org) database and creates structured notes for music releases.

## Features

- Search for albums, EPs, singles, and other releases with live results as you type, by artist, title, or both
- Rich metadata: genres, tracklist, release date, cover art, MusicBrainz/Discogs/Wikipedia links
- Optionally downloads cover art locally to your vault
- Fully customisable note output via template variables, custom frontmatter fields, or a full template file

## Usage

Open the command palette and run **Search music release**, or click the music note ribbon icon.

1. **Pick an artist.** Start typing to see matching artists from MusicBrainz, or choose **Any artist** (or press Enter on an empty field) to search by title only.
2. **Pick a release.** With an artist chosen, their releases are listed newest first; type to narrow them down. Without an artist, type a release title.
3. **Pick an edition** (if edition selection is enabled in settings).

The plugin fetches full release details and creates a note in your configured folder.

## Settings

| Setting | Description |
|---|---|
| Note destination folder | Where new notes are saved. Leave empty for the vault root. |
| Note file name template | Template for the note filename. Supports all `{{variables}}`. Default: `{{artist}} - {{title}}` |
| Tags | Comma-separated tags added to every note's frontmatter. |
| Album art folder | Folder to save downloaded cover images. When set, `{{coverUrl}}` and `{{coverEmbed}}` resolve to the local vault path instead of a remote URL. Leave empty to use remote URLs. |
| Open note after creation | Automatically open the newly created note. |
| Show cover art in search results | Display album artwork in the release picker. |

### Note Template

Two modes are available, selectable via the **Note Template** tab in settings:

**Custom Fields** — Extends the built-in default template with additional frontmatter fields. Each field can use `{{variables}}` in its value. This is the right choice if you just want to add a few extra properties.

**Template File** — Points to a Markdown file in your vault that is used as the full note template. All `{{variables}}` are substituted. Use this for complete control over note structure.

## Template Variables

| Variable | YAML type | Description |
|---|---|---|
| `{{title}}` | string | Album/release title |
| `{{artist}}` | string | Artist name(s) |
| `{{artistMbid}}` | string | Artist MusicBrainz ID |
| `{{year}}` | string | First release year (e.g. `"1997"`) |
| `{{date}}` | string | First release date (e.g. `1997-05-21`) |
| `{{trackCount}}` | number | Number of tracks |
| `{{trackList}}` | string | Formatted tracklist — use in the note body, not frontmatter |
| `{{genres}}` | string[] | Genres as a YAML list |
| `{{genresInline}}` | string | Genres as a comma-separated string |
| `{{coverUrl}}` | string | Cover art URL, or local vault path if art folder is configured |
| `{{coverEmbed}}` | string | Embedded cover art: `![[path]]` for local files, `![](url)` for remote — use in the note body, not frontmatter |
| `{{mbid}}` | string | MusicBrainz release group ID |
| `{{releaseGroupMbid}}` | string | MusicBrainz release group ID (alias for `{{mbid}}`) |
| `{{mbUrl}}` | string | MusicBrainz release group URL |
| `{{discogsUrl}}` | string | Discogs master release URL |
| `{{wikipediaUrl}}` | string | Wikipedia article URL |
| `{{releaseType}}` | string | Release type (Album, Single, EP, etc.) |
| `{{disambiguation}}` | string | Disambiguation comment |
| `{{tags}}` | string[] | Custom tags from settings |
| `{{DATE}}` | string | Current date in `YYYY-MM-DD` format |
| `{{DATE:FORMAT}}` | string | Current date in a custom format, e.g. `{{DATE:DD/MM/YYYY}}`. Tokens: `YYYY`, `MM`, `DD`, `HH`, `mm`, `ss` |

## Default Template

When no template file is set and no custom fields are configured, the plugin generates a note like this:

```markdown
---
tags: []
artist: Radiohead
title: OK Computer
genres:
  - alternative rock
  - art rock
album-art: "https://coverartarchive.org/..."
album-type: Album
track-count: 12
release-date: 1997-05-21
release-year: "1997"
disambiguation:
mbid: a7ccb528-da8a-11e8-b9e4-005056ad73f4
artist-mbid: a74b1b7f-71a5-4011-9441-d0b5e4122711
link-musicbrainz: "https://musicbrainz.org/release-group/..."
link-discogs: "https://www.discogs.com/master/..."
link-wikipedia: "https://en.wikipedia.org/wiki/OK_Computer"
---
![[Radiohead - OK Computer.jpg]]
## Tracklist

1. Airbag (4:44)
2. Paranoid Android (6:23)
...
```

## Data Sources

- **[MusicBrainz](https://musicbrainz.org)** — release metadata, genres, URL relations
- **[Cover Art Archive](https://coverartarchive.org)** — album artwork
- **[Wikidata](https://www.wikidata.org)** / **[Wikipedia](https://en.wikipedia.org)** — Wikipedia article links via Wikidata sitelinks

## Development

```sh
npm install
npm test
npm run build
```

Tests use [Jest](https://jestjs.io) with [ts-jest](https://kulshekhar.github.io/ts-jest/).

## Releasing

Obsidian reads the latest version from `manifest.json` on `main`, then downloads `main.js`, `manifest.json`, and `styles.css` from the GitHub Release whose tag matches that version exactly. A version isn't installable until that release exists.

1. Bump the version from a clean working tree:

   ```sh
   npm version minor   # or patch / major
   ```

   This updates `package.json`, `package-lock.json`, `manifest.json`, and `versions.json`, then commits as `Bump version: X.Y.Z` and creates the tag `X.Y.Z` (no `v` prefix).

2. Optionally, add release notes to the bump commit's body. They become the GitHub Release notes:

   ```sh
   git commit --amend
   git tag -f X.Y.Z
   ```

3. Push the commit and the tag:

   ```sh
   git push && git push origin X.Y.Z
   ```

4. Publish the GitHub Release (requires the [GitHub CLI](https://cli.github.com)):

   ```sh
   npm run release -- "Short release title"
   ```

   This checks that the versions agree, the tree is clean, and the tag is pushed. It then runs the tests and a production build, and creates the release `X.Y.Z: Short release title` with the three plugin files attached.

If a release raises `minAppVersion`, change it in `manifest.json` before running `npm version`, so `versions.json` records the new minimum.

## License

AGPL-3.0. See [LICENSE](LICENSE).
