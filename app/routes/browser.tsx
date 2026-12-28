import { useLayoutEffect, useRef } from "react";
import { Form, Link, useNavigate, useSearchParams } from "react-router";
import type { Route } from "./+types/browser";
import { getStats, listFamilies } from "../lib/catalog.server.ts";
import { toListed } from "../lib/songs.ts";
import { BandIcon, GridIcon, SearchIcon } from "../components/icons.tsx";
import { SongBand, visibleInBand } from "../components/song-band.tsx";
import { SongList, visibleInList } from "../components/song-list.tsx";

export const meta: Route.MetaFunction = () => [
  { title: "All songs from A to Z · Cover Songs" },
  {
    name: "description",
    content:
      "Every song in the collection from A to Z, with the original in front and its cover versions right behind it.",
  },
];

export function loader({ url }: Route.LoaderArgs) {
  const params = url.searchParams;
  const query = (params.get("q") || "").trim().slice(0, 160);
  return {
    families: listFamilies({ query }).map(
      ({ original, covers }) => ({
        original: toListed(original),
        covers: covers.map(toListed),
      }),
    ),
    query,
    stats: getStats(),
  };
}

export default function Browser({ loaderData: data }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const openId = params.get("open");
  const { families } = data;
  const view = params.get("view") === "3d" ? "3d" : "list";
  const listId = data.query;
  const coverCount = families.reduce(
    (count, { covers }) => count + covers.length,
    0,
  );
  const urlFor = (id: string | null, target = view) => {
    const next = new URLSearchParams({
      ...(data.query ? { q: data.query } : {}),
      ...(target === "3d" ? { view: target } : {}),
      ...(id ? { open: id } : {}),
    });
    return next.size ? `/browser?${next}` : "/browser";
  };

  // Switching the view stays at the song that is in sight.
  const navigate = useNavigate();
  const switched = useRef(false);
  function switchTo(event: React.MouseEvent, target: typeof view) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (target === view) return;
    const visible = view === "3d" ? visibleInBand() : visibleInList();
    // At the very beginning, there is nothing to go to.
    const atStart = !openId && visible === families[0]?.original.id;
    switched.current = true;
    navigate(urlFor(atStart ? null : (visible ?? openId), target), {
      replace: true,
      preventScrollReset: true,
      defaultShouldRevalidate: false,
    });
  }
  useLayoutEffect(() => {
    if (!switched.current) return;
    switched.current = false;
    const tile =
      view === "list" &&
      openId &&
      document.querySelector(`.song-tile[data-song="${CSS.escape(openId)}"]`);
    if (tile) tile.scrollIntoView({ block: "start", behavior: "instant" });
    else window.scrollTo({ top: 0, behavior: "instant" });
  }, [view, openId]);

  return (
    <div className={`songs-page page-shell ${view === "3d" ? "is-3d" : ""}`}>
      <section className="page-heading">
        <div>
          <h1>
            All songs, <em>A to Z.</em>
          </h1>
          <p>
            {data.stats.originals} originals with {data.stats.covers} covers
            behind them. Pick a song to see them all.
          </p>
        </div>
        <nav className="view-switch" aria-label="View">
          {(["list", "3d"] as const).map((target) => (
            <Link
              key={target}
              to={urlFor(openId, target)}
              replace
              preventScrollReset
              defaultShouldRevalidate={false}
              onClick={(event) => switchTo(event, target)}
              aria-current={view === target ? "true" : undefined}
            >
              {target === "3d" ? <BandIcon /> : <GridIcon />}
              {target === "3d" ? "3D" : "List"}
            </Link>
          ))}
        </nav>
        <Form method="get" role="search" className="search-form" key={listId}>
          {view === "3d" && <input type="hidden" name="view" value="3d" />}
          <label className="search-field">
            <SearchIcon />
            <span className="sr-only">Search songs, artists, albums, or genres</span>
            <input
              type="search"
              name="q"
              placeholder="Artist, song, album or genre…"
              defaultValue={data.query}
              maxLength={160}
            />
          </label>
        </Form>
      </section>
      {data.query && (
        <div className="results-summary" aria-live="polite">
          <span>
            {families.length} {families.length === 1 ? "song" : "songs"},{" "}
            {coverCount} {coverCount === 1 ? "cover" : "covers"} for “{data.query}”
          </span>
          <Link to={view === "3d" ? "/browser?view=3d" : "/browser"}>
            Clear search ×
          </Link>
        </div>
      )}
      {families.length ? (
        view === "3d" ? (
          <SongBand
            key={listId}
            families={families}
            startId={openId}
            urlFor={urlFor}
          />
        ) : (
          <SongList
            key={listId}
            id={listId}
            families={families}
            openId={openId}
            urlFor={urlFor}
          />
        )
      ) : (
        <section className="empty-state">
          <span aria-hidden="true">◎</span>
          <h2>No songs found.</h2>
          <p>Try another artist, a shorter title, or a different genre.</p>
          <Link className="button button-dark" to="/browser">
            Show all songs
          </Link>
        </section>
      )}
    </div>
  );
}
