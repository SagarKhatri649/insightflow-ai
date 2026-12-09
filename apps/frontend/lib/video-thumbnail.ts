import { parseYouTubeUrl } from "./youtube";

const THUMBNAIL_BASE_URL = "https://i.ytimg.com/vi";

export type VideoThumbnailInput = {
  youtubeVideoId?: string | null;
  fileUrl?: string | null;
  /** Reserved for future locally uploaded video thumbnails. */
  storedThumbnailUrl?: string | null;
};

function normalizeStoredThumbnailUrl(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    return trimmed;
  } catch {
    return null;
  }
}

function normalizeYouTubeVideoId(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string" || !value) {
    return null;
  }

  // Reuse the existing YouTube parser for validation. Encoding the value keeps
  // it a single query parameter so extra characters cannot smuggle in a valid
  // ID prefix.
  return (
    parseYouTubeUrl(
      `https://www.youtube.com/watch?v=${encodeURIComponent(value)}`,
    )?.videoId ?? null
  );
}

/**
 * Returns image URLs to try in order. A stored thumbnail wins over a derived
 * YouTube thumbnail so locally uploaded videos can adopt this resolver later.
 */
export function getVideoThumbnailCandidates(
  input: VideoThumbnailInput,
): string[] {
  const candidates = new Set<string>();
  const storedThumbnailUrl = normalizeStoredThumbnailUrl(
    input.storedThumbnailUrl,
  );

  if (storedThumbnailUrl) {
    candidates.add(storedThumbnailUrl);
  }

  const youtubeVideoId =
    normalizeYouTubeVideoId(input.youtubeVideoId) ??
    parseYouTubeUrl(input.fileUrl ?? "")?.videoId;

  if (youtubeVideoId) {
    candidates.add(`${THUMBNAIL_BASE_URL}/${youtubeVideoId}/maxresdefault.jpg`);
    candidates.add(`${THUMBNAIL_BASE_URL}/${youtubeVideoId}/hqdefault.jpg`);
  }

  return [...candidates];
}
