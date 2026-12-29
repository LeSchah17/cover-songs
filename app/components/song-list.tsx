import {
  Fragment,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router";
import type { ListedFamily } from "../lib/models.ts";
import { readableOn } from "../lib/color.ts";
import { letterOf } from "../lib/songs.ts";
import { Artwork } from "./artwork.tsx";
import { PauseIcon, PlayIcon } from "./icons.tsx";
import { TrackPlayer, useTrackPlayer } from "./track-player.tsx";

const PAGE = 24;

/** How far the list was loaded, so going back finds the same position. */
let loaded = { list: "", count: PAGE };

/** Has the grid begin with so many songs when it appears next. */
export function loadSongs(list: string, count: number) {
  loaded = { list, count: Math.max(count, PAGE) };
}

/** The first song whose artwork shows below a height in the window. */
function tileBelow(top: number) {
  const tiles = document.querySelectorAll<HTMLElement>(".song-tile");
  for (const tile of tiles) {
    const stack = (
      tile.querySelector(".tile-stack") ?? tile
    ).getBoundingClientRect();
    if (stack.top + stack.height / 2 > top) return tile;
  }
  return tiles[tiles.length - 1];
}

/** Where the list begins below the heading and the letters. */
const listTop = () =>
  Math.max(
    0,
    ...[...document.querySelectorAll(".page-heading, .letter-nav")].map(
      (element) => element.getBoundingClientRect().bottom,
    ),
  );

/** The rows of the grid by their first tiles. */
function gridRows() {
  const grid = document.querySelector<HTMLElement>(".song-grid")!;
  const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  const tiles = grid.querySelectorAll<HTMLElement>(".song-tile");
  return {
    columns,
    count: Math.ceil(tiles.length / columns),
    top: (row: number) =>
      tiles[row * columns]?.getBoundingClientRect().top ??
      grid.getBoundingClientRect().bottom,
  };
}

/** The song the list shows right now: an opened one, or the first in view. */
export function visibleInList(): string | undefined {
  const top = listTop();
  const crate = document.querySelector<HTMLElement>(".crate");
  if (crate) {
    const { top: start, bottom: end } = crate.getBoundingClientRect();
    if (end > top + 80 && start < window.innerHeight - 80)
      return crate.dataset.song;
  }
  return tileBelow(top)?.dataset.song;
}

/**
 * All songs from A to Z, as records in a grid or as lines of text. More records
 * appear shortly before the end is reached.
 */
export function SongList({
  id,
  families,
  openId,
  urlFor,
  text = false,
}: {
  /** Changes with the filters. */
  id: string;
  families: ListedFamily[];
  openId: string | null;
  urlFor: (openId: string | null) => string;
  /** Only text; the covers show up at the pointer. */
  text?: boolean;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(loaded.list === id ? loaded.count : PAGE);
  const end = useRef<HTMLDivElement>(null);
  const openIndex = families.findIndex(
    ({ original }) => original.id === openId,
  );
  // The songs after an opened one fill its row.
  const shown = text ? families.length : Math.max(count, openIndex + 9);
  const complete = shown >= families.length;

  useEffect(() => {
    if (!text) loaded = { list: id, count: shown };
  }, [id, shown, text]);

  useEffect(() => {
    if (complete) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry!.isIntersecting) setCount(shown + PAGE);
      },
      { rootMargin: "900px" },
    );
    observer.observe(end.current!);
    return () => observer.disconnect();
  }, [complete, shown]);

  const letters = new Map<string, number>();
  families.forEach(({ original }, index) => {
    const letter = letterOf(original.title);
    if (!letters.has(letter)) letters.set(letter, index);
  });

  // A song that is open from the start is shown without scrolling there.
  const arrived = useRef(false);
  useEffect(() => {
    arrived.current = true;
    return () => {
      arrived.current = false;
    };
  }, []);

  return (
    <>
      {letters.size > 1 && (
        <LetterNav
          letters={[...letters.keys()]}
          starts={[...letters.values(), families.length]}
          onLoadAll={() => {
            if (!complete) flushSync(() => setCount(families.length));
          }}
          complete={complete}
          onPick={(letter) => {
            // The list jumps right after this, so the target must exist.
            const index = letters.get(letter)!;
            if (index + PAGE > shown) flushSync(() => setCount(index + PAGE));
          }}
        />
      )}
      <div ref={grid} className={`song-grid ${text ? "is-text" : ""}`}>
        {text && (
          <div className="text-head" aria-hidden="true">
            <span />
            <span>Song</span>
            <span>Original</span>
            <span>Covers</span>
            <span>Genre</span>
          </div>
        )}
        {families.slice(0, shown).map((family, index) => {
          const { original } = family;
          const letter = letterOf(original.title);
          const open = original.id === openId;
          const Tile = text ? SongLine : SongTile;
          return (
            <Fragment key={original.id}>
              <Tile
                family={family}
                letter={letters.get(letter) === index ? letter : undefined}
                open={open}
                to={urlFor(open ? null : original.id)}
              />
              {open && (
                <Crate
                  family={family}
                  closeUrl={urlFor(null)}
                  arrived={arrived}
                />
              )}
            </Fragment>
          );
        })}
      </div>
      {text && <HoverCovers grid={grid} families={families} />}
      {!complete && (
        <div ref={end} className="list-end" role="status">
          Loading more songs…
        </div>
      )}
    </>
  );
}

/** Pixels to scroll up until the search returns; less can be an accident. */
const RETURN = 12;
/** Pixels between two letters on the dial. */
const LETTER = 44;
/** Degrees between two letters; the radius in the CSS is 760 px. */
const TURN = (LETTER / 760) * (180 / Math.PI);

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * All letters to jump to; the one that is being looked at is marked. Wide
 * screens show them on a dial at the edge that turns with the list and can be
 * dragged, others in a row at the top. The heading with the search returns on
 * the way up.
 */
function LetterNav({
  letters,
  starts,
  complete,
  onPick,
  onLoadAll,
}: {
  letters: string[];
  /** The first song of each letter, and the number of songs. */
  starts: number[];
  /** Whether the end of the list is loaded. */
  complete: boolean;
  onPick: (letter: string) => void;
  onLoadAll: () => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const wheel = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const picked = useRef<number | null>(null);
  /** What the dial shows, in letters, and where it is going. */
  const at = useRef(0);
  const goal = useRef(0);
  const loop = useRef(0);
  const dragging = useRef(false);
  const dragged = useRef(false);

  function turnTo(value: number) {
    at.current = value;
    wheel.current!.style.transform = `rotate(${(value * TURN).toFixed(3)}deg)`;
    setActive(clamp(Math.round(value), 0, letters.length - 1));
  }

  const turn = useEffectEvent((value: number) => {
    goal.current = value;
    if (loop.current || dragging.current) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let before = performance.now();
    const tick = (now: number) => {
      loop.current = 0;
      if (dragging.current || !wheel.current) return;
      const way = goal.current - at.current;
      const arrived = calm || Math.abs(way) < 0.003;
      const share = 1 - Math.exp((before - now) / 90);
      before = now;
      turnTo(arrived ? goal.current : at.current + way * share);
      if (!arrived) loop.current = requestAnimationFrame(tick);
    };
    loop.current = requestAnimationFrame(tick);
  });

  /** The place of a height in the window, in letters. */
  const letterAt = useEffectEvent((height: number) => {
    const rows = gridRows();
    // The last row that begins above.
    let low = 0;
    let high = rows.count - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (rows.top(middle) <= height) low = middle;
      else high = middle - 1;
    }
    const top = rows.top(low);
    const share = clamp((height - top) / (rows.top(low + 1) - top), 0, 0.999);
    const song = Math.min((low + share) * rows.columns, starts.at(-1)! - 0.01);
    const letter = Math.max(
      0,
      starts.findLastIndex((start) => start <= song),
    );
    const part = (song - starts[letter]!) / (starts[letter + 1]! - starts[letter]!);
    // It rests at a letter and moves on shortly before the next one begins.
    const near = clamp((part - 0.6) / 0.4, 0, 1);
    return Math.min(
      letter + near * near * (3 - 2 * near),
      letters.length - 1,
    );
  });

  useEffect(() => {
    const page = nav.current!.closest<HTMLElement>(".songs-page")!;
    const heading = page.querySelector<HTMLElement>(".page-heading")!;
    const measure = new ResizeObserver(() =>
      page.style.setProperty("--heading", `${heading.offsetHeight}px`),
    );
    measure.observe(heading);

    let frame = 0;
    let turned = window.scrollY;
    /** Shows the heading on the way up and hides it on the way down. */
    const raise = () => {
      const { scrollHeight } = document.documentElement;
      // Safari scrolls past both ends and back.
      const y = clamp(window.scrollY, 0, scrollHeight - window.innerHeight);
      const up = turned - y;
      const jump = picked.current !== null || dragging.current;
      if (jump || up < 0) delete page.dataset.raised;
      // A jump to another place is not a way up.
      else if (up > RETURN && up < window.innerHeight)
        page.dataset.raised = "";
      if (jump || up < 0 || up > RETURN) turned = y;
    };
    const update = () => {
      frame = 0;
      // The view has just been switched.
      if (!nav.current) return;
      raise();
      if (dragging.current) return;
      // A picked letter can start in the middle of a row.
      if (picked.current !== null) {
        turn(picked.current);
        picked.current = null;
        return;
      }
      const top = listTop();
      const { scrollHeight } = document.documentElement;
      const left = scrollHeight - window.innerHeight - window.scrollY;
      // The last rows cannot reach the top, so the end counts further down.
      const below = complete
        ? Math.max(0, window.innerHeight - top - left)
        : 0;
      // Lines of text are lower than records.
      const line = page.querySelector<HTMLElement>(".song-tile")!.offsetHeight;
      turn(letterAt(top + below + Math.min(60, line / 2)));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(loop.current);
      loop.current = 0;
      measure.disconnect();
      delete page.dataset.raised;
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [complete]);

  // On a phone, the letters scroll along.
  useEffect(() => {
    const row = nav.current!;
    const link = row.querySelector<HTMLElement>("[aria-current]");
    if (link)
      row.scrollTo({
        left: link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2,
        behavior: "smooth",
      });
  }, [active]);

  /** Moves the list to a place on the dial. */
  function scrollToLetter(value: number) {
    const letter = Math.min(Math.floor(value), letters.length - 1);
    const song =
      starts[letter]! +
      (value - letter) * (starts[letter + 1]! - starts[letter]!);
    const rows = gridRows();
    const row = Math.floor(song / rows.columns);
    const top = rows.top(row);
    const share = song / rows.columns - row;
    window.scrollBy({
      top: top + share * (rows.top(row + 1) - top) - 14,
      behavior: "instant",
    });
  }

  function dragDial(event: React.PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return;
    dragged.current = false;
    const y = event.clientY;
    const first = at.current;
    const onMove = ({ clientY }: PointerEvent) => {
      if (!dragging.current) {
        if (Math.abs(clientY - y) < 5) return;
        onLoadAll();
        dragging.current = dragged.current = true;
      }
      const value = clamp(
        first - (clientY - y) / LETTER,
        0,
        letters.length - 1,
      );
      turnTo(value);
      scrollToLetter(value);
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      if (!dragging.current) return;
      dragging.current = false;
      // It settles at the letter in the middle.
      const letter = Math.round(at.current);
      picked.current = letter;
      scrollToLetter(letter);
      turn(letter);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  const links = letters.map((letter, index) => ({
    key: letter,
    href: `#letter-${letter}`,
    "aria-current": index === active ? ("true" as const) : undefined,
    onClick: (event: React.MouseEvent) => {
      event.preventDefault();
      if (dragged.current) {
        dragged.current = false;
        return;
      }
      onPick(letter);
      picked.current = index;
      turn(index);
      // Phones can skip the jump of the link itself.
      document
        .getElementById(`letter-${letter}`)!
        .scrollIntoView({ block: "start", behavior: "instant" });
    },
    children: letter,
  }));

  return (
    <>
      <nav ref={nav} className="letter-nav" aria-label="Jump to a letter">
        {links.map(({ key, ...link }) => (
          <a key={key} {...link} />
        ))}
      </nav>
      <nav
        className="letter-dial"
        aria-label="Jump to a letter"
        onPointerDown={dragDial}
        onDragStart={(event) => event.preventDefault()}
      >
        <div ref={wheel} className="dial-wheel">
          {links.map(({ key, ...link }, index) => (
            <Fragment key={key}>
              <a
                {...link}
                style={{ "--turn": `${-index * TURN}deg` } as CSSProperties}
                onFocus={(event) => {
                  // Reached with the keyboard, it turns into view.
                  if (event.currentTarget.matches(":focus-visible"))
                    turn(index);
                }}
              />
              {index < letters.length - 1 &&
                [1, 2, 3, 4].map((tick) => (
                  <i
                    key={tick}
                    style={
                      {
                        "--turn": `${-(index + tick / 5) * TURN}deg`,
                      } as CSSProperties
                    }
                  />
                ))}
            </Fragment>
          ))}
        </div>
      </nav>
    </>
  );
}

function SongTile({
  family: { original, covers },
  letter,
  open,
  to,
}: {
  family: ListedFamily;
  /** Only on the first song of a letter. */
  letter?: string;
  open: boolean;
  to: string;
}) {
  return (
    <Link
      className="song-tile"
      id={letter && `letter-${letter}`}
      data-song={original.id}
      to={to}
      replace
      preventScrollReset
      defaultShouldRevalidate={false}
      aria-expanded={open}
    >
      <span className="tile-letter" aria-hidden="true">
        {letter}
      </span>
      <span
        className="tile-stack"
        style={{ "--count": covers.length } as CSSProperties}
      >
        {[original, ...covers].map((song, index) => (
          <span
            key={song.id}
            style={{ "--position": index, zIndex: -index } as CSSProperties}
          >
            <Artwork
              src={song.alternateImageUrl || song.imageUrl}
              fallbackSrc={song.imageUrl}
              alt=""
              small
            />
          </span>
        ))}
      </span>
      <h2>{original.title}</h2>
      <p>{original.artist}</p>
      <p className="tile-covers">
        <span>
          {covers.length} {covers.length === 1 ? "cover" : "covers"}:
        </span>{" "}
        {covers.map((cover) => cover.artist).join(" · ")}
      </p>
    </Link>
  );
}

/** A song in the text view. Without a mouse, it has a small cover. */
function SongLine({
  family: { original, covers },
  letter,
  open,
  to,
}: {
  family: ListedFamily;
  letter?: string;
  open: boolean;
  to: string;
}) {
  return (
    <Link
      className="song-tile song-line"
      id={letter && `letter-${letter}`}
      data-song={original.id}
      to={to}
      replace
      preventScrollReset
      defaultShouldRevalidate={false}
      aria-expanded={open}
    >
      <span className="line-letter" aria-hidden="true">
        {letter}
      </span>
      <Artwork
        className="line-cover"
        src={original.alternateImageUrl || original.imageUrl}
        fallbackSrc={original.imageUrl}
        alt=""
        small
      />
      <h2>{original.title}</h2>
      <span className="line-artist">{original.artist}</span>
      <span className="line-covers">
        {covers.map((cover) => cover.artist).join(" · ")}
      </span>
      <span className="line-genre">{original.genres.at(-1)}</span>
    </Link>
  );
}

/** Milliseconds from one flip to the next; a flip takes 700 of them. */
const FLIP_EVERY = 2200;

/**
 * One sleeve that tips over to show the next record. It first runs through all
 * of them without a stop, so it is clear that there are several, and then goes
 * on slowly.
 */
function FlipCover({ songs }: { songs: ListedFamily["covers"] }) {
  const box = useRef<HTMLSpanElement>(null);
  const [turn, setTurn] = useState(0);
  const { length } = songs;
  // Many records are not to take longer than a moment.
  const quick = clamp(1400 / length, 130, 260);
  useEffect(() => {
    if (length < 2) return;
    let timer = 0;
    let gone = false;
    const next = () => {
      if (!gone) setTurn(turn + 1);
    };
    if (turn === 0) {
      // Without the images, the quick round would only show empty sleeves.
      const images = box.current!.querySelectorAll("img");
      Promise.allSettled([...images].map((image) => image.decode())).then(next);
      timer = window.setTimeout(next, 700);
    } else timer = window.setTimeout(next, turn < length ? quick : FLIP_EVERY);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [turn, length, quick]);
  // The side that turns away keeps its record until it is out of sight.
  const sides = turn % 2 ? [turn - 1, turn] : [turn, Math.max(turn - 1, 0)];
  return (
    <span ref={box} className="flip-cover">
      <span
        style={{
          transform: `rotateX(${turn * -180}deg)`,
          // A little longer than the time to the next one, so it never stops.
          transition:
            turn < length
              ? `transform ${quick * 1.15}ms linear`
              : turn === length
                ? `transform ${quick * 2}ms ease-out`
                : undefined,
        }}
      >
        {sides.map((number, side) => (
          <span key={side} className="flip-side">
            {/* All of them are there, so the next one is loaded in time. */}
            {songs.map((song, index) => (
              <Artwork
                key={song.id}
                className={index === number % songs.length ? "is-shown" : ""}
                src={song.alternateImageUrl || song.imageUrl}
                fallbackSrc={song.imageUrl}
                alt=""
                eager
                small
              />
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * The records of the line under the mouse: the original at its artist, the
 * covers at theirs, and all of them elsewhere.
 */
function HoverCovers({
  grid,
  families,
}: {
  grid: RefObject<HTMLElement | null>;
  families: ListedFamily[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [id, setId] = useState<string | null>(null);
  const [part, setPart] = useState<"all" | "original" | "covers">("all");
  useEffect(() => {
    let mouse: { x: number; y: number } | null = null;
    let visible = false;
    const update = () => {
      const line =
        mouse &&
        document
          .elementFromPoint(mouse.x, mouse.y)
          ?.closest<HTMLElement>(".song-line[aria-expanded=false]");
      if (!mouse || !line) {
        visible = false;
        setId(null);
        return;
      }
      const element = box.current!;
      const { offsetWidth: width, offsetHeight: height } = element;
      const { clientWidth, clientHeight } = document.documentElement;
      // Left of the mouse where the right side has no room.
      const right = mouse.x + 28;
      const x = right + width > clientWidth - 12 ? mouse.x - width - 28 : right;
      const y = clamp(mouse.y - height / 2, 12, clientHeight - height - 12);
      // It appears at the mouse and only then follows it.
      element.style.transition = visible ? "" : "none";
      element.style.transform = `translate(${x}px, ${y}px)`;
      visible = true;
      setId(line.dataset.song!);
      const left = (cell: string) =>
        line.querySelector(cell)!.getBoundingClientRect().left - 10;
      setPart(
        mouse.x < left(".line-artist") || mouse.x >= left(".line-genre")
          ? "all"
          : mouse.x < left(".line-covers")
            ? "original"
            : "covers",
      );
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      mouse = { x: event.clientX, y: event.clientY };
      update();
    };
    const onLeave = () => {
      mouse = null;
      update();
    };
    const onScroll = () => {
      if (mouse) update();
    };
    const lines = grid.current!;
    lines.addEventListener("pointermove", onMove);
    lines.addEventListener("pointerleave", onLeave);
    lines.addEventListener("click", onLeave);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      lines.removeEventListener("pointermove", onMove);
      lines.removeEventListener("pointerleave", onLeave);
      lines.removeEventListener("click", onLeave);
      window.removeEventListener("scroll", onScroll);
    };
  }, [grid]);
  const family = families.find(({ original }) => original.id === id);
  return (
    <div ref={box} className="hover-covers" aria-hidden="true">
      {family && (
        <FlipCover
          key={`${id} ${part}`}
          songs={
            part === "original"
              ? [family.original]
              : part === "covers"
                ? family.covers
                : [family.original, ...family.covers]
          }
        />
      )}
    </div>
  );
}

/** Fills a row below the picked song: the original and all covers to listen to. */
function Crate({
  family: { original, covers },
  closeUrl,
  arrived,
}: {
  family: ListedFamily;
  closeUrl: string;
  /** False while the whole list has only just appeared. */
  arrived: RefObject<boolean>;
}) {
  const section = useRef<HTMLElement>(null);
  const player = useTrackPlayer(original);
  const listening = player.song !== null;
  useEffect(() => {
    const behavior = arrived.current ? "smooth" : "instant";
    // A player needs a moment to unfold.
    const timer = setTimeout(
      () => {
        section.current!.scrollIntoView({
          block: "nearest",
          behavior,
        });
      },
      listening ? 360 : 0,
    );
    return () => clearTimeout(timer);
  }, [listening, arrived]);
  return (
    <section
      ref={section}
      className="crate"
      data-song={original.id}
      aria-label={`${original.title}: original and covers`}
      style={
        {
          "--track-color": original.backgroundColor,
          "--count": covers.length,
          color: readableOn(original.backgroundColor),
        } as CSSProperties
      }
    >
      <div className="crate-heading">
        <h3>{original.title}</h3>
        <Link
          to={closeUrl}
          replace
          preventScrollReset
          defaultShouldRevalidate={false}
        >
          Close ×
        </Link>
      </div>
      <ul
        className="crate-records"
        style={
          {
            // More than six versions would get tiny in a single row.
            "--columns":
              covers.length < 6
                ? covers.length + 1
                : Math.ceil((covers.length + 1) / 2),
          } as CSSProperties
        }
      >
        {[original, ...covers].map((song) => {
          const playing = player.playing(song.id);
          return (
            <li key={song.id}>
              <button
                type="button"
                className={player.song?.id === song.id ? "is-current" : ""}
                aria-label={`${playing ? "Pause" : "Play"} ${song.title} by ${song.artist}`}
                onClick={() => player.toggle(song)}
              >
                <Artwork
                  src={song.alternateImageUrl || song.imageUrl}
                  fallbackSrc={song.imageUrl}
                  alt=""
                  eager
                />
                <span className="crate-label">
                  <span
                    className="crate-play"
                    style={{
                      background: song.accentColor,
                      color: readableOn(song.accentColor),
                    }}
                  >
                    {playing ? <PauseIcon /> : <PlayIcon />}
                  </span>
                  <span>
                    <span className="eyebrow">
                      {song.isOriginal ? "Original" : "Cover"}
                    </span>
                    <strong>{song.artist}</strong>
                    <small>{song.genres.at(-1)}</small>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <TrackPlayer player={player} />
    </section>
  );
}
