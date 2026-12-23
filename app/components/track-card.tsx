import type { CSSProperties } from "react";
import type { Song } from "../lib/models.ts";
import { readableOn } from "../lib/color.ts";
import { Artwork } from "./artwork.tsx";
import { SpotifyPlayer } from "./spotify-player.tsx";

export function TrackCard({
  song,
  label,
  active,
  onActivate,
}: {
  song: Song;
  label: string;
  active: boolean;
  onActivate: () => void;
}) {
  return (
    <article
      className="track-card"
      style={
        {
          "--track-color": song.backgroundColor,
          color: readableOn(song.backgroundColor),
        } as CSSProperties
      }
    >
      <div className="track-label">
        <span className="eyebrow">{label}</span>
        <span className="track-genre">
          {song.genres.join(" / ") || "In the collection"}
        </span>
      </div>
      <div className="track-art">
        <Artwork
          key={song.id}
          src={song.alternateImageUrl || song.imageUrl}
          fallbackSrc={song.imageUrl}
          alt={`${song.album || song.title} — ${song.artist} artwork`}
          eager
        />
      </div>
      <div className="track-details">
        <h2>{song.title}</h2>
        <p>{song.artist}</p>
        {song.album && <span>{song.album}</span>}
      </div>
      <SpotifyPlayer
        spotifyId={song.spotifyId}
        title={`${song.artist} — ${song.title}`}
        active={active}
        onActivate={onActivate}
      />
    </article>
  );
}
