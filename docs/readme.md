# Cover Songs

A complete React Router 8 rewrite of the supplied Nuxt project. Discover original recordings and their covers, browse the collection, and play a seven-song guessing game.

## Start here

Use **Node 24.22.1** and **pnpm 11.25.0**, then run from the project directory:

```sh
pnpm install --frozen-lockfile
cp .env.example .env
pnpm db:init
pnpm dev
```

Open **http://127.0.0.1:3000**. Spotify credentials are optional. The app includes all 200 supplied tracks and 63 content entries. The database is created locally from those normalized snapshots.

## Documentation

| Document                                  | Purpose                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| [Getting started](getting-started.md)     | Development, production commands, environment variables, and troubleshooting. |
| [Architecture](architecture.md)           | Routes, modules, state ownership, and design choices.                         |
| [Changes](changes.md)                     | Preserved features, interface improvements, and removed legacy behavior.      |
| [Database](database.md)                   | Schema, persistence, initialization, backup, and restore.                     |
| [Data migration](data-migration.md)       | Preserved content, repairs, JSON imports, and optional Coda imports.          |
| [Dependency policy](dependency-policy.md) | Pinned versions and the enforced seven-day package age requirement.           |
| [Spotify](spotify.md)                     | Public playback and optional profile connection with PKCE.                    |
| [Validation](validation.md)               | Automated checks, coverage, and remaining live verification.                  |
| [Vercel](vercel.md)                       | Hosting on Vercel at coversongs.musion.io, environment variables, and DNS.   |

All project documentation lives in this folder. Filenames use lowercase words separated by hyphens. There is deliberately no root README or separate documentation tree.

## Daily commands

```sh
pnpm dev
pnpm check
pnpm build
pnpm start
```

`pnpm check` runs strict typechecking, unit tests, a production build, and route integration tests. It requires no Spotify or Coda credentials.

The SQLite file, credentials, generated build, and installed dependencies are intentionally absent from the source archive. They are local runtime files. On a self-hosted server, keep the writable database directory persistent. On Vercel no writable storage is needed; see [Vercel](vercel.md).
