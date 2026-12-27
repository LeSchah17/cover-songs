import { useEffect, useRef, useState } from "react";
import type { ListedSong } from "../lib/models.ts";
import {
  loadSpotifyApi,
  onUnplayable,
  type SpotifyController,
} from "../lib/spotify-embed.ts";
import { PlayerHint } from "./player-hint.tsx";

const uriOf = (song: ListedSong) => `spotify:track:${song.spotifyId}`;

/** One Spotify player shared by all versions of a song, so only one plays. */
export function useTrackPlayer(first: ListedSong) {
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<SpotifyController | null>(null);
  const isReady = useRef(false);
  /** Clicked before Spotify was ready. */
  const pending = useRef<ListedSong | null>(null);
  const loaded = useRef(first.id);
  const [preloaded] = useState(first);
  const [song, setSong] = useState<ListedSong | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unplayableId, setUnplayableId] = useState<string | null>(null);

  function start(next: ListedSong) {
    if (!isReady.current) {
      pending.current = next;
    } else if (loaded.current === next.id) {
      controller.current!.resume();
    } else {
      loaded.current = next.id;
      controller.current!.loadUri(uriOf(next));
      controller.current!.play();
    }
  }

  // Spotify's server sometimes answers with an error page inside the frame,
  // which can only be told by the player never getting ready.
  useEffect(() => {
    if (!song || failed || isReady.current) return;
    const timer = setTimeout(() => {
      if (!isReady.current) setFailed(true);
    }, 8000);
    return () => clearTimeout(timer);
  }, [song, failed]);

  useEffect(() => {
    const container = host.current!;
    let cancelled = false;
    loadSpotifyApi()
      .then((api) => {
        if (cancelled) return;
        // Spotify replaces this element, so React must not own it.
        const target = document.createElement("div");
        container.replaceChildren(target);
        loaded.current = preloaded.id;
        api.createController(
          target,
          { uri: uriOf(preloaded), width: "100%", height: 80 },
          (created) => {
            if (cancelled) return created.destroy();
            controller.current = created;
            created.addListener("ready", () => {
              if (cancelled) return;
              isReady.current = true;
              setFailed(false);
              const next = pending.current;
              pending.current = null;
              if (next) start(next);
            });
            created.addListener("playback_update", ({ data }) => {
              if (!cancelled) setPlaying(!data.isPaused);
            });
            onUnplayable(created, () => {
              if (!cancelled) setUnplayableId(loaded.current);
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
      pending.current = null;
    };
  }, [preloaded]);

  return {
    host,
    failed,
    unplayable: song !== null && song.id === unplayableId,
    /** The song in the player, or null while the player is out of sight. */
    song,
    playing: (id: string) => playing && song?.id === id,
    toggle(next: ListedSong) {
      if (playing && song?.id === next.id) return controller.current?.pause();
      setSong(next);
      if (!failed) start(next);
    },
    close() {
      pending.current = null;
      if (isReady.current) controller.current?.pause();
      setSong(null);
    },
  };
}

/** Stays out of sight until a song is played. */
export function TrackPlayer({
  player,
}: {
  player: ReturnType<typeof useTrackPlayer>;
}) {
  const { host, song, failed, unplayable } = player;
  return (
    <div className={`track-player ${song ? "is-open" : ""}`} inert={!song}>
      <div ref={host} className="split-player-frame" hidden={failed || unplayable} />
      {song && (failed || unplayable) && (
        <PlayerHint song={song} unplayable={!failed} />
      )}
    </div>
  );
}
