import type { CSSProperties } from "react";

const GENRES_WITH_LOGO = new Set([
  "alternative",
  "electro",
  "hiphop",
  "metal",
  "pop",
  "rock",
]);

/** One half of the 17GRAD logo, drawn for the song's genre in its accent color. */
export function GenreLogo({
  genres,
  side,
}: {
  genres: string[];
  side: "left" | "right";
}) {
  const genre =
    genres
      .map((name) => name.toLowerCase())
      .find((name) => GENRES_WITH_LOGO.has(name)) ?? "default";
  return (
    <span
      className={`genre-logo genre-logo-${side}`}
      style={
        { "--logo": `url("/logos/${genre}-${side}.svg")` } as CSSProperties
      }
      aria-hidden="true"
    />
  );
}
