# Validation

Validated on **17 November 2026**, using Node **24.22.1** and pnpm **11.25.0**.

## Automated result

`pnpm check` passes:

| Check                                                    | Result                                        |
| -------------------------------------------------------- | --------------------------------------------- |
| Generated React Router route types and strict TypeScript | Passed.                                       |
| Unit tests                                               | 42 passed, no failures or skips.              |
| Production client and server builds                      | Passed.                                       |
| Production route integration tests                       | 17 passed, no failures or skips.              |
| Total automated tests                                    | 59 passed.                                    |
| `pnpm install --frozen-lockfile`                         | Passed with the seven-day age policy enabled. |

The build does not initialize a database. Test databases live in temporary directories and are cleaned after the tests. No credentials, runtime SQLite file, generated build, or installed dependencies are included in the source archive.

## What the tests establish

**Catalogue and import:** all 731 tracks and 63 content entries are valid; all relationships resolve; all five alternate artwork URLs survive; the two missing color prefixes are repaired; imported HTML becomes plain text. Persistence, parameterized search, escaped wildcard input, pagination bounds, and legacy pair lookup are covered.

**Database consistency:** invalid input and SQL conflicts leave existing records unchanged; nested imports roll back to a savepoint; metadata edits keep running games, while a broken original/cover pair ends them. A two-connection regression checks that a concurrent import cannot split a game read across inconsistent snapshots. Game cookies are tested for encryption, tampering, forged values, and the version 1 to 2 schema migration. Backups were restored into a temporary database with 200 tracks and a successful SQLite integrity check; existing backup destinations are not overwritten.

**Game behavior:** seven different song families, question payloads without answer fields or future recordings, server-computed scoring, first-answer-wins, refresh persistence, round validation, expiry, replay, and failure when there are not enough pairs.

**Production routing:** real built React Router handlers render pages and process form submissions. The tests complete all seven POST → reveal → next cycles, check results and replay, inspect `.data` payloads, preserve old links and selected covers, normalize invalid cover URLs, and cover filters, empty states, and 404s. Forged scores are ignored. Duplicate, stale-round, and stale-game forms cannot change the wrong state.

**Request boundaries:** bounded form streams, strict media-type matching, Unicode byte limits, cookies, configured origins, and cross-site signals. React Router rejects some mismatched Origin headers with HTTP 400 before app middleware; the app's own origin checks return HTTP 403. Integration tests load the same `server.mjs` entry as production and verify that HTTPS-origin form submissions succeed through an HTTP upstream, retain Secure/HttpOnly host-only cookies, and still reject a wrong scheme, an attacker host, and an unapproved subdomain.

**Optional integrations:** mocked Spotify responses cover PKCE, state validation, error cleanup, profile sanitization, token disposal, and cookies on HTTPS and local production HTTP. Mocked Coda pages cover complete pagination, repeated-token detection, malformed data, and partial-export failure.

## Limits of the verification

The production integration suite invokes React Router's request handler directly. It does not launch a browser, play audio, or contact a live provider. Browser visual inspection was not completed from this workspace: the connected browser's local server was a different application, and a local headless browser could not start in the available environment. Do not treat these checks as completed mobile/browser QA.

No live Spotify sign-in or authenticated Coda import was performed. Their environment values are intentionally empty in `.env.example`. The shipped source records were preserved; external image and track availability was not verified across the full catalogue.

## Remaining browser and integration pass

Run the app locally and check these before publishing:

1. At desktop, tablet, and 390/320 px widths, open Discover, All songs, the game, and About. Check the visible navigation, player controls, long artist/title wrapping, and lack of horizontal clipping.
2. Use keyboard navigation to search, change filters, open a song, select a cover, and finish a game. Game headings should receive focus after transitions; focus should remain visible. Check with reduced motion enabled.
3. On Discover, click the original artwork to play it, then the cover artwork. The original should pause and its player should give way to the title. In the 3D view of All songs, move the band by wheel, drag, touch, arrow keys, letters, and the miniature, and flip through the covers of a song. Shuffle: both reels should stop exactly on the new artworks, without bouncing back or flashing. In the game reveal, loading the second player should remove the first iframe. Check the external link if Spotify cannot play in your listener context.
4. Refresh during a question and reveal. Open a second tab, restart there, then try an old form in the first tab: it should be rejected without changing the new game.
5. If optional profile connection is needed, register the exact callback URL and test connect, provider cancellation, and disconnect on the configured origin.
6. If Coda editing is needed, use a separate local database and real credentials to run `pnpm db:coda`, confirm the imported counts, and review before applying it to the persistent catalogue.

See [getting started](getting-started.md), [Spotify](spotify.md), and [data migration](data-migration.md) for commands and configuration.
