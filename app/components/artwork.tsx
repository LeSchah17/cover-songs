import { useState } from "react";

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
  return (
    <div className={`artwork ${className}`}>
      {current ? (
        <img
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
