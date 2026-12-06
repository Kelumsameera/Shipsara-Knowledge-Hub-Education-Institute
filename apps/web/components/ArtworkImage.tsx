"use client";

import { useState } from "react";

type ArtworkImageProps = {
  src: string;
  alt: string;
  unavailableLabel: string;
  fit?: "cover" | "contain";
  style?: React.CSSProperties;
  onUnavailable?: () => void;
};

export function ArtworkImage({ src, alt, unavailableLabel, fit = "contain", style, onUnavailable }: ArtworkImageProps) {
  const [unavailable, setUnavailable] = useState(false);

  if (unavailable) {
    return (
      <div
        role="img"
        aria-label={`${alt}: ${unavailableLabel}`}
        title={unavailableLabel}
        style={{
          ...style,
          boxSizing: "border-box",
          display: "grid",
          placeItems: "center",
          padding: 4,
          background: "#fff8e6",
          border: "1px dashed #D4AF37",
          color: "#6b4b00",
          fontSize: 10,
          textAlign: "center",
        }}
      >
        {unavailableLabel}
      </div>
    );
  }

  return <img src={src} alt={alt} onError={() => { setUnavailable(true); onUnavailable?.(); }} style={{ ...style, objectFit: fit }} />;
}
