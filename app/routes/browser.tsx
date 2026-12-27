import { Form, Link, useNavigation } from "react-router";
import type { Route } from "./+types/browser";
import { getGenres, getStats, listSongs } from "../lib/catalog.server.ts";
import { Artwork } from "../components/artwork.tsx";
import { ArrowIcon, SearchIcon } from "../components/icons.tsx";

export const meta: Route.MetaFunction = () => [
  { title: "Explore the collection · Cover Songs" },
  {
    name: "description",
    content:
      "Find your next rediscovery. Browse original songs and covers by artist, title, or genre.",
  },
];

export function loader({ url }: Route.LoaderArgs) {
  const params = url.searchParams;
  const inputKind = params.get("kind") || params.get("song");
  const kind =
    inputKind === "originals" || inputKind === "covers" ? inputKind : undefined;
  const query = (params.get("q") || "").trim().slice(0, 160);
  const genre = params.get("genre") || "";
  const page = Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1);
  return {
    ...listSongs({
      kind,
      query,
      genre: genre || undefined,
      page,
      pageSize: 24,
    }),
    kind,
    query,
    genre,
    genres: getGenres(),
    stats: getStats(),
  };
}

export default function Browser({ loaderData: data }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const queryFor = (updates: Record<string, string>) => {
    const params = new URLSearchParams({
      ...(data.kind ? { kind: data.kind } : {}),
      ...(data.query ? { q: data.query } : {}),
      ...(data.genre ? { genre: data.genre } : {}),
      ...updates,
    });
    for (const [key, value] of params) if (!value) params.delete(key);
    return `/browser?${params}`;
  };
  return (
    <div className="explore-page page-shell">
      <section className="page-heading">
        <div>
          <span className="eyebrow">
            The collection / {data.stats.songs} tracks
          </span>
          <h1>
            A familiar song.
            <br />
            <em>A fresh discovery.</em>
          </h1>
          <p>Follow a favourite, or find something you didn’t know you knew.</p>
        </div>
        <span className="collection-symbol" aria-hidden="true">
          ↗<br />↙
        </span>
      </section>
      <div className="collection-toolbar">
        <nav className="filter-tabs" aria-label="Track type">
          <Link
            to={queryFor({ kind: "", page: "" })}
            aria-current={!data.kind ? "page" : undefined}
          >
            All songs
          </Link>
          <Link
            to={queryFor({ kind: "originals", page: "" })}
            aria-current={data.kind === "originals" ? "page" : undefined}
          >
            Originals
          </Link>
          <Link
            to={queryFor({ kind: "covers", page: "" })}
            aria-current={data.kind === "covers" ? "page" : undefined}
          >
            Covers
          </Link>
        </nav>
        <Form
          method="get"
          role="search"
          className="search-form"
          key={`${data.query}:${data.genre}:${data.kind}`}
        >
          {data.kind && <input type="hidden" name="kind" value={data.kind} />}
          <label className="search-field">
            <SearchIcon />
            <span className="sr-only">Search songs, artists, or albums</span>
            <input
              type="search"
              name="q"
              placeholder="Artist, song or album…"
              defaultValue={data.query}
              maxLength={160}
            />
          </label>
          <label className="genre-field">
            <span className="sr-only">Genre</span>
            <select name="genre" defaultValue={data.genre}>
              <option value="">All genres</option>
              {data.genres.map((genre) => (
                <option key={genre}>{genre}</option>
              ))}
            </select>
          </label>
          <button className="button button-dark" type="submit" disabled={busy}>
            Search
          </button>
        </Form>
      </div>
      <div className="results-summary" aria-live="polite">
        <span>
          {data.total} {data.total === 1 ? "track" : "tracks"}
          {data.query ? ` for “${data.query}”` : ""}
        </span>
        {(data.query || data.genre || data.kind) && (
          <Link to="/browser">Clear filters ×</Link>
        )}
      </div>
      {data.songs.length ? (
        <div className="song-grid">
          {data.songs.map((song) => (
            <Link
              className="song-tile"
              to={`/?${new URLSearchParams({ song: song.id })}`}
              key={song.id}
            >
              <div className="tile-art">
                <Artwork
                  src={song.alternateImageUrl || song.imageUrl}
                  fallbackSrc={song.imageUrl}
                  alt={`${song.album || song.title} artwork`}
                />
                <span className="tile-action" aria-hidden="true">
                  <ArrowIcon />
                </span>
              </div>
              <div className="tile-meta">
                <span>{song.isOriginal ? "Original" : "Cover"}</span>
                <span>{song.genres.at(-1)}</span>
              </div>
              <h2>{song.title}</h2>
              <p>{song.artist}</p>
            </Link>
          ))}
        </div>
      ) : (
        <section className="empty-state">
          <span aria-hidden="true">◎</span>
          <h2>No tracks found.</h2>
          <p>Try another artist, a shorter title, or a different genre.</p>
          <Link className="button button-dark" to="/browser">
            Browse all songs
          </Link>
        </section>
      )}
      {data.pageCount > 1 && (
        <nav className="pagination" aria-label="Collection pages">
          {data.page > 1 ? (
            <Link
              className="button button-outline"
              to={queryFor({ page: String(data.page - 1) })}
            >
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          <span>
            Page {data.page} of {data.pageCount}
          </span>
          {data.page < data.pageCount ? (
            <Link
              className="button button-outline"
              to={queryFor({ page: String(data.page + 1) })}
            >
              Next →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
