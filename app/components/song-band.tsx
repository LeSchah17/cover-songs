import {
  memo,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useNavigate } from "react-router";
import type { ListedFamily, ListedSong } from "../lib/models.ts";
import { readableOn } from "../lib/color.ts";
import { letterOf } from "../lib/songs.ts";
import { Artwork } from "./artwork.tsx";
import { PauseIcon, PlayIcon } from "./icons.tsx";
import { TrackPlayer, useTrackPlayer } from "./track-player.tsx";

/** Scroll distance from one song to the next. */
const STEP = 240;
/** Songs rendered on each side of the current one. */
const REACH = 4;
/** Pixels the pointer moves up or down from one record to the next. */
const FLIP = 44;
/** Songs inside the frame on the miniature. */
const WINDOW = 5;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Where a song stands, by its distance from the middle in songs. */
function placeAt(offset: number): Record<string, string | number> {
  const distance = Math.abs(offset);
  const near = Math.min(distance, 1);
  const turned = near * near * (3 - 2 * near);
  const beyond = Math.max(0, distance - 1);
  // Frontal in the middle; the neighbors turn towards it evenly.
  const angle = -Math.sign(offset) * turned * 24;
  const z = -turned * 0.3 - beyond * 0.3;
  return {
    transform: `translate3d(calc(var(--gap) * ${offset.toFixed(4)}), 0, calc(var(--size) * ${z.toFixed(4)})) rotateY(${angle.toFixed(2)}deg)`,
    "--spread": (1 - turned).toFixed(3),
    "--shade": clamp(turned * 0.4 + beyond * 0.25, 0, 0.85).toFixed(2),
  };
}

/** Lingers at every whole record, so each one is seen while dragging on. */
const linger = (value: number) =>
  value - (Math.sin(value * 2 * Math.PI) / (2 * Math.PI)) * 0.7;

/** Left positions in percent that keep at least `gap` between two letters. */
function spreadLetters(positions: number[], gap: number) {
  const spread = [...positions];
  for (let i = 1; i < spread.length; i++)
    spread[i] = Math.max(spread[i]!, spread[i - 1]! + gap);
  let limit = 100 - gap;
  for (let i = spread.length - 1; i >= 0; i--) {
    spread[i] = Math.min(spread[i]!, limit);
    limit = spread[i]! - gap;
  }
  return spread;
}

/** The song in the middle. */
export const visibleInBand = () =>
  document.querySelector<HTMLElement>('.band-item[aria-hidden="false"]')
    ?.dataset.song;

/**
 * All songs as one long band of record sleeves, each with its covers behind it
 * to flip through like in a crate. Native scrolling moves it, so wheel,
 * trackpad, and touch behave as usual; the drawing follows with a soft delay.
 */
export function SongBand({
  families,
  startId,
  urlFor,
}: {
  families: ListedFamily[];
  startId: string | null;
  urlFor: (openId: string | null) => string;
}) {
  const last = families.length - 1;
  const [start] = useState(() =>
    Math.max(
      0,
      families.findIndex(({ original }) => original.id === startId),
    ),
  );
  const [current, setCurrent] = useState(start);
  /** The song that stands still in the middle; only it loads large images. */
  const [resting, setResting] = useState(start);
  /** The record facing the front: 0 is the original, then its covers. */
  const [flipped, setFlipped] = useState({ song: start, record: 0 });
  const scroller = useRef<HTMLDivElement>(null);
  const minis = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const items = useRef(new Map<number, HTMLElement>());
  /** What is drawn, in songs; follows the scroll position. */
  const position = useRef(start);
  const loop = useRef(0);
  const held = useRef(false);
  const dragged = useRef(false);
  const navigate = useNavigate();

  const { original, covers } = families[current]!;
  const records = [original, ...covers];
  const front = flipped.song === current ? flipped.record : 0;

  function draw() {
    for (const [index, element] of items.current)
      for (const [name, value] of Object.entries(
        placeAt(index - position.current),
      ))
        // Unchanged values would still restyle the sleeves.
        if (element.style.getPropertyValue(name) !== String(value))
          element.style.setProperty(name, String(value));
    const left = clamp(
      position.current + 0.5 - WINDOW / 2,
      0,
      Math.max(0, families.length - WINDOW),
    );
    frame.current!.style.left = `${(left / families.length) * 100}%`;
  }

  // Songs that just entered the band get their place before they are painted.
  useLayoutEffect(() => {
    draw();
    for (const [index, element] of items.current)
      // A pulled stack follows the pointer instead.
      if (!("pulled" in element.dataset))
        element.style.setProperty(
          "--front",
          String(index === current ? front : 0),
        );
  });

  const target = () =>
    clamp(scroller.current!.scrollLeft / STEP, 0, last);

  function goTo(index: number) {
    scroller.current!.scrollLeft = clamp(index, 0, last) * STEP;
  }

  /** Keeps the song in the address, for going back and switching views. */
  const remember = useEffectEvent((index: number) => {
    const { id } = families[index]!.original;
    if (new URLSearchParams(window.location.search).get("open") === id) return;
    navigate(urlFor(id), {
      replace: true,
      preventScrollReset: true,
      defaultShouldRevalidate: false,
    });
  });

  const follow = useEffectEvent(() => {
    if (loop.current) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let before = performance.now();
    const tick = (now: number) => {
      const goal = target();
      const share = calm ? 1 : 1 - Math.exp((before - now) / (held.current ? 30 : 110));
      before = now;
      position.current += (goal - position.current) * share;
      const arrived = Math.abs(goal - position.current) < 0.002;
      if (arrived) {
        position.current = goal;
        setResting(Math.round(goal));
      }
      setCurrent(Math.round(position.current));
      draw();
      loop.current = arrived ? 0 : requestAnimationFrame(tick);
    };
    loop.current = requestAnimationFrame(tick);
  });

  useEffect(() => {
    const element = scroller.current!;
    element.scrollLeft = start * STEP;
    let moved = false;
    let settled = start;
    let rest: ReturnType<typeof setTimeout>;
    // After a pause, a song moves into the middle. A small push is enough to
    // reach the next one in that direction.
    const settle = () => {
      clearTimeout(rest);
      rest = setTimeout(() => {
        if (held.current) return settle();
        const at = target();
        const way = at - settled;
        const index =
          Math.abs(way) < 0.12
            ? settled
            : way > 0
              ? Math.ceil(at - 0.12)
              : Math.floor(at + 0.12);
        settled = index;
        goTo(index);
        if (moved) remember(index);
      }, 160);
    };
    const onScroll = () => {
      if (Math.abs(target() - start) > 0.01) moved = true;
      follow();
      settle();
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))
        return;
      const delta = event.deltaY * (event.deltaMode ? 30 : 1);
      // At both ends, the page scrolls on.
      const at = target();
      if ((delta < 0 && at <= 0) || (delta > 0 && at >= last)) return;
      event.preventDefault();
      element.scrollLeft += delta;
    };
    element.addEventListener("scroll", onScroll);
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(rest);
      cancelAnimationFrame(loop.current);
      loop.current = 0;
      element.removeEventListener("scroll", onScroll);
      element.removeEventListener("wheel", onWheel);
    };
  }, [start, last]);

  /** Follows the pointer until it is released, also outside the element. */
  function track(
    onMove: (event: PointerEvent) => void,
    onEnd?: (event: PointerEvent) => void,
  ) {
    held.current = true;
    const stop = (event: PointerEvent) => {
      held.current = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      onEnd?.(event);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  /**
   * Sideways, the band stays under the finger or mouse; up and down, the stack
   * in the middle flips along, over as many records as the pointer passes.
   */
  function dragBand(event: React.PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return;
    dragged.current = false;
    const { clientX: x, clientY: y } = event;
    const element = scroller.current!;
    const item = items.current.get(current)!;
    const scroll = element.scrollLeft;
    const song = Math.round(target());
    const size = item.offsetWidth;
    // One gap, as in the CSS, is one song.
    const gap = Math.max(size * 1.12, element.clientWidth * 0.27);
    let axis: "x" | "y" | undefined;
    const first = front;
    let pulled = first;
    let before = { at: 0, time: event.timeStamp };
    /** Pixels per millisecond along the axis. */
    let speed = 0;
    track(
      ({ clientX, clientY, timeStamp }) => {
        const right = clientX - x;
        const down = clientY - y;
        if (!axis) {
          if (Math.hypot(right, down) < 6) return;
          axis = Math.abs(right) > Math.abs(down) ? "x" : "y";
          dragged.current = true;
        }
        const at = axis === "x" ? right : down;
        const time = Math.max(1, timeStamp - before.time);
        speed += ((at - before.at) / time - speed) * Math.min(1, time / 40);
        before = { at, time: timeStamp };
        if (axis === "x") {
          element.scrollLeft = scroll - (right / gap) * STEP;
          return;
        }
        // At both ends of the stack, the record only gives way a little.
        pulled = clamp(first + down / FLIP, -0.4, covers.length + 0.4);
        const shown = clamp(linger(pulled), -0.06, covers.length + 0.06);
        item.dataset.pulled = "";
        item.style.setProperty("--front", shown.toFixed(3));
        flipTo(Math.round(pulled));
      },
      ({ type, timeStamp }) => {
        // Holding still before letting go is no flick.
        const flick =
          type === "pointerup" &&
          Math.abs(speed) > 0.25 &&
          timeStamp - before.time < 80;
        if (axis === "x") {
          const way = -before.at / gap - (flick ? (speed * 160) / gap : 0);
          const steps = Math.round(way);
          goTo(song + (steps || (flick ? -Math.sign(speed) : 0)));
        } else if (axis === "y") {
          let next = Math.round(pulled + (flick ? (speed * 60) / FLIP : 0));
          // The slightest flick reaches the next record.
          if (flick && next === first) next += Math.sign(speed);
          next = clamp(next, 0, covers.length);
          // The records move on from where they are.
          delete item.dataset.pulled;
          item.style.setProperty("--front", String(next));
          flipTo(next);
        }
      },
    );
  }

  function dragMap(event: React.PointerEvent) {
    if (event.button !== 0) return;
    const { left, width } = minis.current!.getBoundingClientRect();
    const move = (clientX: number) =>
      goTo(((clientX - left) / width) * families.length - 0.5);
    move(event.clientX);
    track(({ clientX }) => move(clientX));
  }

  function flipTo(record: number) {
    const next = clamp(record, 0, covers.length);
    setFlipped((before) =>
      before.song === current && before.record === next
        ? before
        : { song: current, record: next },
    );
  }

  const player = useTrackPlayer(original);
  const playFront = useRef(() => {});
  useEffect(() => {
    playFront.current = () => player.toggle(records[front]!);
  });
  // The player belongs to the front record and goes with it.
  const frontId = records[front]!.id;
  const leave = useEffectEvent(() => {
    if (player.song && player.song.id !== frontId) player.close();
  });
  useEffect(() => leave(), [frontId]);

  // Stable, so sleeves that did not change are not rendered again.
  const [pick] = useState(() => (id: string, isFront: boolean) => {
    if (isFront) return playFront.current();
    const song = families.findIndex(({ original, covers }) =>
      [original, ...covers].some((record) => record.id === id),
    );
    const { original, covers } = families[song]!;
    setFlipped({
      song,
      record: [original, ...covers].findIndex((record) => record.id === id),
    });
  });

  /** The whole page listens, so nothing has to be focused first. */
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
      return;
    const element = event.target as HTMLElement;
    if (element.closest("input, select, textarea")) return;
    if (["Enter", " "].includes(event.key)) {
      if (element.closest("a, button")) return;
      event.preventDefault();
      player.toggle(records[front]!);
      return;
    }
    // Down tips the front record over, the way it moves.
    const flip = { ArrowDown: front + 1, ArrowUp: front - 1 }[event.key];
    // The drawing may still be on its way to the last target.
    const at = Math.round(target());
    const next = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      PageUp: at - 5,
      PageDown: at + 5,
      Home: 0,
      End: last,
    }[event.key];
    if (flip === undefined && next === undefined) return;
    event.preventDefault();
    if (flip !== undefined) flipTo(flip);
    else goTo(next!);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // The name of the front record stays visible in a long row.
  useEffect(() => {
    const row = names.current!;
    const name = row.children[front] as HTMLElement;
    row.scrollTo({
      left: name.offsetLeft - (row.clientWidth - name.offsetWidth) / 2,
      behavior: "smooth",
    });
  }, [current, front]);

  const from = Math.max(0, current - REACH);
  const letters = new Map<string, number>();
  families.forEach((family, index) => {
    const letter = letterOf(family.original.title);
    if (!letters.has(letter)) letters.set(letter, index);
  });
  const lefts = [...letters.values()].map(
    (index) => (index / families.length) * 100,
  );
  const wide = spreadLetters(lefts, 1.3);
  const narrow = spreadLetters(lefts, 3.4);

  return (
    <section
      className="band"
      aria-label="All songs as a band"
      style={
        {
          "--band-color": original.backgroundColor,
        } as CSSProperties
      }
    >
      <div
        ref={scroller}
        className="band-scroller"
        tabIndex={0}
        role="group"
        aria-label="Songs from A to Z. Use the arrow keys to move."
        onPointerDown={dragBand}
        onDragStart={(event) => event.preventDefault()}
      >
        <div
          className="band-track"
          style={{ width: `calc(100% + ${last * STEP}px)` }}
        >
          <div className="band-stage">
            <div className="band-scene">
              {families
                .slice(from, current + REACH + 1)
                .map((family, offset) => {
                  const index = from + offset;
                  const isCurrent = index === current;
                  return (
                    <div
                      key={family.original.id}
                      ref={(element) => {
                        items.current.set(index, element!);
                        return () => {
                          items.current.delete(index);
                        };
                      }}
                      className="band-item"
                      data-song={family.original.id}
                      aria-hidden={!isCurrent}
                      style={
                        {
                          "--count": family.covers.length,
                          ...placeAt(index - current),
                        } as CSSProperties
                      }
                      onClickCapture={(event) => {
                        if (dragged.current || !isCurrent) {
                          event.preventDefault();
                          event.stopPropagation();
                        }
                        if (!dragged.current && !isCurrent) goTo(index);
                      }}
                    >
                      {[family.original, ...family.covers].map(
                        (song, place) => (
                          <Sleeve
                            key={song.id}
                            song={song}
                            place={place}
                            isFront={place === (isCurrent ? front : 0)}
                            large={index === resting}
                            flips={isCurrent && family.covers.length > 0}
                            onPick={pick}
                          />
                        ),
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
      <div className="band-caption">
        <div className="band-title">
          <h2>{original.title}</h2>
          <TrackPlayer player={player} />
        </div>
        <div className="band-controls">
          <div ref={names} className="band-records">
          {records.map((song, record) => (
            <button
              key={song.id}
              type="button"
              aria-pressed={record === front}
              onClick={() => flipTo(record)}
            >
              <span className="sr-only">
                {song.isOriginal ? "Original by " : "Cover by "}
              </span>
              {song.artist}
            </button>
          ))}
          </div>
          <button
            type="button"
            className="band-play"
            onClick={() => player.toggle(records[front]!)}
          >
            {player.playing(frontId) ? <PauseIcon /> : <PlayIcon />}
            {player.playing(frontId) ? "Pause" : "Play"}
          </button>
        </div>
      </div>
      <div
        className="band-map"
        style={{ "--total": families.length } as CSSProperties}
        onPointerDown={dragMap}
      >
        <div className="band-letters">
          {[...letters].map(([letter, index], order) => (
            <button
              key={letter}
              type="button"
              aria-label={`Go to ${letter}`}
              aria-current={
                letterOf(original.title) === letter ? "true" : undefined
              }
              style={
                {
                  "--at": `${wide[order]}%`,
                  "--at-narrow": `${narrow[order]}%`,
                } as CSSProperties
              }
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => goTo(index)}
            >
              {letter}
            </button>
          ))}
        </div>
        <div
          ref={minis}
          className="band-minis"
          aria-hidden="true"
        >
          <Minis families={families} />
          <div ref={frame} className="band-window" />
        </div>
      </div>
    </section>
  );
}

const Minis = memo(function Minis({ families }: { families: ListedFamily[] }) {
  return families.map(({ original }) => (
    <img
      key={original.id}
      // Spotify's 64 px version.
      src={original.imageUrl.replace("ab67616d0000b273", "ab67616d00004851")}
      alt=""
      draggable={false}
    />
  ));
});

/** Spotify's 300 px version. */
const smallImage = (url: string) =>
  url.replace("ab67616d0000b273", "ab67616d00001e02");

/** A record sleeve with a spine. The front one plays, others come to the front. */
const Sleeve = memo(function Sleeve({
  song,
  place,
  isFront,
  large,
  flips,
  onPick,
}: {
  song: ListedSong;
  /** Its place in the stack; the original is 0. */
  place: number;
  isFront: boolean;
  large: boolean;
  /** Whether its back can come into view. */
  flips: boolean;
  onPick: (id: string, isFront: boolean) => void;
}) {
  return (
    // The names and the play button below do the same for the keyboard.
    <div
      className="sleeve"
      style={
        {
          "--index": place,
          "--sleeve": song.backgroundColor,
          color: readableOn(song.backgroundColor),
        } as CSSProperties
      }
      onClick={() => onPick(song.id, isFront)}
    >
      <Artwork
        src={song.alternateImageUrl || song.imageUrl}
        fallbackSrc={song.imageUrl}
        alt={`${song.title} by ${song.artist}`}
        small={!large}
        eager
      />
      <span className="sleeve-spine" aria-hidden="true">
        <b>{song.artist}</b> {song.title}
      </span>
      <span className="sleeve-edge" />
      <span className="sleeve-top" />
      {flips && (
        <span className="sleeve-back">
          <img src={smallImage(song.imageUrl)} alt="" draggable={false} />
        </span>
      )}
    </div>
  );
});
