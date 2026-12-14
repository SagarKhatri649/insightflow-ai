// Deterministic tests for the pure Supadata diagnostics helpers. Every input is
// synthetic: no provider, database, Clerk or network runtime is involved, and
// no API key, URL or response body is ever logged by the helpers under test.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSupadataLogFields,
  hasUpgradeUrl,
  readLimitKind,
  readRateLimitHints,
  sanitizeErrorCode,
  type HeaderSource,
} from "../lib/supadata-diagnostics";

const API_KEY = "sk-test-secret-value-never-logged";
const VIDEO_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const UPGRADE_URL =
  "https://dash.supadata.ai/organizations/org-secret/settings/organization/billing";

const RATE_LIMIT_DETAILS = "Request rate limit on current plan was exceeded.";
const GLOBAL_RATE_LIMIT_DETAILS = "Global request rate limit was exceeded.";
const QUOTA_DETAILS = "Plan usage limit was exceeded.";

/** Documented error body shape from the Supadata error documentation. */
function documentedErrorBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    error: "limit-exceeded",
    message: "Limit Exceeded",
    details: RATE_LIMIT_DETAILS,
    documentationUrl: "https://docs.supadata.ai/errors/limit-exceeded",
    ...overrides,
  };
}

/** Minimal header source so header parsing can be tested without a Response. */
function headersFrom(entries: Record<string, string>): HeaderSource {
  return {
    get(name: string) {
      return entries[name.toLowerCase()] ?? null;
    },
  };
}

describe("readLimitKind", () => {
  it("classifies a documented plan rate-limit response as rate-limit", () => {
    const body = documentedErrorBody({ details: RATE_LIMIT_DETAILS });

    assert.equal(
      readLimitKind({ details: body.details as string }),
      "rate-limit",
    );
  });

  it("classifies a documented global rate-limit response as rate-limit", () => {
    const body = documentedErrorBody({ details: GLOBAL_RATE_LIMIT_DETAILS });

    assert.equal(
      readLimitKind({ details: body.details as string }),
      "rate-limit",
    );
  });

  it("classifies a documented quota response by details", () => {
    const body = documentedErrorBody({ details: QUOTA_DETAILS });

    assert.equal(readLimitKind({ details: body.details as string }), "quota");
  });

  it("keeps the legacy usage/quota fallback for undocumented details", () => {
    // Not a documented `details` value, but the pre-existing mapping treated
    // usage/quota wording as quota exhaustion and that behavior is preserved.
    assert.equal(readLimitKind({ details: "Usage limit exceeded" }), "quota");
    assert.equal(
      readLimitKind({ details: "Your quota has been reached" }),
      "quota",
    );
  });

  it("prefers explicit rate-limit evidence over usage wording", () => {
    assert.equal(
      readLimitKind({
        details:
          "Request rate limit on current plan was exceeded. Retry after usage resets.",
      }),
      "rate-limit",
    );
    assert.equal(
      readLimitKind({
        details: "Global request rate limit was exceeded (quota unaffected).",
      }),
      "rate-limit",
    );
  });

  it("classifies a quota response by the quota-only upgradeUrl", () => {
    const body = documentedErrorBody({ upgradeUrl: UPGRADE_URL });

    assert.equal(
      readLimitKind({
        details: body.details as string,
        upgradeUrl: body.upgradeUrl as string,
      }),
      "quota",
    );
  });

  it("classifies an unknown 429 detail as unknown, not quota", () => {
    assert.equal(
      readLimitKind({ details: "A limit was reached somehow." }),
      "unknown",
    );
  });

  it("keeps the unknown-429 fallback unchanged for unrecognised details", () => {
    // The caller keeps `limit-exceeded` and the rate-limit message for these.
    for (const details of [
      "Limit Exceeded",
      "Something changed on the provider side.",
      "Too many requests",
    ]) {
      assert.equal(readLimitKind({ details }), "unknown");
    }
  });

  it("classifies a missing details value as unknown", () => {
    assert.equal(readLimitKind({ details: null }), "unknown");
    assert.equal(readLimitKind({}), "unknown");
  });

  it("classifies a malformed details value as unknown without throwing", () => {
    assert.equal(
      readLimitKind({ details: 42 as unknown as string }),
      "unknown",
    );
    assert.equal(readLimitKind({ upgradeUrl: "" }), "unknown");
  });

  it("does not treat an empty upgradeUrl as quota evidence", () => {
    assert.equal(
      readLimitKind({ details: "unrecognised", upgradeUrl: "   " }),
      "unknown",
    );
    assert.equal(hasUpgradeUrl("   "), false);
  });
});

describe("sanitizeErrorCode", () => {
  it("accepts documented lower-case kebab-case codes", () => {
    for (const code of [
      "limit-exceeded",
      "invalid-request",
      "transcript-unavailable",
      "payment-failed",
    ]) {
      assert.equal(sanitizeErrorCode(code), code);
    }
  });

  it("rejects values that do not look like a documented code", () => {
    for (const value of [
      "Limit Exceeded",
      "limit exceeded",
      "Limit-Exceeded",
      "limit_exceeded",
      "1limit",
      "",
      "   ",
      "a".repeat(41),
      "limit\u0000exceeded",
      "https://example.com/secret",
      42,
      null,
      undefined,
      { error: "limit-exceeded" },
    ]) {
      assert.equal(sanitizeErrorCode(value), null);
    }
  });
});

describe("readRateLimitHints", () => {
  it("reads a numeric Retry-After hint", () => {
    const hints = readRateLimitHints(headersFrom({ "retry-after": "2" }));

    assert.equal(hints.retryAfterSeconds, 2);
    assert.deepEqual(hints.rateLimitHeaderNames, ["retry-after"]);
  });

  it("ignores an HTTP-date or otherwise unusable Retry-After value", () => {
    for (const value of [
      "Wed, 21 Oct 2015 07:28:00 GMT",
      "soon",
      "-5",
      "2.5",
    ]) {
      assert.equal(
        readRateLimitHints(headersFrom({ "retry-after": value }))
          .retryAfterSeconds,
        null,
      );
    }
  });

  it("clamps an oversized Retry-After hint", () => {
    assert.equal(
      readRateLimitHints(headersFrom({ "retry-after": "99999" }))
        .retryAfterSeconds,
      3_600,
    );
  });

  it("reports only allowlisted rate-limit header names", () => {
    const hints = readRateLimitHints(
      headersFrom({
        "x-ratelimit-limit": "1",
        "x-ratelimit-remaining": "0",
        "x-debug-sql": "select 1",
        "set-cookie": "session=secret",
      }),
    );

    assert.deepEqual(hints.rateLimitHeaderNames, [
      "x-ratelimit-limit",
      "x-ratelimit-remaining",
    ]);
  });

  it("tolerates missing headers", () => {
    assert.deepEqual(readRateLimitHints(null), {
      retryAfterSeconds: null,
      rateLimitHeaderNames: [],
    });
    assert.deepEqual(readRateLimitHints(undefined), {
      retryAfterSeconds: null,
      rateLimitHeaderNames: [],
    });
    assert.deepEqual(readRateLimitHints({} as HeaderSource), {
      retryAfterSeconds: null,
      rateLimitHeaderNames: [],
    });
  });
});

describe("buildSupadataLogFields", () => {
  it("exposes only an allowlisted, fixed set of fields", () => {
    const fields = buildSupadataLogFields({
      kind: "transcript",
      status: 429,
      errorCode: "limit-exceeded",
      details: RATE_LIMIT_DETAILS,
      upgradeUrl: null,
      headers: headersFrom({ "retry-after": "1" }),
    });

    assert.deepEqual(Object.keys(fields).sort(), [
      "errorCode",
      "hasUpgradeUrl",
      "kind",
      "limitKind",
      "rateLimitHeaderNames",
      "retryAfterSeconds",
      "status",
    ]);
  });

  it("records a documented rate-limit 429 without quota evidence", () => {
    const fields = buildSupadataLogFields({
      kind: "transcript",
      status: 429,
      errorCode: "limit-exceeded",
      details: RATE_LIMIT_DETAILS,
      upgradeUrl: null,
    });

    assert.equal(fields.status, 429);
    assert.equal(fields.errorCode, "limit-exceeded");
    assert.equal(fields.limitKind, "rate-limit");
    assert.equal(fields.hasUpgradeUrl, false);
  });

  it("records a documented quota 429 with upgradeUrl reduced to a boolean", () => {
    const fields = buildSupadataLogFields({
      kind: "transcript",
      status: 429,
      errorCode: "limit-exceeded",
      details: QUOTA_DETAILS,
      upgradeUrl: UPGRADE_URL,
    });

    assert.equal(fields.limitKind, "quota");
    assert.equal(fields.hasUpgradeUrl, true);
  });

  it("keeps an unknown 429 unclassified and upgradeless", () => {
    const fields = buildSupadataLogFields({
      kind: "cues",
      status: 429,
      errorCode: "limit-exceeded",
      details: "Some brand new limit reason.",
    });

    assert.equal(fields.limitKind, "unknown");
    assert.equal(fields.hasUpgradeUrl, false);
  });

  it("does not classify limit kinds for non-429 statuses", () => {
    const fields = buildSupadataLogFields({
      kind: "transcript",
      status: 500,
      errorCode: "internal-error",
      details: RATE_LIMIT_DETAILS,
    });

    assert.equal(fields.limitKind, null);
    assert.equal(fields.errorCode, "internal-error");
  });

  it("survives a missing or malformed error body", () => {
    const missing = buildSupadataLogFields({ kind: "cues", status: 429 });
    assert.equal(missing.errorCode, null);
    assert.equal(missing.limitKind, "unknown");

    const malformed = buildSupadataLogFields({
      kind: "cues",
      status: 429,
      errorCode: { error: "limit-exceeded" },
      details: 42 as unknown as string,
      upgradeUrl: 7 as unknown as string,
    });

    assert.equal(malformed.errorCode, null);
    assert.equal(malformed.limitKind, "unknown");
    assert.equal(malformed.hasUpgradeUrl, false);
  });

  it("identifies the request kind for both request paths", () => {
    assert.equal(
      buildSupadataLogFields({ kind: "transcript", status: 200 }).kind,
      "transcript",
    );
    assert.equal(
      buildSupadataLogFields({ kind: "cues", status: 200 }).kind,
      "cues",
    );
  });

  it("never emits secrets, URLs, provider details or upgradeUrl values", () => {
    const fields = buildSupadataLogFields({
      kind: "transcript",
      status: 429,
      errorCode: "limit-exceeded",
      details: `${QUOTA_DETAILS} ${API_KEY} ${VIDEO_URL}`,
      upgradeUrl: UPGRADE_URL,
      headers: headersFrom({
        "retry-after": "3",
        authorization: `Bearer ${API_KEY}`,
        "x-api-key": API_KEY,
      }),
    });

    const serialized = JSON.stringify(fields);

    for (const secret of [
      API_KEY,
      VIDEO_URL,
      UPGRADE_URL,
      QUOTA_DETAILS,
      "Limit Exceeded",
      "docs.supadata.ai",
      "Bearer",
      "authorization",
      "x-api-key",
    ]) {
      assert.equal(
        serialized.includes(secret),
        false,
        `log fields must not contain ${secret}`,
      );
    }

    // The classification still works from the withheld details text.
    assert.equal(fields.limitKind, "quota");
  });
});
