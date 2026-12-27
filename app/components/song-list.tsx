import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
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

  return (
    <>
      {letters.size > 1 && (
        <nav className="letter-nav" aria-label="Jump to a letter">
          {[...letters].map(([letter, index]) => (
            <a
              key={letter}
              href={`#letter-${letter}`}
              onClick={() => {
                // The browser jumps right after this, so the target must exist.
                if (index + PAGE > shown)
                  flushSync(() => setCount(index + PAGE));
              }}
            >
              {letter}
            </a>
          ))}
        </nav>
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
              {open && <Crate family={family} closeUrl={urlFor(null)} />}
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
}: {
  family: ListedFamily;
  closeUrl: string;
}) {
  const section = useRef<HTMLElement>(null);
  const player = useTrackPlayer(original);
  const listening = player.song !== null;
  useEffect(() => {
    // A player needs a moment to unfold.
    const timer = setTimeout(
      () => {
        section.current!.scrollIntoView({
          block: "nearest",
          behavior: "smooth",
        });
      },
      listening ? 360 : 0,
    );
    return () => clearTimeout(timer);
  }, [listening]);
  return (
    <section
      ref={section}
      className="crate"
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
