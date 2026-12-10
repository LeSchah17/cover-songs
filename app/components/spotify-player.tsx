import { PlayIcon } from "./icons.tsx";

export function SpotifyPlayer({
  spotifyId,
  title,
  active,
  onActivate,
}: {
  spotifyId: string;
  title: string;
  active: boolean;
  onActivate: () => void;
}) {
  if (!/^[a-zA-Z0-9]{22}$/.test(spotifyId))
    return (
      <p className="player-note">This track is not available on Spotify.</p>
    );
  return (
    <div className={`spotify-player ${active ? "is-active" : ""}`}>
      {active ? (
        <iframe
          key={spotifyId}
          src={`https://open.spotify.com/embed/track/${spotifyId}?theme=0`}
          title={`Spotify player: ${title}`}
          width="100%"
          height="152"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : (
        <button
          type="button"
          className="load-player"
          onClick={onActivate}
          aria-label={`Load Spotify player for ${title}`}
        >
          <span className="play-circle">
            <PlayIcon />
          </span>
          <span>
            Listen on Spotify<small>Load player</small>
          </span>
          <span className="player-wordmark" aria-hidden="true">
            ♫
          </span>
        </button>
      )}
      <a
        className="spotify-external"
        href={`https://open.spotify.com/track/${spotifyId}`}
        target="_blank"
        rel="noreferrer"
      >
        Open in Spotify ↗
      </a>
    </div>
  );
}
