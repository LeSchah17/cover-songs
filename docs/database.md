# Local database

The app uses Node's built-in `node:sqlite` driver. There is no database server, ORM, or native database package to install. Use the Node 24 and pnpm versions specified in `package.json` and run commands from the project directory.

## Files and initialization

| Path                         | Purpose                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------ |
| `data/cover-songs.sqlite`    | Default writable application database.                                         |
| `data/catalog.json`          | Normalized initial catalog: 200 tracks, including 84 originals and 116 covers. |
| `data/content.json`          | The 63 imported text entries, stored as plain text.                            |
| `app/lib/database.server.ts` | Schema, initialization, validation, and atomic imports.                        |
| `app/lib/catalog.server.ts`  | Catalog queries and original/cover pairing.                                    |
| `app/lib/game.server.ts`     | Game selection, answers, scores, and expiration.                               |

Set `DATABASE_PATH` in `.env` to change the database location. Relative paths resolve from the directory where the app is started. The default is:

```dotenv
DATABASE_PATH=data/cover-songs.sqlite
```

The first database access creates its parent directory, schema, and initial data in one transaction. It can also be initialized explicitly:

```sh
pnpm db:init
```

An existing database is opened without importing the seed files again. Editing a JSON file does not change an already initialized database; run an import explicitly. The build does not create or access a database. Keep both JSON files available for first initialization, including on the production server.

## Schema

| Table         | Stored data and constraints                                                                                                                                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `songs`       | Stable track ID, artist/title, original/cover classification, original-song reference, album, genres, Spotify ID, artwork URLs, colors, and optional information links. Names are unique. Every cover references an existing original. |
| `content`     | Stable entry ID, section, key, plain text, and display position. Keys are unique within their section.                                                                                                                                 |
| `games`       | Opaque random ID, current round, and creation time.                                                                                                                                                                                    |
| `game_rounds` | Seven selected recordings and their comparison partners, the authoritative answer, and the first submitted guess. Deleting a game also deletes its rounds.                                                                             |

Foreign keys are enabled for every connection. WAL mode allows readers to continue during writes; a five-second busy timeout handles short write contention. Schema version 1 is recorded with `PRAGMA user_version`. A database from a newer app version is rejected instead of being opened with an older schema implementation.

Game mutations run in transactions. A standalone game read uses one SQLite snapshot so a concurrent import cannot remove its rounds halfway through the response. Each game uses seven different original-song families, expires 24 hours after creation, and survives a page reload. Starting games cleans up at most 1,000 expired games at a time. Expired games cannot be played even before physical cleanup occurs.

The browser receives the current question without its classification or future questions. Repeated answer submissions cannot change the first answer. The round number and game ID prevent old forms from advancing a different round or a replacement game.

## Back up

Choose a new filename for every backup:

```sh
pnpm db:backup backups/cover-songs-2026-11-17.sqlite
```

The command uses SQLite's backup API, so it includes committed data still in the WAL file and can run while the app is serving requests. It creates parent directories and refuses to overwrite an existing destination. A failed backup removes its incomplete destination file.

Do not copy only the main database file while the app is running: recent committed changes may still be in the adjacent `-wal` file.

## Restore

1. Stop every app or CLI process using the database.
2. Copy the backup to a **new database filename**, keeping the current database and its sidecar files together as a rollback copy. For example:

   ```sh
   cp -n backups/cover-songs-2026-11-17.sqlite data/cover-songs-restored.sqlite
   ```

3. Set `DATABASE_PATH=data/cover-songs-restored.sqlite` in `.env`.
4. Run `pnpm db:init` to confirm the restored database opens and reports the expected track counts, then restart the app.

A new filename avoids accidentally pairing the restored database with stale WAL or shared-memory files. Restore the matching application version if the backup has a newer schema.

## Deployment boundary

Run this app as a Node server with a persistent, writable **local** directory for the database. Keep it outside `public/` and retain it when deploying a new build. For a container, mount that directory as a persistent volume. Use one application instance per database for this project; a shared network filesystem or separate databases on multiple instances will not provide the same shared game state.

SQLite files and their sidecars are excluded from version control. Spotify playback and remote artwork still need an internet connection; the database stores metadata, not audio or image files.

See [data migration](data-migration.md) for imports and [dependency policy](dependency-policy.md) for the pinned runtime.
