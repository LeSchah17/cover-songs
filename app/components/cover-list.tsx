import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { Song } from "../lib/models.ts";
import { readableOn } from "../lib/color.ts";
import { Artwork } from "./artwork.tsx";

export function CoverList({
  originalId,
  covers,
  selectedId,
}: {
  originalId: string;
  covers: Song[];
  selectedId: string;
}) {
  if (covers.length < 2) return null;
  return (
    <section id="covers" className="other-covers" aria-labelledby="covers-title">
      <h2 id="covers-title">{covers.length} covers of this song</h2>
      <div className="cover-options">
        {covers.map((cover) => {
          const selected = cover.id === selectedId;
          return (
            <Link
              key={cover.id}
              to={`/?${new URLSearchParams({ song: originalId, cover: cover.id })}`}
              className="cover-option"
              aria-current={selected ? "true" : undefined}
              style={
                {
                  "--track-color": cover.backgroundColor,
                  color: readableOn(cover.backgroundColor),
                } as CSSProperties
              }
            >
              <Artwork
                src={cover.alternateImageUrl || cover.imageUrl}
                fallbackSrc={cover.imageUrl}
                alt=""
              />
              <span>
                <strong>{cover.artist}</strong>
                <small>{selected ? "Shown above" : cover.title}</small>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
