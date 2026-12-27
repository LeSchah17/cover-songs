# Architecture

## One application, one local database

React Router 8 runs in framework mode with server rendering, route loaders, and form actions. Vite builds the browser and Node bundles. `@react-router/serve` runs the production server; there is no custom Express layer to maintain.

`server.mjs` re-exports the generated server build and supplies the public host
from `APP_URL` as React Router's runtime `allowedActionOrigins`. This lets an HTTPS
reverse proxy forward requests to the Node server over HTTP. The allowlist
contains one exact host; the root middleware still requires the complete public
origin, including its scheme. This uses the framework's documented
[runtime action-origin setting](https://reactrouter.com/api/framework-conventions/react-router.config.ts#allowedactionorigins).

Node's `node:sqlite` module stores the catalogue and text. Anonymous game state lives in an encrypted cookie, so the app needs no shared writable storage. The app has no ORM, remote database dependency, state-management library, client-side API cache, or separate JSON REST layer for its own pages. At this catalogue size, straightforward prepared SQL and short synchronous transactions keep the behavior easy to follow. Node 24 documents its SQLite API as release candidate; the runtime version is pinned. See the [matching Node documentation](https://nodejs.org/download/release/v24.22.1/docs/api/sqlite.html).

## Responsibilities

| Location                     | Responsibility                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `app/root.tsx`               | Document, visible navigation, error boundary, optional profile, response headers, and same-origin mutation guard. |
| `app/routes/`                | Parse route input; call server functions; compose the page. Loaders read data and actions change game/auth state. |
| `app/components/`            | Artwork fallback, track/player presentation, paired playback, and other-cover navigation.                         |
| `app/lib/models.ts`          | Normalized shared types.                                                                                          |
| `app/lib/database.server.ts` | Schema and initial seed, validation, and atomic content import.                                                   |
| `app/lib/catalog.server.ts`  | Bounded search, filters, pairing, content, and statistics.                                                        |
| `app/lib/game.server.ts`     | Seven-round state machine, unbiased question selection, scoring, expiry, and ticket validation.                   |
| `app/lib/http.server.ts`     | Encrypted game cookie, origin guard, and bounded form parsing.                                                    |
| `app/lib/spotify.server.ts`  | Optional PKCE profile connection. Provider tokens never reach the browser.                                        |
| `scripts/`                   | Explicit local database initialization, imports, Coda pagination/normalization, and backups.                      |
| `tests/`                     | Unit and production route integration tests.                                                                      |
| `server.mjs`                 | Runtime public-host allowlist around the generated server build, used by the standard production server.          |

Server-only modules use `.server.ts` so the framework rejects accidental client imports. Imports with explicit `.ts` extensions allow Node 24 to run scripts/tests directly, without ts-node or another transpiler.

## Routes

| Route                      | Behavior                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`                        | Select or restore an original/cover pair. `song` and `cover` contain stable IDs. Random selections redirect to a canonical URL.                  |
| `/?name=...`               | Resolve old exact song-name links, then redirect to stable IDs. Links to covers retain that cover.                                               |
| `/browser`                 | All originals from A to Z with their covers, as a list or with `view=3d` as a band. `q` (artist, title, album, or genre), `view`, and `open` (the opened song) keep state in the URL. |
| `/gamer` GET               | Render the intro, current question, reveal, or final result from the game cookie and SQLite.                                                     |
| `/gamer` POST              | Start, answer, advance, or restart through an explicit action intent.                                                                            |
| `/about`                   | Studio context, original imported about copy, and linked artwork.                                                                                |
| `/spotify/connect` POST    | Begin optional Spotify profile authorization.                                                                                                    |
| `/callback` GET            | Validate OAuth state, exchange the code, fetch a public profile, and discard the tokens.                                                         |
| `/spotify/disconnect` POST | Clear local profile/OAuth cookies.                                                                                                               |

Loaders use React Router 8's normalized `url` argument for query handling. Metadata uses `loaderData`. Middleware is enabled by default in v8; no old future flags or `react-router-dom` package are used. See [React Router framework documentation](https://reactrouter.com/start/framework/route-module).

## State and playback

URL parameters own discovery and filtering state. The `cover-seen` cookie remembers for 30 days which originals a visitor has seen, so shuffling shows every song once before the ones seen longest ago return. The server owns every game answer and score: an HttpOnly cookie, encrypted and authenticated with `SESSION_SECRET`, carries the game's songs and answers, and the server scores them against the catalogue. The browser cannot read or change it and does not submit an authoritative score. Forms also include the rendered game ID and round so stale tabs cannot mutate a replacement game or skip rounds. Games last 24 hours.

The UI has explicit intro, question, reveal, and complete states. Visual styling does not drive state changes. There are no gameplay timeouts, manual class mutations, DOM-based score calculations, or timers to clean up. After a game transition, focus moves to its new heading without stealing focus on initial load.

Only the current question is sent before a guess, without its classification or original reference. This is a casual discovery game, not an anti-cheating system: the public catalogue and external Spotify recording remain discoverable.

On Discover, `split-side.tsx` creates both compact players through Spotify's iFrame API as soon as the page opens, so one click on the artwork or the play button beside the title starts the song. A player stays hidden until its song is played, then takes the place of the title and artist. Starting one side pauses the other and hides its player. Opening Discover therefore contacts Spotify.

The shuffle button rolls both artworks like a slot machine (`shuffle-reel.tsx`). The loader sends random small artworks with every pair; the browser loads them ahead of the next shuffle. A reel is removed only once the artwork below can be painted, so nothing flashes. Other links and visitors who prefer reduced motion switch without reels.

The song list sends all filtered songs at once. `track-player.tsx` gives an opened song one Spotify player that all its versions share. `song-list.tsx` renders 24 of them and adds more shortly before the end is reached; artworks load lazily. `song-band.tsx` draws the 3D view with CSS transforms and without a 3D library. A native horizontal scroller supplies the position (touch and mouse drags set it, so one short flick is one song), and an animation frame loop follows it only while it moves. Only the songs near the middle are in the page; the miniature uses Spotify's 64 px artworks.

In the game reveal, the paired player keeps one active track ID in React state. Loading one Spotify iframe unmounts the other so their audio cannot overlap. The rest of the page does not wait for Spotify. Artwork uses alternate → base → local visual fallback. CSS handles layout and transitions, including reduced-motion preferences.

## Trust boundaries

- SQL uses bound values; search escapes LIKE wildcard characters and caps result sizes.
- Imports validate IDs, relationships, HTTPS URLs, colors, and content before writing.
- Imported text is displayed as React text. No `dangerouslySetInnerHTML`, external oEmbed HTML injection, or token-bearing API query strings remain.
- Mutation requests must come from the configured app origin. Game form bodies are read with a 4 KiB limit.
- Dynamic HTML and data responses use private/no-store caching, preventing one visitor's game or profile from becoming another visitor's cached page.
- OAuth has a stricter no-referrer response policy, preserved by the root middleware.
- Import/backup operations are local CLI commands. There are no public content mutation endpoints.

Static assets retain the framework server's normal asset caching. A persistent local filesystem is required; this design is intentionally small and does not synchronize independent replicas.
