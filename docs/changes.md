# What changed

## Preserved

- All 200 supplied recordings with complete relationships, extended by 531 songs from the Spotify playlist to 305 originals and 426 covers.
- All 63 supplied text entries and existing stable Coda IDs.
- Original/cover comparison, random discovery, and alternative covers.
- Browsing originals and covers.
- The seven-song guessing game, answer reveal, score, review list, and replay.
- The about page, studio/contact links, and supplied branding SVG assets.
- Old song-name links and old originals/covers browse parameters.
- Optional Spotify profile connection, rebuilt using a currently supported authorization flow.
- Optional Coda importing, moved to an explicit local command.

## Clearer interface

The four areas are visible in the header: **Discover**, **All songs**, **The game**, and **About**. The initial blocking overlay and full-screen animated menu are gone. The user can see what the app does immediately.

Discovery fills the screen with the original on one half and the cover on the other, in the record's own colors and with one half of the 17GRAD logo each. The artwork is the largest element and plays the song. The round button on the dividing line shuffles: both artworks roll like a slot machine until the next pair stops. If a song has more than one cover, the others stand behind the current one, one click away, and follow in a list below.

All songs lists every original from A to Z, with its covers standing behind it like records in a crate. Picking a song opens a row with the original and all covers side by side; each can be played right there, in the 3D view as well, without leaving the page. Switching between list and 3D stays at the visible song. The list marks the current letter and brings back search and view switch when scrolling up. Wide screens show the letters on a curved dial that turns with the list and can be dragged. A third view, Text, has one line per song with the covers at the mouse; it is a trial next to the list. All pages use Outfit, the font of Musion, in the weights 300 and 700. More songs load while scrolling. A switch turns the list into a 3D view: one large record faces the front, with its neighbors in the alphabet at the sides and its covers leaning behind it to flip through like in a crate. The records follow the finger or mouse, and the arrow keys work without focusing anything first. A miniature of the whole band with its letters lies below and moves it. Both views share one heading and one dark surface with the navigation. Letters jump through the list, and one search field for artists, titles, albums, and genres also finds a song through its covers. This replaces the fragile carousel and its DOM/class bookkeeping. The search, the view, and the opened song are bookmarkable.

The game introduces its three steps, displays progress and the current score, reveals each answer without timed overlays, and provides a final review of all seven songs. The round survives a refresh or navigation away. Keyboard focus follows the game steps.

The blue/lime studio identity remains. Typography uses reliable local system fonts, because the original archive referenced font files that were not included. Layouts adapt to narrow screens without user-agent sniffing. Controls have visible keyboard focus, accessible labels, and reduced-motion treatment.

## Bugs and complexity removed

| Previous issue                                                           | New behavior                                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Near-identical original and cover player components.                     | One reusable track card and Spotify player.                                                             |
| Duplicate fetches from watchers and mounted hooks.                       | Server loaders provide the data once for each navigation.                                               |
| Arbitrary timers and direct DOM mutations drive game transitions.        | Explicit game state in an encrypted cookie and validated actions.                                       |
| Questions can repeat or reveal a related song later.                     | Seven distinct original-song families are chosen per game.                                              |
| Double clicks or stale requests can change state unpredictably.          | First answer wins; game ID and round checks prevent stale mutations.                                    |
| Random pair URLs are unstable on refresh.                                | Every selected pair resolves to canonical original and cover IDs.                                       |
| Raw oEmbed/Coda HTML is inserted into the page.                          | Constructed Spotify iframe URLs and escaped plain text.                                                 |
| Implicit Spotify grant, unchecked state, tokens in query strings.        | Authorization Code + PKCE, checked random state, short-lived signed cookies, discarded provider tokens. |
| Public GET imports, incomplete Coda pagination, early success responses. | Local CLI import, all pages fetched first, full validation, one atomic database update.                 |
| Runtime JSON imports can stay stale after writes.                        | SQLite is the runtime source of truth.                                                                  |
| Missing image/Spotify data can block the whole screen.                   | Catalogue remains available, artwork has fallbacks, external listening links remain visible.            |
| npm and Yarn lockfiles coexist; hoisting hides undeclared dependencies.  | One real pnpm lockfile, exact versions, strict peers, and the seven-day policy.                         |
| Missing local fonts/favicons and an undeclared Axios import.             | Available typography, a real SVG favicon, and native server fetch.                                      |

## Deliberate boundaries

The carousel, decorative rotating menu, forced intro, and animation timers were replaced. There is no admin dashboard, local audio download, Spotify playback SDK, cloud database, or new deployment service.

Local SQLite stores metadata; game state lives in an encrypted cookie. Spotify and remote artwork still require internet access. Profile connection does not grant or control playback; it remains optional.

All imported content is retained, including historical game copy for scores above seven and old intro text. Only relevant entries are used by the new interface. Coda-specific data wrappers and conversion logic are confined to the import script rather than carried through the app.
