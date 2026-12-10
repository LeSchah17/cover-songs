import type { CSSProperties } from "react";
import type { Song } from "../lib/models.ts";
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
  const channels = [1, 3, 5].map((offset) => {
    const channel =
      Number.parseInt(song.backgroundColor.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance =
    channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
  return (
    <article
      className="track-card"
      style={
        {
          "--track-color": song.backgroundColor,
          color: luminance > 0.179 ? "#000000" : "#ffffff",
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
