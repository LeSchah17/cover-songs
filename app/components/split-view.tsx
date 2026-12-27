import { useEffect, useState, type CSSProperties } from "react";
import { Form } from "react-router";
import type { SongPair } from "../lib/models.ts";
import { readableOn } from "../lib/color.ts";
import { ShuffleIcon } from "./icons.tsx";
import { createReel, type Reel } from "./shuffle-reel.tsx";
import { RecordStack } from "./record-stack.tsx";
import { SplitSide } from "./split-side.tsx";

interface Reels {
  left: Reel | null;
  right: Reel | null;
}

const NO_REELS: Reels = { left: null, right: null };

export function SplitView({
  pair,
  reelArtworks,
  busy,
}: {
  pair: SongPair;
  reelArtworks: string[];
  busy: boolean;
}) {
  const { original, cover, covers } = pair;
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [shuffled, setShuffled] = useState(false);
  const [reels, setReels] = useState(NO_REELS);
  const [shown, setShown] = useState({ pair, reelArtworks });
  const spinning = Boolean(reels.left || reels.right);

  // Only the shuffle button starts the reels; other links switch directly.
  if (
    shown.pair.original.id !== original.id ||
    shown.pair.cover.id !== cover.id
  ) {
    setShown({ pair, reelArtworks });
    setShuffled(false);
    setReels(
      shuffled
        ? {
            left: createReel(
              shown.pair.original,
              original,
              shown.reelArtworks.slice(0, 8),
              { direction: "up", duration: 1700 },
            ),
            right: createReel(
              shown.pair.cover,
              cover,
              shown.reelArtworks.slice(8),
              { direction: "down", duration: 2200 },
            ),
          }
        : NO_REELS,
    );
  }

  // The next shuffle rolls through these, so they are loaded ahead of it.
  useEffect(() => {
    for (const src of shown.reelArtworks) new Image().src = src;
  }, [shown.reelArtworks]);

  return (
    <section
      className={[
        "split-view",
        covers.length > 1 && "has-stack",
        spinning && "is-shuffling",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{ "--behind": covers.length - 1 } as CSSProperties}
      aria-label="Original and cover"
    >
      <SplitSide
        song={original}
        side="left"
        active={playingId !== cover.id}
        onPlay={() => setPlayingId(original.id)}
        reel={reels.left}
        onReelStop={() => setReels((current) => ({ ...current, left: null }))}
      />
      <SplitSide
        song={cover}
        side="right"
        active={playingId !== original.id}
        onPlay={() => setPlayingId(cover.id)}
        reel={reels.right}
        onReelStop={() => setReels((current) => ({ ...current, right: null }))}
        stack={
          covers.length > 1 && <RecordStack covers={covers} current={cover} />
        }
      >
        {covers.length > 1 && (
          <a className="split-more" href="#covers">
            {covers.length} covers<span> of this song</span> ↓
          </a>
        )}
      </SplitSide>
      <Form
        method="get"
        action="/"
        preventScrollReset
        className="split-shuffle"
        onSubmit={() =>
          setShuffled(!matchMedia("(prefers-reduced-motion: reduce)").matches)
        }
        style={
          {
            "--from": original.accentColor,
            "--to": cover.accentColor,
            color: readableOn(original.accentColor, cover.accentColor),
          } as CSSProperties
        }
      >
        <input type="hidden" name="exclude" value={original.id} />
        <button type="submit" disabled={busy || spinning} aria-label="Shuffle: show another song">
          <ShuffleIcon />
        </button>
      </Form>
    </section>
  );
}
