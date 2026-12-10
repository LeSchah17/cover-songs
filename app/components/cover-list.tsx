import { Link } from "react-router";
import type { Song } from "../lib/models.ts";
import { Artwork } from "./artwork.tsx";

export function CoverList({
  originalId,
  covers,
  selectedId,
}: {
  originalId: string;
  covers: Song[];
  selectedId?: string;
}) {
  if (covers.length < 2) return null;
  return (
    <section className="other-covers" aria-label="Other interpretations">
      <div>
        <span className="eyebrow">Keep listening</span>
        <h2>More ways to hear it.</h2>
      </div>
      <div className="cover-options">
        {covers.map((cover) => (
          <Link
            key={cover.id}
            to={`/?${new URLSearchParams({ song: originalId, cover: cover.id })}`}
            preventScrollReset
            className={`cover-option ${selectedId === cover.id ? "selected" : ""}`}
            aria-current={selectedId === cover.id ? "true" : undefined}
          >
            <Artwork src={cover.imageUrl} alt="" />
            <span>
              {cover.artist}
              <small>
                {selectedId === cover.id ? "Selected cover" : cover.title}
              </small>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
