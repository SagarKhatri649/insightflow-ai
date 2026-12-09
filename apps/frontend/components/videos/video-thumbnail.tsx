"use client";

import { useState, type ReactNode } from "react";
import { getVideoThumbnailCandidates } from "@/lib/video-thumbnail";

type VideoThumbnailProps = {
  youtubeVideoId?: string | null;
  fileUrl?: string | null;
  storedThumbnailUrl?: string | null;
  alt: string;
  className?: string;
  fallback: ReactNode;
};

type ThumbnailImageProps = {
  candidates: string[];
  alt: string;
  className?: string;
  fallback: ReactNode;
};

function ThumbnailImage({
  candidates,
  alt,
  className,
  fallback,
}: ThumbnailImageProps) {
  const [candidateIndex, setCandidateIndex] = useState(0);
  const src = candidates[candidateIndex];

  if (!src) {
    return <>{fallback}</>;
  }

  return (
    <img
      key={src}
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => setCandidateIndex((current) => current + 1)}
    />
  );
}

/**
 * Renders the best available thumbnail and falls back through the candidate
 * list before showing the caller-provided placeholder.
 */
export default function VideoThumbnail({
  youtubeVideoId,
  fileUrl,
  storedThumbnailUrl,
  alt,
  className,
  fallback,
}: VideoThumbnailProps) {
  const candidates = getVideoThumbnailCandidates({
    youtubeVideoId,
    fileUrl,
    storedThumbnailUrl,
  });

  // Remount the stateful image when the inputs or resolved candidates change,
  // so a different video never inherits a previous candidate index.
  const thumbnailKey = [
    storedThumbnailUrl ?? "",
    youtubeVideoId ?? "",
    fileUrl ?? "",
    ...candidates,
  ].join("\u0000");

  return (
    <ThumbnailImage
      key={thumbnailKey}
      candidates={candidates}
      alt={alt}
      className={className}
      fallback={fallback}
    />
  );
}
