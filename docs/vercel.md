# Vercel

Cover Songs runs on Vercel at **https://coversongs.musion.io**. Vercel detects React Router and builds the app with `pnpm build`; no `vercel.json` is needed. The Vercel React Router preset is not used because it supports React Router 7 only.

## How it runs there

- **Catalogue:** each server instance builds an in-memory SQLite copy of `data/catalog.json` and `data/content.json` on its first request. Both files are bundled into the server build. Nothing is written to disk.
- **Game:** the game state lives in an encrypted cookie, so any instance can continue any game. See [database](database.md#game-state).
- **Content updates:** production shows the JSON files of the deployed commit. `pnpm db:import` and `pnpm db:coda` change only a local SQLite file. To change production content, update the JSON files, commit, and push.

## Create the project

1. Push the code to `main` of the GitHub repository `cover-songs`.
2. In Vercel: **Add New → Project**, import `cover-songs`. The framework preset is **React Router**; keep the root directory, build, and install commands at their defaults.
3. Under **Environment Variables**, add:

   | Name                            | Value                                         | Environments        |
   | ------------------------------- | --------------------------------------------- | ------------------- |
   | `APP_URL`                       | `https://coversongs.musion.io`                | Production          |
   | `SESSION_SECRET`                | Output of `openssl rand -base64 48`           | Production, Preview |
   | `ENABLE_EXPERIMENTAL_COREPACK`  | `1`                                           | Production, Preview |

   Corepack makes Vercel use exactly the pnpm version from `packageManager`; `engineStrict` refuses any other version. `APP_URL` is set for Production only, so preview URLs check forms against their own address. Changing `SESSION_SECRET` ends all running games.
4. **Deploy.** Node.js 24 is selected through `engines.node` in `package.json`.

## Connect the subdomain

1. In the Vercel project: **Settings → Domains → Add**, enter `coversongs.musion.io`.
2. Vercel shows a CNAME record. `musion.io` uses Namecheap DNS: **Domain List → musion.io → Manage → Advanced DNS → Add New Record**:

   | Type  | Host         | Value                                      | TTL       |
   | ----- | ------------ | ------------------------------------------ | --------- |
   | CNAME | `coversongs` | The target Vercel shows, e.g. `cname.vercel-dns.com.` | Automatic |

3. Wait until Vercel marks the domain as valid and has issued the certificate, then open https://coversongs.musion.io and play one round.

## Optional: Spotify connection

Add `SPOTIFY_CLIENT_ID` in Vercel and register `https://coversongs.musion.io/callback` as a redirect URI in the Spotify developer dashboard. See [Spotify](spotify.md).
