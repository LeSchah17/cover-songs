import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Song } from "../lib/models.ts";

interface ReelImage {
  src: string;
  fallbackSrc?: string;
}

export interface Reel {
  images: ReelImage[];
  /** The two reels roll in opposite directions. */
  direction: "up" | "down";
  duration: number;
}

const artworkOf = (song: Song): ReelImage => ({
  src: song.alternateImageUrl || song.imageUrl,
  fallbackSrc: song.imageUrl,
});

/** Runs from the previous artwork through random ones to the next artwork. */
export function createReel(
  previous: Song,
  next: Song,
  between: string[],
  options: Pick<Reel, "direction" | "duration">,
): Reel {
  return {
    ...options,
    images: [
      artworkOf(previous),
      ...between.map((src) => ({ src })),
      artworkOf(next),
    ],
  };
}

const SPEED_UP = 0.2;
const SOFTNESS = 2.5;

/**
 * Share of the way covered at a time from 0 to 1. The reel speeds up briefly,
 * then loses speed evenly towards zero, so it glides to a halt. CSS curves
 * brake too late over this distance.
 */
function progressAt(time: number) {
  const slowDown = 1 - SPEED_UP;
  const total = SPEED_UP / 2 + slowDown / (SOFTNESS + 1);
  if (time < SPEED_UP) return time ** 2 / (2 * SPEED_UP) / total;
  const left = ((1 - time) / slowDown) ** (SOFTNESS + 1);
  return 1 - (left * slowDown) / (SOFTNESS + 1) / total;
}

const STEPS = Array.from({ length: 101 }, (_, step) => progressAt(step / 100));

/** Resolves once the image can be painted, also after switching to its fallback. */
async function whenPaintable(find: () => HTMLImageElement | null) {
  const deadline = performance.now() + 5000;
  while (performance.now() < deadline) {
    const image = find();
    if (!image) return;
    const painted = await Promise.race([
      image.decode().then(
        () => true,
        () => false,
      ),
      new Promise<boolean>((resolve) => setTimeout(resolve, 5000, false)),
    ]);
    if (painted) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function ReelArtwork({ src, fallbackSrc }: ReelImage) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      src={failed && fallbackSrc ? fallbackSrc : src}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

/** Covers the artwork like the window of a slot machine until it has stopped. */
export function ShuffleReel({
  reel,
  onStop,
}: {
  reel: Reel;
  onStop: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const stop = useEffectEvent(onStop);
  const { images, direction, duration } = reel;
  const last = images.length - 1;
  const from = direction === "up" ? 0 : -100 * last;
  const to = direction === "up" ? -100 * last : 0;

  useEffect(() => {
    const element = strip.current!;
    let cancelled = false;
    const animation = element.animate(
      STEPS.map((progress) => ({
        transform: `translateY(${from + (to - from) * progress}%)`,
      })),
      { duration, fill: "forwards" },
    );
    animation.finished
      // The same artwork lies below; removing the reel too early would flash.
      .then(() => {
        const art = element.closest(".split-art");
        return whenPaintable(
          () => art?.querySelector<HTMLImageElement>(".artwork img") ?? null,
        );
      })
      .then(() => {
        if (!cancelled) stop();
      })
      // Cancelled because the page was left.
      .catch(() => {});
    return () => {
      cancelled = true;
      animation.cancel();
    };
  }, [from, to, duration]);

  const ordered = images.map((image, index) => (
    <ReelArtwork key={index} {...image} />
  ));
  return (
    <div className="shuffle-reel" aria-hidden="true">
      <div ref={strip} style={{ transform: `translateY(${from}%)` }}>
        {direction === "up" ? ordered : ordered.reverse()}
      </div>
    </div>
  );
}
