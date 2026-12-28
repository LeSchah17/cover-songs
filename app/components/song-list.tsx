import {
  Fragment,
  useEffect,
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

/** The first song whose artwork shows below a height in the window. */
function tileBelow(top: number) {
  const tiles = document.querySelectorAll<HTMLElement>(".song-tile");
  for (const tile of tiles) {
    const stack = tile.querySelector(".tile-stack")!.getBoundingClientRect();
    if (stack.top + stack.height / 2 > top) return tile;
  }
  return tiles[tiles.length - 1];
}

const listTop = () =>
  document.querySelector(".letter-nav")?.getBoundingClientRect().bottom ?? 0;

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

/** The A–Z grid. More songs appear shortly before the end is reached. */
export function SongList({
  id,
  families,
  openId,
  urlFor,
}: {
  /** Changes with the filters. */
  id: string;
  families: ListedFamily[];
  openId: string | null;
  urlFor: (openId: string | null) => string;
}) {
  const [count, setCount] = useState(loaded.list === id ? loaded.count : PAGE);
  const end = useRef<HTMLDivElement>(null);
  const openIndex = families.findIndex(
    ({ original }) => original.id === openId,
  );
  // The songs after an opened one fill its row.
  const shown = Math.max(count, openIndex + 9);
  const complete = shown >= families.length;

  useEffect(() => {
    loaded = { list: id, count: shown };
  }, [id, shown]);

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
          complete={complete}
          onPick={(letter) => {
            // The browser jumps right after this, so the target must exist.
            const index = letters.get(letter)!;
            if (index + PAGE > shown) flushSync(() => setCount(index + PAGE));
          }}
        />
      )}
      <div className="song-grid">
        {families.slice(0, shown).map((family, index) => {
          const { original } = family;
          const letter = letterOf(original.title);
          const open = original.id === openId;
          return (
            <Fragment key={original.id}>
              <SongTile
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

/**
 * All letters to jump to; the one that is being looked at is marked. They stay
 * at the top, and the heading with the search joins them on the way up.
 */
function LetterNav({
  letters,
  complete,
  onPick,
}: {
  letters: string[];
  /** Whether the end of the list is loaded. */
  complete: boolean;
  onPick: (letter: string) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState(letters[0]!);
  const picked = useRef<string | null>(null);

  useEffect(() => {
    const page = nav.current!.closest<HTMLElement>(".songs-page")!;
    const heading = page.querySelector<HTMLElement>(".page-heading")!;
    const measure = new ResizeObserver(() =>
      page.style.setProperty("--heading", `${heading.offsetHeight}px`),
    );
    measure.observe(heading);

    let frame = 0;
    let turn = window.scrollY;
    /** Shows the heading on the way up and hides it on the way down. */
    const raise = () => {
      const { scrollHeight } = document.documentElement;
      // Safari scrolls past both ends and back.
      const y = Math.min(
        Math.max(window.scrollY, 0),
        scrollHeight - window.innerHeight,
      );
      const up = turn - y;
      if (picked.current || up < 0) delete page.dataset.raised;
      // A jump to another place is not a way up.
      else if (up > RETURN && up < window.innerHeight)
        page.dataset.raised = "";
      if (picked.current || up < 0 || up > RETURN) turn = y;
    };
    const update = () => {
      frame = 0;
      raise();
      // A picked letter can start in the middle of a row.
      if (picked.current) {
        setActive(picked.current);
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
      const title = tileBelow(top + below)?.querySelector("h2")?.textContent;
      if (title) setActive(letterOf(title));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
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

  return (
    <nav ref={nav} className="letter-nav" aria-label="Jump to a letter">
      {letters.map((letter) => (
        <a
          key={letter}
          href={`#letter-${letter}`}
          aria-current={letter === active ? "true" : undefined}
          onClick={() => {
            onPick(letter);
            picked.current = letter;
            setActive(letter);
          }}
        >
          {letter}
        </a>
      ))}
    </nav>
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
