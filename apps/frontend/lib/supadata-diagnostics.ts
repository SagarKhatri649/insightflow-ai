// supadata-diagnostics.ts
// Pure, defensive helpers for classifying Supadata error responses and for
// building the allowlisted fields that may be logged. No I/O, no provider
// SDKs and no secrets: every function is deterministic so it can be tested
// without network access or credentials.
//
// Supadata documents that a 429 (`limit-exceeded`) covers both a request rate
// limit and an exhausted monthly quota, and that the two are only told apart by
// the response body: `details` names the limit that was hit, and `upgradeUrl`
// is present only for quota exhaustion. `details` and `upgradeUrl` values are
// used here to derive a category and are never emitted.

export type SupadataRequestKind = "transcript" | "cues";

export type SupadataLimitKind = "rate-limit" | "quota" | "unknown";

/** Documented `error` codes are lower-case kebab-case strings. */
const MAX_ERROR_CODE_CHARS = 40;
const ERROR_CODE_PATTERN = /^[a-z][a-z0-9-]*$/;

/** Bounded, character-allowlisted tokens for provider status/error diagnostics. */
const MAX_LOG_TOKEN_CHARS = 32;
const LOG_TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** Language identifiers are logged only when they look like bounded tags. */
const MAX_LANGUAGE_TAG_CHARS = 35;
const LANGUAGE_TAG_PATTERN = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/;
const MAX_AVAILABLE_LANGS = 8;
const MAX_AVAILABLE_LANG_CANDIDATES = 64;

/** A retry hint longer than an hour is treated as unusable noise. */
const MAX_RETRY_AFTER_SECONDS = 3_600;

/**
 * Documented `details` values, plus the legacy `/usage|quota/` check so a
 * quota-flavoured body keeps its existing classification and message.
 */
const QUOTA_DETAILS_PATTERN = /plan usage limit/i;
const RATE_LIMIT_DETAILS_PATTERN = /rate limit/i;
const LEGACY_QUOTA_DETAILS_PATTERN = /usage|quota/i;

/**
 * Optional rate-limit headers. Supadata does not guarantee any of these, so
 * they are treated as hints; only the presence of these names is reported and
 * only `retry-after` has its (numeric) value read.
 */
const RATE_LIMIT_HEADER_NAMES = [
  "retry-after",
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
  "x-ratelimit-policy",
  "ratelimit-limit",
  "ratelimit-remaining",
  "ratelimit-reset",
] as const;

/** Minimal shape of anything that can answer header lookups. */
export type HeaderSource = { get(name: string): string | null };

export type SupadataLimitInput = {
  /** Provider `details` text. Used for classification only, never logged. */
  details?: string | null;
  /** Provider `upgradeUrl`. Reduced to a boolean, never logged. */
  upgradeUrl?: string | null;
};

export type SupadataRateLimitHints = {
  retryAfterSeconds: number | null;
  rateLimitHeaderNames: string[];
};

export type SupadataResponseLogInput = SupadataLimitInput & {
  kind: SupadataRequestKind;
  status: number;
  errorCode?: unknown;
  headers?: HeaderSource | null;
};

export type SupadataResponseLogFields = {
  kind: SupadataRequestKind;
  status: number;
  errorCode: string | null;
  limitKind: SupadataLimitKind | null;
  hasUpgradeUrl: boolean;
  retryAfterSeconds: number | null;
  rateLimitHeaderNames: string[];
};

/**
 * Accepts only a documented-looking error code. Anything else (non-string,
 * empty, oversized or containing unexpected characters) becomes `null` so an
 * untrusted body can never inject text into a log line.
 */
export function sanitizeErrorCode(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > MAX_ERROR_CODE_CHARS) {
    return null;
  }

  return ERROR_CODE_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * Bounds provider-controlled status, language-adjacent tokens, and error names
 * before they reach logs. Unexpected strings become `invalid` rather than being
 * emitted verbatim, and absent values use the supplied fallback.
 */
export function sanitizeSupadataLogToken(
  value: unknown,
  fallback = "unknown",
): string {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  if (typeof value !== "string") {
    return "invalid";
  }

  if (value.length > MAX_LOG_TOKEN_CHARS) {
    return "invalid";
  }

  return LOG_TOKEN_PATTERN.test(value) ? value : "invalid";
}

/**
 * Keeps only bounded BCP-47-like language tags. Anything with unexpected
 * characters, excessive length, or non-string input is omitted from logs.
 */
export function sanitizeSupadataLanguageTag(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > MAX_LANGUAGE_TAG_CHARS) {
    return null;
  }

  return LANGUAGE_TAG_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * Produces a bounded, deduplicated list of safe language tags for logging.
 * Provider arrays can be arbitrarily long or contain unsafe strings, so only
 * a small allowlisted-looking subset is retained.
 */
export function sanitizeSupadataAvailableLangs(values: unknown): string[] {
  if (!Array.isArray(values)) {
    return [];
  }

  const sanitized: string[] = [];

  for (const value of values.slice(0, MAX_AVAILABLE_LANG_CANDIDATES)) {
    const tag = sanitizeSupadataLanguageTag(value);

    if (tag !== null && !sanitized.includes(tag)) {
      sanitized.push(tag);

      if (sanitized.length >= MAX_AVAILABLE_LANGS) {
        break;
      }
    }
  }

  return sanitized;
}

/**
 * True only when the provider supplied a non-empty `upgradeUrl`, which the
 * documentation says is present when monthly credits are used up and never on
 * a rate limit.
 */
export function hasUpgradeUrl(upgradeUrl: string | null | undefined): boolean {
  return typeof upgradeUrl === "string" && upgradeUrl.trim().length > 0;
}

/**
 * Classifies a `limit-exceeded` response using only documented evidence.
 * A 429 alone is never treated as quota exhaustion: without a recognisable
 * signal the result is `unknown`, and the caller keeps `limit-exceeded`.
 */
export function readLimitKind(input: SupadataLimitInput): SupadataLimitKind {
  if (hasUpgradeUrl(input.upgradeUrl)) {
    return "quota";
  }

  const details = input.details;

  if (typeof details !== "string") {
    return "unknown";
  }

  if (QUOTA_DETAILS_PATTERN.test(details)) {
    return "quota";
  }

  if (RATE_LIMIT_DETAILS_PATTERN.test(details)) {
    return "rate-limit";
  }

  if (LEGACY_QUOTA_DETAILS_PATTERN.test(details)) {
    return "quota";
  }

  return "unknown";
}

/** Parses a numeric `Retry-After` hint; HTTP-date and garbage yield null. */
function readRetryAfterSeconds(value: string | null): number | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (!/^\d+$/.test(trimmed)) {
    return null;
  }

  const seconds = Number(trimmed);

  if (!Number.isFinite(seconds)) {
    return null;
  }

  return Math.min(seconds, MAX_RETRY_AFTER_SECONDS);
}

/**
 * Reports only the presence of allowlisted rate-limit header names and the
 * numeric `Retry-After` hint. Values of every other header are never read.
 */
export function readRateLimitHints(
  headers: HeaderSource | null | undefined,
): SupadataRateLimitHints {
  if (!headers || typeof headers.get !== "function") {
    return { retryAfterSeconds: null, rateLimitHeaderNames: [] };
  }

  const rateLimitHeaderNames: string[] = [];

  for (const name of RATE_LIMIT_HEADER_NAMES) {
    if (headers.get(name) !== null) {
      rateLimitHeaderNames.push(name);
    }
  }

  return {
    retryAfterSeconds: readRetryAfterSeconds(headers.get("retry-after")),
    rateLimitHeaderNames,
  };
}

/**
 * Builds the complete, allowlisted field set for a Supadata response log.
 * Request URLs, API keys, provider messages, `details` text, `upgradeUrl`
 * values and raw bodies are never part of the result.
 */
export function buildSupadataLogFields(
  input: SupadataResponseLogInput,
): SupadataResponseLogFields {
  const hints = readRateLimitHints(input.headers);

  return {
    kind: input.kind,
    status: input.status,
    errorCode: sanitizeErrorCode(input.errorCode),
    limitKind: input.status === 429 ? readLimitKind(input) : null,
    hasUpgradeUrl: hasUpgradeUrl(input.upgradeUrl),
    retryAfterSeconds: hints.retryAfterSeconds,
    rateLimitHeaderNames: hints.rateLimitHeaderNames,
  };
}
