import { useEffect, useRef, useState } from "react";

type ArtworkProps = {
  src: string;
  fallbackSrc?: string;
  alt: string;
  eager?: boolean;
  className?: string;
};

export function Artwork({
  src,
  fallbackSrc,
  alt,
  eager = false,
  className = "",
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
          src={current}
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
