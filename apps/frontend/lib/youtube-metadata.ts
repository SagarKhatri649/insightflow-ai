// Server-side Supadata metadata fetching and pure response parsing for trusted
// YouTube durations. The parser has no I/O and can be tested deterministically;
// the fetch helper only runs on the server and never accepts client-provided
// duration values.

import { MS_PER_SECOND, validateDurationMs } from "./usage-policy";
import { parseYouTubeUrl } from "./youtube";

export const SUPADATA_METADATA_ENDPOINT = "https://api.supadata.ai/v1/metadata";
export const SUPADATA_METADATA_TIMEOUT_MS = 10_000;
export const YOUTUBE_DURATION_SOURCE = "supadata_metadata" as const;

export type YouTubeDurationSource = typeof YOUTUBE_DURATION_SOURCE;

export type SupadataYouTubeMetadataParseResult =
  | {
      readonly ok: true;
      readonly durationMs: number;
      readonly durationSource: YouTubeDurationSource;
    }
  | {
      readonly ok: false;
      readonly reason: SupadataYouTubeMetadataParseFailureReason;
    };

export type SupadataYouTubeMetadataParseFailureReason =
  | "invalid_response"
  | "video_id_mismatch"
  | "platform_mismatch"
  | "media_type_mismatch"
  | "missing_duration"
  | "invalid_duration"
  | "non_positive_duration"
  | "duration_overflow";

export type SupadataYouTubeMetadataFetchResult =
  | SupadataYouTubeMetadataParseResult
  | {
      readonly ok: false;
      readonly reason:
        | "invalid_url"
        | "missing_api_key"
        | "timeout"
        | "network_error"
        | "provider_error"
        | "invalid_json";
    };

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses a Supadata `/v1/metadata` response for a specific YouTube video.
 * `media.duration` is seconds; it is converted without rounding and must yield
 * a valid positive integer millisecond duration for the requested video.
 */
export function parseSupadataYouTubeMetadata(
  payload: unknown,
  expectedVideoId: string,
): SupadataYouTubeMetadataParseResult {
  if (!isRecord(payload) || !isRecord(payload.media)) {
    return { ok: false, reason: "invalid_response" };
  }

  const media = payload.media;

  if (payload.id !== expectedVideoId) {
    return { ok: false, reason: "video_id_mismatch" };
  }

  if (payload.platform !== "youtube") {
    return { ok: false, reason: "platform_mismatch" };
  }

  if (payload.type !== "video") {
    return { ok: false, reason: "media_type_mismatch" };
  }

  if (media.type !== "video") {
    return { ok: false, reason: "media_type_mismatch" };
  }

  const durationSeconds = media.duration;

  if (durationSeconds === null || durationSeconds === undefined) {
    return { ok: false, reason: "missing_duration" };
  }

  if (
    typeof durationSeconds !== "number" ||
    !Number.isFinite(durationSeconds)
  ) {
    return { ok: false, reason: "invalid_duration" };
  }

  if (durationSeconds <= 0) {
    return { ok: false, reason: "non_positive_duration" };
  }

  if (durationSeconds > Number.MAX_SAFE_INTEGER / MS_PER_SECOND) {
    return { ok: false, reason: "duration_overflow" };
  }

  const durationMs = durationSeconds * MS_PER_SECOND;

  if (!Number.isFinite(durationMs) || durationMs > Number.MAX_SAFE_INTEGER) {
    return { ok: false, reason: "duration_overflow" };
  }

  if (!Number.isInteger(durationMs)) {
    return { ok: false, reason: "invalid_duration" };
  }

  const validation = validateDurationMs(durationMs);

  if (!validation.ok) {
    return {
      ok: false,
      reason:
        validation.reason === "too_large"
          ? "duration_overflow"
          : "invalid_duration",
    };
  }

  return {
    ok: true,
    durationMs: validation.durationMs,
    durationSource: YOUTUBE_DURATION_SOURCE,
  };
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

/**
 * Fetches trusted YouTube metadata from Supadata. The API key must come from
 * server configuration, never from client input. Provider bodies are never
 * surfaced in the returned failure result.
 */
export async function fetchSupadataYouTubeMetadata({
  url,
  apiKey,
  reserveRequestSlot,
}: {
  url: string;
  apiKey: string;
  /**
   * Optional shared request-slot reservation. When supplied, the metadata
   * request waits for a slot and uses only the remaining deadline for HTTP.
   */
  reserveRequestSlot?: (deadline: number) => Promise<boolean>;
}): Promise<SupadataYouTubeMetadataFetchResult> {
  const parsed = parseYouTubeUrl(url);

  if (!parsed) {
    return { ok: false, reason: "invalid_url" };
  }

  if (!apiKey) {
    return { ok: false, reason: "missing_api_key" };
  }

  const deadline = Date.now() + SUPADATA_METADATA_TIMEOUT_MS;

  if (reserveRequestSlot) {
    let reserved: boolean;

    try {
      reserved = await reserveRequestSlot(deadline);
    } catch {
      return { ok: false, reason: "timeout" };
    }

    if (!reserved) {
      return { ok: false, reason: "timeout" };
    }
  }

  const remaining = deadline - Date.now();

  if (remaining <= 0) {
    return { ok: false, reason: "timeout" };
  }

  const endpoint = new URL(SUPADATA_METADATA_ENDPOINT);
  endpoint.searchParams.set("url", parsed.canonicalUrl);

  let response: Response;

  try {
    response = await fetch(endpoint, {
      headers: { "x-api-key": apiKey },
      signal: AbortSignal.timeout(Math.max(1, remaining)),
    });
  } catch (error) {
    return {
      ok: false,
      reason:
        isTimeoutError(error) || Date.now() >= deadline
          ? "timeout"
          : "network_error",
    };
  }

  if (!response.ok) {
    return { ok: false, reason: "provider_error" };
  }

  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    return { ok: false, reason: "invalid_json" };
  }

  return parseSupadataYouTubeMetadata(payload, parsed.videoId);
}
