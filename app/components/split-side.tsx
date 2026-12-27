import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Song } from "../lib/models.ts";
import { readableOn } from "../lib/color.ts";
import {
  loadSpotifyApi,
  onUnplayable,
  type SpotifyController,
} from "../lib/spotify-embed.ts";
import { PlayerHint } from "./player-hint.tsx";
import { Artwork } from "./artwork.tsx";
import { ShuffleReel, type Reel } from "./shuffle-reel.tsx";
import { PlayIcon } from "./icons.tsx";

export function SplitSide({
  song,
  side,
  active,
  onPlay,
  reel,
  onReelStop,
  stack,
  children,
}: {
  song: Song;
  side: "left" | "right";
  /** False once the other side starts playing. */
  active: boolean;
  onPlay: () => void;
  /** Rolls over the artwork after a shuffle. */
  reel: Reel | null;
  onReelStop: () => void;
  /** Stands behind the artwork. */
  stack?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<SpotifyController | null>(null);
  const notifyPlay = useRef(onPlay);
  const isReady = useRef(false);
  /** Clicked before Spotify was ready. */
  const pendingPlay = useRef(false);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unplayable, setUnplayable] = useState(false);
  const available = /^[a-zA-Z0-9]{22}$/.test(song.spotifyId);

  useEffect(() => {
    notifyPlay.current = onPlay;
  }, [onPlay]);

  useEffect(() => {
    const container = host.current;
    if (!available || !container) return;
    let cancelled = false;
    let wasPlaying = false;
    loadSpotifyApi()
      .then((api) => {
        if (cancelled) return;
        // Spotify replaces this element, so React must not own it.
        const target = document.createElement("div");
        container.replaceChildren(target);
        api.createController(
          target,
          { uri: `spotify:track:${song.spotifyId}`, width: "100%", height: 80 },
          (created) => {
            if (cancelled) return created.destroy();
            controller.current = created;
            created.addListener("ready", () => {
              if (cancelled) return;
              isReady.current = true;
              if (!pendingPlay.current) return;
              pendingPlay.current = false;
              created.resume();
            });
            created.addListener("playback_update", ({ data }) => {
              if (cancelled) return;
              const isPlaying = !data.isPaused;
              setPlaying(isPlaying);
              if (isPlaying && !wasPlaying) notifyPlay.current();
              wasPlaying = isPlaying;
            });
            onUnplayable(created, () => {
              if (!cancelled) setUnplayable(true);
            });
          },
        );
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      controller.current?.destroy();
      controller.current = null;
      container.replaceChildren();
      isReady.current = false;
      pendingPlay.current = false;
      setOpen(false);
      setPlaying(false);
      setFailed(false);
      setUnplayable(false);
    };
  }, [available, song.spotifyId]);

  useEffect(() => {
    if (active) return;
    pendingPlay.current = false;
    controller.current?.pause();
    setOpen(false);
  }, [active]);

  function togglePlay() {
    setOpen(true);
    if (playing) controller.current?.pause();
    else if (isReady.current) controller.current?.resume();
    else pendingPlay.current = true;
  }

  // The player stays out of sight until it is used.
  const showPlayer = open || failed;
  const artwork = (
    <Artwork
      key={song.id}
      src={song.alternateImageUrl || song.imageUrl}
      fallbackSrc={song.imageUrl}
      alt={`${song.album || song.title} — ${song.artist} artwork`}
      eager
    />
  );
  return (
    <article
      className={`split-side split-side-${side} ${showPlayer ? "is-open" : ""} ${reel ? "is-spinning" : ""}`}
      style={
        {
          "--track-color": song.backgroundColor,
          "--accent-color": song.accentColor,
          color: readableOn(song.backgroundColor),
        } as CSSProperties
      }
    >
      <div className="split-label">
        <span className="eyebrow">{side === "left" ? "Original" : "Cover"}</span>
        {song.genres.length > 0 && (
          <span className="split-genre">{song.genres.at(-1)}</span>
        )}
      </div>
      <div className="split-art">
        {stack}
        {available && !failed ? (
          <button
            type="button"
            className="split-play"
            aria-label={`${playing ? "Pause" : "Play"} ${song.title} by ${song.artist}`}
            onClick={togglePlay}
          >
            {artwork}
          </button>
        ) : (
          artwork
        )}
        {reel && <ShuffleReel reel={reel} onStop={onReelStop} />}
      </div>
      <div className="split-info">
        <div className="split-details">
          <div className="split-title">
            {/* Repeats the artwork's button for the eye, so it stays out of the
                tab order and the accessibility tree. */}
            {available && !failed && (
              <button
                type="button"
                className="split-play-icon"
                style={{ color: readableOn(song.accentColor) }}
                aria-hidden="true"
                tabIndex={-1}
                onClick={togglePlay}
              >
                <PlayIcon />
              </button>
            )}
            <div>
              <h2>{song.title}</h2>
              <p>{song.artist}</p>
              {!available && (
                <p className="player-note">Not available on Spotify.</p>
              )}
            </div>
          </div>
        </div>
        {available && (
          <div className="split-player" inert={!showPlayer}>
            <div
              ref={host}
              className="split-player-frame"
              hidden={failed || unplayable}
            />
            {(failed || unplayable) && (
              <PlayerHint song={song} unplayable={!failed} />
            )}
          </div>
        )}
      </div>
      {children}
    </article>
  );
}
