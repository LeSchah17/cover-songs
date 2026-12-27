import { data, Link, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/home";
import {
  getPair,
  getReelArtworks,
  getSongByName,
  seenKey,
} from "../lib/catalog.server.ts";
import { readSeen, seenCookieHeader } from "../lib/http.server.ts";
import { SplitView } from "../components/split-view.tsx";
import { CoverList } from "../components/cover-list.tsx";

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

export async function loader({ request, url }: Route.LoaderArgs) {
  const params = url.searchParams;
  const oldName = params.get("name");
  if (oldName) {
    const song = getSongByName(oldName);
    if (!song) throw new Response("Song not found.", { status: 404 });
    return redirect(`/?${new URLSearchParams({ song: song.id })}`);
  }
  const seen = await readSeen(request);
  const pair = getPair({
    songId: params.get("song") || undefined,
    coverId: params.get("cover") || undefined,
    seen,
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
  const key = seenKey(pair.original.id);
  return data(
    {
      pair,
      reelArtworks: getReelArtworks(),
      spotifyStatus: params.get("spotify"),
    },
    {
      headers: {
        "Set-Cookie": await seenCookieHeader([
          ...seen.filter((other) => other !== key),
          key,
        ]),
      },
    },
  );
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { pair, reelArtworks, spotifyStatus } = loaderData;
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
      <h1 className="sr-only">
        {pair.original.title}: {pair.original.artist} and {pair.cover.artist}
      </h1>
      <SplitView pair={pair} reelArtworks={reelArtworks} busy={busy} />
      <CoverList
        originalId={pair.original.id}
        covers={pair.covers}
        selectedId={pair.cover.id}
      />
      <Link className="game-teaser" to="/gamer">
        Original or cover? <span>Test your ear in seven songs →</span>
      </Link>
    </div>
  );
}
