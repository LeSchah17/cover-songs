import { useState } from "react";
import type { Song } from "../lib/models.ts";
import { TrackCard } from "./track-card.tsx";

export function PairPlayer({
  original,
  cover,
}: {
  original: Song;
  cover: Song;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  return (
    <div className="pair-player">
      <TrackCard
        song={original}
        label="01 / The original"
        active={activeId === original.id}
        onActivate={() => setActiveId(original.id)}
      />
      <div className="versus" aria-hidden="true">
        &
      </div>
      <TrackCard
        song={cover}
        label="02 / The cover"
        active={activeId === cover.id}
        onActivate={() => setActiveId(cover.id)}
      />
    </div>
  );
}
