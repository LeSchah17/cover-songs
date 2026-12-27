import type { CSSProperties } from "react";

/**
 * One half of the 17GRAD logo in the song's accent color. Every song shows the
 * default shape for now; the genre shapes stay in public/logos for later.
 */
export function GenreLogo({ side }: { side: "left" | "right" }) {
  return (
    <span
      className={`genre-logo genre-logo-${side}`}
      style={{ "--logo": `url("/logos/default-${side}.svg")` } as CSSProperties}
      aria-hidden="true"
    />
  );
}
