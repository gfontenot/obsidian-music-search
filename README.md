# Music Search

An [Obsidian](https://obsidian.md) plugin that searches the [MusicBrainz](https://musicbrainz.org) database and creates structured notes for music releases.

## Features

- Search for albums, EPs, singles, and other releases with live results as you type, by artist, title, or both
- Rich metadata: genres, tracklist, release date, cover art, MusicBrainz/Discogs/Wikipedia links
- Optionally downloads cover art locally to your vault
- Fully customisable note output via a template file, with a one-click starting point based on the default template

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
| Note file name template | Template for the note filename. Supports `{{title}}`, `{{artist}}`, `{{artistMbid}}`, `{{year}}`, `{{date}}`, `{{releaseType}}`, `{{disambiguation}}`, `{{mbid}}`, `{{releaseGroupMbid}}`, `{{format}}`, `{{label}}`, `{{catalogNumber}}`, `{{country}}`, `{{barcode}}`, `{{status}}`, `{{DATE}}`, and `{{DATE:FORMAT}}`. Characters that aren't allowed in file names or links (`\ / : * ? " < > \| # ^ [ ]`) are removed. Default: `{{artist}} - {{title}}` |
| Open note after creation | Automatically open the newly created note. |
| Album art folder | Folder to save downloaded cover images. When set, `{{coverUrl}}` resolves to the local vault path, and `{{coverLink}}` and `{{coverEmbed}}` link to the local file instead of a remote URL. Leave empty to use remote URLs. |
| Show cover art in search results | Display album artwork in the release picker. |
| Edition selection | After picking a release, choose the exact edition (CD, vinyl, digital, etc.). When off, the earliest official edition is used. |
| Template file | Markdown file in your vault used as the note template. Leave empty to use the default template. |
| Create template file | Saves the default template to a file in your vault and makes it your template. Only shown when you don't already have a template file. See [Note Template](#note-template). |

### Note Template

Notes are generated from your template file if one is set, or from the [default template](#default-template) otherwise. All `{{variables}}` in the template are substituted.

To customise notes, click **Create** next to **Create template file** in settings, or run **Create note template file** from the command palette. You'll be asked for a path. The default template is saved there and becomes your template. Existing files are never overwritten.

To add tags or extra frontmatter fields to every note, add them to your template file, e.g. `tags: [music, albums]`.

#### Upgrading from custom fields, tags, and link artist name settings

Earlier versions had separate **Custom fields**, **Tags**, and **Link artist name** settings. If you used them, you'll be asked to migrate the next time you search, or you can migrate from the **Note template** section in settings:

- If you were using the default template, migrating creates a template file containing your custom fields, tags, and `{{artistLink}}` if you had artist links on.
- If you were using your own template file, migrating replaces `{{tags}}` with your tags, and `{{artist}}` with `{{artistLink}}` if you had artist links on.

Either way, your notes come out the same as before. You can also discard the old settings instead.

## Template Variables

Variables starting with "Edition" come from the edition you pick, or from the earliest official edition when edition selection is off.

| Variable | YAML type | Description |
|---|---|---|
| `{{title}}` | string | Album/release title |
| `{{artist}}` | string | Artist name(s) |
| `{{artistLink}}` | string | Artist name as a wikilink (`"[[Radiohead]]"`) |
| `{{artistMbid}}` | string | Artist MusicBrainz ID |
| `{{year}}` | string | First release year (e.g. `"1997"`) |
| `{{date}}` | string | First release date (e.g. `1997-05-21`) |
| `{{trackCount}}` | number | Number of tracks |
| `{{trackList}}` | string | Formatted tracklist — use in the note body, not frontmatter |
| `{{genres}}` | string[] | Genres as a YAML list |
| `{{genresInline}}` | string | Genres as a comma-separated string |
| `{{coverUrl}}` | string | Cover art URL, or local vault path if art folder is configured |
| `{{coverLink}}` | string | Cover art as a wikilink (`"[[name.jpg]]"`) when the art folder is configured, or the remote URL otherwise. Links use the file name, or the full path if the name isn't unique in your vault |
| `{{coverEmbed}}` | string | Embedded cover art: `![[name.jpg]]` for local files (the full path if the name isn't unique), `![](url)` for remote — use in the note body, not frontmatter |
| `{{mbid}}` | string | MusicBrainz release group ID |
| `{{releaseGroupMbid}}` | string | MusicBrainz release group ID (alias for `{{mbid}}`) |
| `{{mbUrl}}` | string | MusicBrainz release group URL |
| `{{discogsUrl}}` | string | Discogs master release URL |
| `{{wikipediaUrl}}` | string | Wikipedia article URL |
| `{{releaseType}}` | string | Release type (Album, Single, EP, etc.) |
| `{{disambiguation}}` | string | Disambiguation comment |
| `{{format}}` | string | Edition format, e.g. `CD` or `2× 12" Vinyl + CD` |
| `{{label}}` | string | Edition record label(s), comma-separated |
| `{{catalogNumber}}` | string | Edition catalog number(s), comma-separated |
| `{{country}}` | string | Edition release country code (e.g. `GB`) |
| `{{barcode}}` | string | Edition barcode |
| `{{status}}` | string | Edition status (Official, Promotion, Bootleg, etc.) |
| `{{DATE}}` | string | Current date in `YYYY-MM-DD` format |
| `{{DATE:FORMAT}}` | string | Current date in a custom format, e.g. `{{DATE:DD/MM/YYYY}}`. Tokens: `YYYY`, `MM`, `DD`, `HH`, `mm`, `ss` |

## Default Template

When no template file is set, the plugin generates a note like this:

```markdown
---
tags: []
artist: Radiohead
title: OK Computer
genres:
  - alternative rock
  - art rock
album-art: "[[Radiohead - OK Computer.jpg]]"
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
