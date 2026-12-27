import { Link } from "react-router";
import type { Route } from "./+types/about";
import { getContent, getStats, listSongs } from "../lib/catalog.server.ts";
import { Artwork } from "../components/artwork.tsx";
import { ArrowIcon } from "../components/icons.tsx";

export const meta: Route.MetaFunction = () => [
  { title: "About the experiment · Cover Songs" },
  {
    name: "description",
    content:
      "A music and design experiment by 17°STUDIO, celebrating what happens when songs become someone else’s.",
  },
];

export function loader() {
  return {
    stats: getStats(),
    content: getContent("about"),
    songs: listSongs({ pageSize: 12 }).songs,
  };
}

export default function About({
  loaderData: { stats, content, songs },
}: Route.ComponentProps) {
  return (
    <div className="about-page">
      <section className="about-hero">
        <div>
          <span className="eyebrow">
            A music & design experiment by 17°STUDIO
          </span>
          <h1>
            A song never
            <br />
            ends with
            <br />
            <em>one version.</em>
          </h1>
          <p>
            Sometimes an original becomes a classic.
            <br />
            Sometimes a cover makes it new again.
          </p>
          <Link to="/" className="button button-lime">
            Find your next rediscovery
            <ArrowIcon />
          </Link>
        </div>
        <div
          className="about-collage"
          aria-label="Some of the records in the collection"
        >
          {songs.slice(0, 9).map((song) => (
            <Link
              to={`/?${new URLSearchParams({ song: song.id })}`}
              key={song.id}
              aria-label={`Discover ${song.title} by ${song.artist}`}
            >
              <Artwork src={song.imageUrl} alt="" />
            </Link>
          ))}
        </div>
      </section>
      <section className="about-content page-shell">
        <div className="about-side">
          <span className="eyebrow">The idea</span>
          <h2>It started as a playlist.</h2>
          <dl className="about-stats">
            <div>
              <dt>Originals</dt>
              <dd>{stats.originals}</dd>
            </div>
            <div>
              <dt>Covers</dt>
              <dd>{stats.covers}</dd>
            </div>
            <div>
              <dt>Ways to hear it</dt>
              <dd>{stats.songs}</dd>
            </div>
          </dl>
        </div>
        <div className="about-copy">
          {content.map((entry) => (
            <div key={entry.id}>
              {entry.text
                .split(/\n\s*\n/)
                .filter(Boolean)
                .map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
            </div>
          ))}
          <p>
            An experiment by 17GRAD, also behind{" "}
            <a href="https://www.musion.io" target="_blank" rel="noreferrer">
              Musion
            </a>
            .
          </p>
          <a
            className="button button-dark"
            href="https://17grad.com/contact?s=c"
            target="_blank"
            rel="noreferrer"
          >
            Have a project in mind? ↗
          </a>
        </div>
      </section>
    </div>
  );
}
