# Local database

The app uses Node's built-in `node:sqlite` driver. There is no database server, ORM, or native database package to install. Use the Node 24 and pnpm versions specified in `package.json` and run commands from the project directory.

## Files and initialization

| Path                         | Purpose                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------ |
| `data/cover-songs.sqlite`    | Default writable application database.                                         |
| `data/catalog.json`          | Normalized initial catalog: 731 tracks, including 305 originals and 426 covers. |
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

An existing database is opened without importing the seed files again. Editing a JSON file does not change an already initialized database; run an import explicitly. The build does not create or access a database. The seed files are bundled into the server build, so a fresh database can always be created.

On Vercel (`VERCEL` is set and `DATABASE_PATH` is not), each server instance builds an in-memory copy of the bundled catalogue on its first request. Production content there comes only from `data/catalog.json` and `data/content.json` in the deployed commit; see [Vercel](vercel.md).

## Schema

| Table         | Stored data and constraints                                                                                                                                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `songs`       | Stable track ID, artist/title, original/cover classification, original-song reference, album, genres, Spotify ID, artwork URLs, colors, and optional information links. Names are unique. Every cover references an existing original. |
| `content`     | Stable entry ID, section, key, plain text, and display position. Keys are unique within their section.                                                                                                                                 |

Foreign keys are enabled for every connection. WAL mode allows readers to continue during writes; a five-second busy timeout handles short write contention. Schema version 2 is recorded with `PRAGMA user_version`. A database from a newer app version is rejected instead of being opened with an older schema implementation.

Version 2 removed the `games` and `game_rounds` tables. Opening a version 1 database drops them and keeps every song and text.

## Game state

A game is not stored in SQLite. Its complete state (seven recordings with their comparison partners, the answers given, and the current round) travels in the `cover-game` cookie, encrypted and authenticated with AES-256-GCM using a key derived from `SESSION_SECRET`. Any server instance can therefore continue any game, which serverless hosting such as Vercel requires. Without `SESSION_SECRET`, local HTTP development uses a random key per process, so games end when the server restarts. An HTTPS `APP_URL` without the secret fails instead of guessing.

The browser cannot read upcoming songs or answers from the cookie, and a changed cookie is rejected. Answers are still evaluated on the server from the catalogue. A game read uses one SQLite snapshot. Each game uses seven different original-song families, expires 24 hours after creation, and survives a page reload. Repeated answer submissions with the current cookie cannot change the first answer. The round number and game ID prevent old forms from advancing a different round or a replacement game. A visitor who deliberately replays an older copy of their own cookie can retry a round; the game is anonymous and keeps no scores, so this is accepted. A catalogue change that breaks a game's original and cover pair ends that game.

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
