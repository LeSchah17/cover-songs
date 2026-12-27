import { useEffect, useRef, useState } from "react";

type ArtworkProps = {
  src: string;
  fallbackSrc?: string;
  alt: string;
  eager?: boolean;
  className?: string;
  /** Loads Spotify's 300 px version instead of the 640 px one. */
  small?: boolean;
};

export function Artwork({
  src,
  fallbackSrc,
  alt,
  eager = false,
  className = "",
  small = false,
}: ArtworkProps) {
  const [failed, setFailed] = useState<string[]>([]);
  const current = [src, fallbackSrc].find(
    (candidate) => candidate && !failed.includes(candidate),
  );
  const image = useRef<HTMLImageElement>(null);
  // An image in the server HTML can fail before React listens for the error.
  useEffect(() => {
    const { current: element } = image;
    if (current && element?.complete && element.naturalWidth === 0)
      setFailed((previous) => [...previous, current]);
  }, [current]);
  return (
    <div className={`artwork ${className}`}>
      {current ? (
        <img
          ref={image}
          src={
            small
              ? current.replace("ab67616d0000b273", "ab67616d00001e02")
              : current
          }
          alt={alt}
          width="640"
          height="640"
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailed((previous) => [...previous, current])}
        />
      ) : (
        <div className="artwork-fallback" role="img" aria-label={alt}>
          <span aria-hidden="true">
            ↗<br />↙
          </span>
          <small>Cover Songs</small>
        </div>
      )}
    </div>
  );
}
