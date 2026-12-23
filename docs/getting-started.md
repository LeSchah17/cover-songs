# Getting started

## Requirements

- Node **24.22.1**, matching `.node-version`. The supported engine range is Node 24.15 or newer within major 24.
- pnpm **11.25.0**, matching `packageManager` and `engines.pnpm` in `package.json`.
- A writable local directory for SQLite.

Install those runtime versions using your normal Node/package-manager setup. There is no SQLite server, Docker, Coda account, or Spotify application required to try the project.

## Run locally

From the extracted `cover-app` directory:

```sh
pnpm install --frozen-lockfile
cp .env.example .env
pnpm db:init
pnpm dev
```

Open **http://127.0.0.1:3000**. Use this exact address when submitting forms with the default `APP_URL`. Stop the server with Ctrl+C.

`db:init` is optional: the first request needing catalogue data initializes the database if it does not exist. Running it explicitly lets you confirm the imported counts before opening the app.

The collection, search, and game work without integration credentials. Album art and Spotify players are remote; audio is not stored in SQLite. On Discover, click the artwork or the play button beside the title; the Spotify player then appears below it. In the game, click **Listen on Spotify** to load a player first. An external Spotify link remains available if an embed cannot play.

## Environment variables

| Variable                  | Default/example            | Purpose                                                                                                                                  |
| ------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_PATH`           | `data/cover-songs.sqlite`  | Writable SQLite file, resolved from the launch directory. `:memory:` builds a temporary copy from the bundled catalogue (default on Vercel). |
| `APP_URL`                 | `http://127.0.0.1:3000`    | Public app origin, used for same-origin form checks, cookie security, and optional Spotify redirects. Use HTTPS for a public deployment. |
| `HOST`                    | `127.0.0.1` in the example | Address for the production application server. The dev command also binds to loopback explicitly.                                        |
| `PORT`                    | `3000`                     | Production server port. The dev command explicitly uses port 3000.                                                                       |
| `SPOTIFY_CLIENT_ID`       | Empty                      | Enables optional profile connection. Leave empty for public playback only.                                                               |
| `SESSION_SECRET`          | Empty                      | At least 32 random characters. Required for any HTTPS deployment (it encrypts the game cookie) and when Spotify connection is enabled.   |
| `CODA_API_TOKEN`          | Empty                      | Used only by the explicit Coda import command.                                                                                           |
| `CODA_SONG_DOC_ID`        | Empty                      | Coda document to import.                                                                                                                 |
| `CODA_SONG_SONG_TABLE_ID` | Empty                      | Coda song table.                                                                                                                         |
| `CODA_SONG_TEXT_TABLE_ID` | Empty                      | Coda text table.                                                                                                                         |

The development and production start commands load `.env` through Node. Database CLI commands also load it. Build and tests do not need integration credentials. Never commit `.env`.

## Check and build

```sh
pnpm check
```

For a local production run:

```sh
pnpm build
pnpm start
```

Keep `APP_URL=http://127.0.0.1:3000` for a loopback preview. Local production cookies work over this HTTP address; HTTPS deployments use secure cookies. When changing the development port, update both `APP_URL` and the explicit `--port` argument in the dev command.

## Deploy as a Node application

1. Install with `pnpm install --frozen-lockfile` and run `pnpm check`.
2. Deploy the project with `build/`, `server.mjs`, the two seed JSON files in `data/`, the manifest, lockfile, and production dependencies. Run from the project root.
3. Set `APP_URL` to the public HTTPS origin. Place a reverse proxy in front of the Node server that terminates HTTPS and forwards the request and its original `Origin` header. Keep the public origin in `APP_URL` even when the upstream connection uses HTTP. `pnpm start` loads `server.mjs`, which provides React Router with the exact public host at runtime; the app still verifies the full origin and scheme. Start through this wrapper rather than passing `build/server/index.js` directly to the framework server.
4. Set `DATABASE_PATH` to a persistent writable path outside the public assets directory. Retain that path across releases. For a container, mount it as a persistent local volume; bind `HOST=0.0.0.0` only when required by that environment.
5. Start with `pnpm start`. Keep one application instance per database for this small project. Use the documented backup command before content changes.

This is an SSR Node application. Uploading only `build/client` to a static host does not provide the database, game actions, or authentication routes. A production-only dependency install can serve an existing build, but building and checking require development dependencies.

## Troubleshooting

**Install refuses a package:** check Node/pnpm versions and the release age reported by pnpm. The seven-day policy is intentional; do not bypass it. See [dependency policy](dependency-policy.md).

**A form returns 400 or 403:** open the exact origin in `APP_URL`. `localhost` and `127.0.0.1` are different origins. On a proxy deployment, `APP_URL` must be the externally visible HTTPS address and the process must start through `pnpm start` with `server.mjs` present. React Router can reject an unexpected Origin before the app's own guard runs.

**An old game has expired:** games last 24 hours. A content import that changes a game's original and cover pair, or a new `SESSION_SECRET`, also ends it. Start a new game.

**Changing seed JSON appears to do nothing:** an existing SQLite database is never reseeded on restart. Run `pnpm db:import` deliberately; see [data migration](data-migration.md).

**Spotify will not play:** try the external link, check connectivity, and use the embedded controls. Playback availability is controlled by Spotify and may differ by listener, account, location, browser, or recording.

**`node:sqlite` is unavailable:** use the specified Node 24 version; older Node distributions may not expose the same API.

**Port 3000 is occupied:** stop the existing process or use another port consistently in the command and `APP_URL`.
