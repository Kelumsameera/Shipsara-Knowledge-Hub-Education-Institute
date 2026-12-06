"use client";

import { useEffect, useRef, useState } from "react";
import { fetchPrivateDataUrl } from "@/lib/api";

type ArtworkImageProps = {
  src: string;
  alt: string;
  unavailableLabel: string;
  fit?: "cover" | "contain";
  variant?: "artwork" | "photo";
  style?: React.CSSProperties;
  onUnavailable?: () => void;
};

export function ArtworkImage({
  src,
  alt,
  unavailableLabel,
  fit = "contain",
  variant = "artwork",
  style,
  onUnavailable,
}: ArtworkImageProps) {
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [resolvedSrc, setResolvedSrc] = useState("");
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  useEffect(() => {
    let active = true;
    if (!src) {
      setResolvedSrc("");
      setStatus("unavailable");
      return;
    }
    if (src.startsWith("data:") || src.startsWith("blob:")) {
      setResolvedSrc(src);
      setStatus("ready");
      return;
    }
    setStatus("loading");
    setResolvedSrc("");
    void fetchPrivateDataUrl(src)
      .then((dataUrl) => {
        if (!active) return;
        setResolvedSrc(dataUrl);
        setStatus("ready");
      })
      .catch(() => {
        if (!active) return;
        setResolvedSrc("");
        setStatus("unavailable");
        onUnavailableRef.current?.();
      });
    return () => {
      active = false;
    };
  }, [src]);

  if (status === "unavailable") {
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
          background: variant === "photo" ? "#f5f0ff" : "#fff8e6",
          border: variant === "photo" ? "1px dashed #6a20bd" : "1px dashed #D4AF37",
          color: variant === "photo" ? "#6a20bd" : "#6b4b00",
          fontSize: 10,
          textAlign: "center",
        }}
      >
        {unavailableLabel}
      </div>
    );
  }

  if (status === "loading" || !resolvedSrc) {
    return (
      <div
        aria-hidden
        style={{
          ...style,
          boxSizing: "border-box",
          background: variant === "photo" ? "#f5f0ff" : "rgba(245, 240, 255, 0.45)",
        }}
      />
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      onError={() => {
        setStatus("unavailable");
        onUnavailableRef.current?.();
      }}
      style={{ ...style, objectFit: fit }}
    />
  );
}
