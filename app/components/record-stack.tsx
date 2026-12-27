import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { Song } from "../lib/models.ts";
import { Artwork } from "./artwork.tsx";

/** The other covers of a song, standing behind the current one like records in a crate. */
export function RecordStack({ covers, current }: { covers: Song[]; current: Song }) {
  // Starts after the current cover, so the front record moves to the back.
  const position = covers.findIndex((cover) => cover.id === current.id);
  const behind = [...covers.slice(position + 1), ...covers.slice(0, position)];
  return (
    <div className="split-stack">
      {behind.map((cover, index) => (
        <Link
          key={cover.id}
          to={`/?${new URLSearchParams({ song: cover.originalId!, cover: cover.id })}`}
          preventScrollReset
          title={cover.artist}
          aria-label={`Show the cover by ${cover.artist}`}
          style={{ "--position": index + 1, zIndex: -index } as CSSProperties}
        >
          <Artwork
            src={cover.alternateImageUrl || cover.imageUrl}
            fallbackSrc={cover.imageUrl}
            alt=""
          />
        </Link>
      ))}
    </div>
  );
}
