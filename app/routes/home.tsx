import { Form, Link, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/home";
import { getPair, getSongByName, getStats } from "../lib/catalog.server.ts";
import { PairPlayer } from "../components/pair-player.tsx";
import { CoverList } from "../components/cover-list.tsx";
import { ShuffleIcon } from "../components/icons.tsx";

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title: loaderData
      ? `${loaderData.pair.original.title} · Cover Songs`
      : "Cover Songs · Music, reimagined",
  },
  {
    name: "description",
    content:
      "One song, different stories. Discover original recordings and the cover versions that made them their own.",
  },
];

export function loader({ url }: Route.LoaderArgs) {
  const params = url.searchParams;
  const oldName = params.get("name");
  if (oldName) {
    const song = getSongByName(oldName);
    if (!song) throw new Response("Song not found.", { status: 404 });
    return redirect(`/?${new URLSearchParams({ song: song.id })}`);
  }
  const pair = getPair({
    songId: params.get("song") || undefined,
    coverId: params.get("cover") || undefined,
    excludeOriginalId: params.get("exclude") || undefined,
  });
  if (!pair) throw new Response("Song not found.", { status: 404 });
  // Make random selections bookmarkable; refresh and history keep the same pair.
  if (
    params.get("song") !== pair.original.id ||
    params.get("cover") !== pair.cover.id
  ) {
    const canonical = new URLSearchParams({
      song: pair.original.id,
      cover: pair.cover.id,
    });
    if (params.has("spotify")) canonical.set("spotify", params.get("spotify")!);
    return redirect(`/?${canonical}`);
  }
  return { pair, stats: getStats(), spotifyStatus: params.get("spotify") };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { pair, stats, spotifyStatus } = loaderData;
  const busy = useNavigation().state !== "idle";
  return (
    <div className="discover-page">
      {spotifyStatus && (
        <div className="notice" role="status">
          {spotifyStatus === "connected"
            ? "Spotify connected. You’re ready to explore."
            : spotifyStatus === "cancelled"
              ? "Spotify connection cancelled. You can still listen here."
              : "Spotify could not connect. You can still listen using the players below."}
        </div>
      )}
      <section className="page-heading discover-heading">
        <div>
          <span className="eyebrow">
            {stats.originals} originals. {stats.covers} reinterpretations.
          </span>
          <h1>
            Same song.
            <br />
            <em>Different soul.</em>
          </h1>
          <p>Listen to the original. Meet its other half.</p>
        </div>
        <Form method="get" action="/" preventScrollReset>
          <input type="hidden" name="exclude" value={pair.original.id} />
          <button
            className="button button-dark shuffle-button"
            type="submit"
            disabled={busy}
          >
            <ShuffleIcon />
            {busy ? "Finding a song…" : "Surprise me"}
          </button>
        </Form>
      </section>
      <PairPlayer original={pair.original} cover={pair.cover} />
      <p className="playback-hint">
        Load either player to listen. Opening the other player stops the first.
      </p>
      <CoverList
        originalId={pair.original.id}
        covers={pair.covers}
        selectedId={pair.cover.id}
      />
      <Link className="game-prompt" to="/gamer">
        <span>
          <span className="eyebrow">Think you know your music?</span>
          <strong>Original or cover?</strong>
        </span>
        <span className="game-prompt-link">Seven songs. Test your ear. ↗</span>
      </Link>
    </div>
  );
}
