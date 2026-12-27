# Data migration and imports

The rewrite includes the complete supplied catalog and text export. Existing Coda row IDs remain stable track/content IDs; Coda's API wrappers and column-name lookups are removed from application code.

## What was preserved

| Source                    | Shipped normalized file | Preserved records                                                               |
| ------------------------- | ----------------------- | ------------------------------------------------------------------------------- |
| Old `data/all-songs.json` | `data/catalog.json`     | 200 tracks: 84 originals and 116 covers.                                        |
| Old `data/text.json`      | `data/content.json`     | 63 text entries, including game results, the introduction, and about-page copy. |

Every cover resolves to an original, and every original in the supplied catalog has at least one cover. Track names are retained for old name-based links. Spotify track IDs, album names, optional Wikipedia/YouTube links, colors, and all five alternate artwork URLs are retained.

The conversion makes these explicit repairs:

- Genres were reassigned for all 200 songs: a main genre followed by a subgenre, for example `["Metal", "Gothic Metal"]`. The sources are in [genres.md](genres.md).
- Artist names stored as JSON arrays become readable comma-separated artist names. The original full track name remains available.
- Whitney Houston — _How Will I Know_: background `CF8C6E` becomes `#CF8C6E`.
- Amy Winehouse — _The Girl From Ipanema_: accent `54C4D8` becomes `#54C4D8`.
- Coda's simple HTML formatting becomes plain text with line breaks. The app renders text directly instead of injecting HTML.
- Original/cover relationships use stable IDs instead of comparing display names at request time.

Artwork remains externally hosted. Keeping an existing URL does not guarantee that the remote provider will retain the image indefinitely.

## Import normalized JSON

Run commands from the project directory. `.env` supplies `DATABASE_PATH`; all relative arguments also resolve from this directory.

Reimport both shipped snapshots:

```sh
pnpm db:import
```

Import a normalized catalog and preserve all existing content:

```sh
pnpm db:import /absolute/path/catalog.json
```

Import both a normalized catalog and normalized content:

```sh
pnpm db:import /absolute/path/catalog.json /absolute/path/content.json
```

Use the shapes defined in `app/lib/models.ts`, with the shipped JSON files as examples. A cover's original must be included in the same catalog input. IDs and names must be unique in the input; text keys must be unique within their section. Spotify IDs must be 22 alphanumeric characters, colors must be six-digit hexadecimal values with `#`, and artwork/information links must use HTTPS without embedded credentials.

## Import from Coda

The optional Coda workflow is a local CLI command, not a publicly accessible import endpoint. It fetches all pages from both configured tables before updating SQLite.

Set these values in `.env`:

```dotenv
CODA_API_TOKEN=your-coda-api-token
CODA_SONG_DOC_ID=your-document-id
CODA_SONG_SONG_TABLE_ID=your-song-table-id
CODA_SONG_TEXT_TABLE_ID=your-text-table-id
```

Then run:

```sh
pnpm db:coda
```

The expected Coda columns are the ones in the supplied project: songs use `Track`/row name, `IsOriginal`, `Original`, `Spotify Track`, `Genre`, `Album`, `Image`, `Image Alt Link`, `Background-Color`, `Logo-Color`, `Wikipedia - Article`, `YouTube - Video`, `Info-Text`, and `Category`. Text entries use `Name`, `Key`, and `Text`; row order supplies the display position.

`scripts/lib/normalize-coda.ts` contains the Coda-specific conversion. The runtime reads normalized SQLite records and does not need Coda credentials. An import updates SQLite; it does not rewrite the shipped JSON snapshots. It takes the genres from Coda, so it replaces the main genre and subgenre with Coda's older values unless the `Genre` column there lists both, in this order. To initialize another installation with later content, transfer a database backup or provide updated normalized snapshots explicitly.

## Atomic updates and deletion behavior

Imports **upsert by stable ID**: new records are added and existing records are updated. Records absent from the input remain in the database. There is no automatic deletion, catalog replacement, or deletion synchronization with Coda.

Validation completes before writes start. Song and text updates are committed together. A validation error, conflicting name/key, or broken original relationship leaves the prior database intact. If an import runs inside an existing transaction, its savepoint also rolls back its own partial changes.

Running games are stored in visitors' cookies, not in the database. Metadata edits keep them playable. If an import changes which original a played cover belongs to, or removes the original/cover relationship, that game ends instead of revealing a different answer. The CLI reports processed records, not a count of newly inserted rows.

Imports change only the SQLite file they run against. A Vercel deployment reads `data/catalog.json` and `data/content.json` from the deployed commit; update and commit those files to change production content.

Renaming a track while retaining its ID updates that track. Creating a new ID with an existing track name, or a new text ID with an existing section/key, is rejected. A partial import also cannot convert an original into a cover while unchanged covers still reference it.

For deliberate removals, first make a backup and prepare a reviewed database change that also handles related covers and game records. Omitting a row from JSON or deleting it in Coda is intentionally insufficient to remove it locally.

See [database](database.md) for initialization, backup, restore, and deployment paths.
