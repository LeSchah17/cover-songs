import type { ListedSong } from "../lib/models.ts";

/** Takes the player's place when Spotify cannot play a song here. */
export function PlayerHint({
  song,
  unplayable,
}: {
  song: ListedSong;
  /** Spotify answered, but has no preview of this song. */
  unplayable: boolean;
}) {
  return (
    <p className="player-hint" role="status">
      {unplayable
        ? "Spotify has no preview of this song."
        : "Spotify’s player did not load."}
      <a
        href={`https://open.spotify.com/track/${song.spotifyId}`}
        target="_blank"
        rel="noreferrer"
      >
        Listen on Spotify ↗
      </a>
    </p>
  );
}
