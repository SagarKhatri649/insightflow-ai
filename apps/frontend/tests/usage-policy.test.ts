// Deterministic tests for pure usage policy: duration validation, rounding,
// plan resolution, reservation transitions and chat counting rules.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveChatAllowancePlanSummary } from "../lib/chat-allowance-pure";
import { FREE_PLAN, PRO_PLAN } from "../lib/plans";
import {
  sanitizeSupadataAvailableLangs,
  sanitizeSupadataLanguageTag,
  sanitizeSupadataLogToken,
} from "../lib/supadata-diagnostics";
import {
  MAX_PROCESSING_IDEMPOTENCY_KEY_LENGTH,
  MS_PER_MINUTE,
  billableMinutesForDuration,
  blocksIdempotencyReplay,
  canTransitionChatAllowance,
  canTransitionProcessingReservation,
  countCompletedChatAllowance,
  countOccupiedChatAllowance,
  decideChatAllowanceAction,
  decideChatRequestReplay,
  doesChatAllowanceCount,
  doesChatAllowanceOccupySlot,
  isChatMessageReferenceValid,
  isLocalVideoDurationAllowed,
  isYouTubeVideoDurationAllowed,
  isPermittedUploadIntentStatusForProcessing,
  isProcessingFailureCode,
  isProcessingOperationKind,
  isValidUsageUuid,
  processingAllowanceMsForPlan,
  processingReservationMsForDuration,
  selectEffectivePlan,
  selectProcessingReplay,
  validateDurationMs,
  validateProcessingIdempotencyKey,
  validateProcessingReferenceIds,
  validateProcessingReferences,
  type ChatAllowanceCountRecord,
  type ChatAllowanceStatus,
  type ChatReplayCandidate,
  type ProcessingReplayCandidate,
} from "../lib/usage-policy";
import { utcMonthPeriodFor } from "../lib/usage-period";
import {
  YOUTUBE_DURATION_SOURCE,
  fetchSupadataYouTubeMetadata,
  parseSupadataYouTubeMetadata,
} from "../lib/youtube-metadata";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_WORKSPACE_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "user_123";
const OTHER_USER_ID = "user_456";
const REQUEST_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_REQUEST_ID = "44444444-4444-4444-8444-444444444444";
const UPLOAD_INTENT_ID = "55555555-5555-4555-8555-555555555555";
const OTHER_UPLOAD_INTENT_ID = "66666666-6666-4666-8666-666666666666";

describe("Supadata logging sanitizers", () => {
  it("bounds and allowlists provider-controlled log tokens", () => {
    assert.equal(sanitizeSupadataLogToken("active"), "active");
    assert.equal(sanitizeSupadataLogToken("error_429"), "error_429");
    assert.equal(sanitizeSupadataLogToken(null), "unknown");
    assert.equal(sanitizeSupadataLogToken(undefined), "unknown");
    assert.equal(sanitizeSupadataLogToken("", "missing"), "missing");

    for (const value of [
      42,
      {},
      ["active"],
      "active\nqueued",
      "status value",
      "https://example.com/secret",
      "a".repeat(33),
    ]) {
      assert.equal(sanitizeSupadataLogToken(value), "invalid");
    }
  });

  it("accepts only bounded language tags for logs", () => {
    assert.equal(sanitizeSupadataLanguageTag("en"), "en");
    assert.equal(sanitizeSupadataLanguageTag(" pt-BR "), "pt-BR");
    assert.equal(sanitizeSupadataLanguageTag(" en\n"), "en");
    assert.equal(sanitizeSupadataLanguageTag("zh-Hans-CN"), "zh-Hans-CN");

    for (const value of [
      null,
      42,
      "",
      "   ",
      "en_US",
      "en US",
      "https://example.com/en",
      "a".repeat(36),
      "en\nUS",
    ]) {
      assert.equal(sanitizeSupadataLanguageTag(value), null);
    }
  });

  it("deduplicates, filters and caps available language tags", () => {
    assert.deepEqual(
      sanitizeSupadataAvailableLangs([
        "en",
        "es",
        "en",
        " pt-BR ",
        "https://example.com/secret",
        "a".repeat(36),
        42,
      ]),
      ["en", "es", "pt-BR"],
    );

    const many = Array.from(
      { length: 12 },
      (_, index) => `en-${String(index).padStart(2, "0")}`,
    );
    assert.deepEqual(sanitizeSupadataAvailableLangs(many), many.slice(0, 8));
    assert.deepEqual(sanitizeSupadataAvailableLangs("en"), []);
    assert.deepEqual(sanitizeSupadataAvailableLangs(null), []);
  });
});

describe("duration validation", () => {
  it("accepts positive integer milliseconds", () => {
    assert.deepEqual(validateDurationMs(1), { ok: true, durationMs: 1 });
    assert.deepEqual(validateDurationMs(MS_PER_MINUTE), {
      ok: true,
      durationMs: MS_PER_MINUTE,
    });
  });

  it("classifies missing, invalid, non-positive and excessive values", () => {
    assert.deepEqual(validateDurationMs(null), {
      ok: false,
      reason: "missing",
    });
    assert.deepEqual(validateDurationMs(undefined), {
      ok: false,
      reason: "missing",
    });
    assert.deepEqual(validateDurationMs("60000"), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(validateDurationMs(Number.NaN), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(validateDurationMs(Number.POSITIVE_INFINITY), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(validateDurationMs(60_000.5), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(validateDurationMs(0), {
      ok: false,
      reason: "non_positive",
    });
    assert.deepEqual(validateDurationMs(-1), {
      ok: false,
      reason: "non_positive",
    });
    assert.deepEqual(validateDurationMs(Number.MAX_SAFE_INTEGER + 1), {
      ok: false,
      reason: "too_large",
    });
    assert.deepEqual(validateDurationMs(Number.MAX_SAFE_INTEGER), {
      ok: false,
      reason: "too_large",
    });
  });
});

describe("whole-minute rounding", () => {
  it("rounds any short positive duration up to one minute", () => {
    assert.equal(billableMinutesForDuration(1), 1);
    assert.equal(billableMinutesForDuration(59_999), 1);
    assert.equal(billableMinutesForDuration(MS_PER_MINUTE), 1);
  });

  it("keeps exact minutes and rounds just-over-minute durations up", () => {
    assert.equal(billableMinutesForDuration(2 * MS_PER_MINUTE), 2);
    assert.equal(billableMinutesForDuration(2 * MS_PER_MINUTE + 1), 3);
    assert.equal(billableMinutesForDuration(30 * MS_PER_MINUTE), 30);
    assert.equal(processingReservationMsForDuration(1), MS_PER_MINUTE);
    assert.equal(
      processingReservationMsForDuration(2 * MS_PER_MINUTE + 1),
      3 * MS_PER_MINUTE,
    );
  });

  it("throws for invalid durations instead of coercing them", () => {
    assert.throws(() => billableMinutesForDuration(0), RangeError);
    assert.throws(() => billableMinutesForDuration(-1), RangeError);
    assert.throws(
      () => processingReservationMsForDuration(Number.NaN),
      RangeError,
    );
  });
});

describe("local-video duration limits", () => {
  it("allows exact Free and Pro boundaries and rejects one millisecond over", () => {
    const freeMax = 30 * MS_PER_MINUTE;
    const proMax = 180 * MS_PER_MINUTE;

    assert.equal(isLocalVideoDurationAllowed(FREE_PLAN, freeMax), true);
    assert.equal(isLocalVideoDurationAllowed(FREE_PLAN, freeMax + 1), false);
    assert.equal(isLocalVideoDurationAllowed(PRO_PLAN, proMax), true);
    assert.equal(isLocalVideoDurationAllowed(PRO_PLAN, proMax + 1), false);
    assert.equal(isLocalVideoDurationAllowed(FREE_PLAN, 0), false);
    assert.equal(isLocalVideoDurationAllowed(FREE_PLAN, -1), false);
  });

  it("converts plan processing allowances to milliseconds", () => {
    assert.equal(processingAllowanceMsForPlan(FREE_PLAN), 60 * MS_PER_MINUTE);
    assert.equal(processingAllowanceMsForPlan(PRO_PLAN), 600 * MS_PER_MINUTE);
  });
});

describe("YouTube-video duration limits", () => {
  it("allows exact Free and Pro boundaries and rejects one millisecond over", () => {
    const freeMax = 30 * MS_PER_MINUTE;
    const proMax = 180 * MS_PER_MINUTE;

    assert.equal(isYouTubeVideoDurationAllowed(FREE_PLAN, freeMax), true);
    assert.equal(isYouTubeVideoDurationAllowed(FREE_PLAN, freeMax + 1), false);
    assert.equal(isYouTubeVideoDurationAllowed(PRO_PLAN, proMax), true);
    assert.equal(isYouTubeVideoDurationAllowed(PRO_PLAN, proMax + 1), false);
  });

  it("rejects invalid and non-positive YouTube durations", () => {
    for (const invalid of [
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      assert.equal(isYouTubeVideoDurationAllowed(FREE_PLAN, invalid), false);
      assert.equal(isYouTubeVideoDurationAllowed(PRO_PLAN, invalid), false);
    }
    assert.equal(
      isYouTubeVideoDurationAllowed(FREE_PLAN, "1800000" as unknown as number),
      false,
    );
  });

  it("keeps in-limit durations on the existing whole-minute allowance path", () => {
    const withinFreeLimit = 29 * MS_PER_MINUTE + 1;
    const withinProLimit = 179 * MS_PER_MINUTE + 1;

    assert.equal(
      isYouTubeVideoDurationAllowed(FREE_PLAN, withinFreeLimit),
      true,
    );
    assert.equal(isYouTubeVideoDurationAllowed(PRO_PLAN, withinProLimit), true);
    assert.equal(
      processingReservationMsForDuration(withinFreeLimit),
      30 * MS_PER_MINUTE,
    );
    assert.equal(
      processingReservationMsForDuration(withinProLimit),
      180 * MS_PER_MINUTE,
    );
  });

  it("rejects above-limit routine YouTube durations", () => {
    assert.equal(
      isYouTubeVideoDurationAllowed(FREE_PLAN, 31 * MS_PER_MINUTE),
      false,
    );
    assert.equal(
      isYouTubeVideoDurationAllowed(PRO_PLAN, 181 * MS_PER_MINUTE),
      false,
    );
  });

  it("leaves local limits and whole-minute billing unchanged", () => {
    assert.equal(
      isLocalVideoDurationAllowed(FREE_PLAN, 30 * MS_PER_MINUTE),
      true,
    );
    assert.equal(
      isLocalVideoDurationAllowed(FREE_PLAN, 30 * MS_PER_MINUTE + 1),
      false,
    );
    assert.equal(
      isLocalVideoDurationAllowed(PRO_PLAN, 180 * MS_PER_MINUTE),
      true,
    );
    assert.equal(
      isLocalVideoDurationAllowed(PRO_PLAN, 180 * MS_PER_MINUTE + 1),
      false,
    );
    assert.equal(billableMinutesForDuration(1), 1);
    assert.equal(billableMinutesForDuration(MS_PER_MINUTE + 1), 2);
    assert.equal(processingReservationMsForDuration(1), MS_PER_MINUTE);
  });
});

describe("Supadata YouTube metadata parsing", () => {
  const VIDEO_ID = "dQw4w9WgXcQ";

  function metadataPayload({
    topLevel = {},
    media = {},
  }: {
    topLevel?: Record<string, unknown>;
    media?: Record<string, unknown>;
  } = {}): Record<string, unknown> {
    return {
      id: VIDEO_ID,
      platform: "youtube",
      type: "video",
      media: {
        type: "video",
        duration: 125,
        ...media,
      },
      ...topLevel,
    };
  }

  it("parses the observed top-level response and converts seconds to milliseconds", () => {
    assert.deepEqual(
      parseSupadataYouTubeMetadata(metadataPayload(), VIDEO_ID),
      {
        ok: true,
        durationMs: 125_000,
        durationSource: YOUTUBE_DURATION_SOURCE,
      },
    );
    assert.equal(YOUTUBE_DURATION_SOURCE, "supadata_metadata");
    assert.deepEqual(
      parseSupadataYouTubeMetadata(
        metadataPayload({ media: { duration: 0.5 } }),
        VIDEO_ID,
      ),
      {
        ok: true,
        durationMs: 500,
        durationSource: "supadata_metadata",
      },
    );
  });

  it("rejects missing or malformed response and media objects", () => {
    for (const payload of [
      null,
      undefined,
      "not an object",
      [],
      {},
      { id: VIDEO_ID, platform: "youtube", type: "video" },
      { media: null },
      { media: [] },
    ]) {
      assert.deepEqual(parseSupadataYouTubeMetadata(payload, VIDEO_ID), {
        ok: false,
        reason: "invalid_response",
      });
    }
  });

  it("validates the authoritative top-level video identifier", () => {
    for (const id of [
      "different01",
      "dQw4w9WgXcZ",
      "",
      null,
      undefined,
      ["dQw4w9WgXcQ"],
    ]) {
      assert.deepEqual(
        parseSupadataYouTubeMetadata(
          metadataPayload({ topLevel: { id } }),
          VIDEO_ID,
        ),
        { ok: false, reason: "video_id_mismatch" },
      );
    }

    const missingId = metadataPayload();
    delete missingId.id;
    assert.deepEqual(parseSupadataYouTubeMetadata(missingId, VIDEO_ID), {
      ok: false,
      reason: "video_id_mismatch",
    });

    const nestedIdOnly = metadataPayload({
      media: { id: VIDEO_ID },
    });
    delete nestedIdOnly.id;
    assert.deepEqual(parseSupadataYouTubeMetadata(nestedIdOnly, VIDEO_ID), {
      ok: false,
      reason: "video_id_mismatch",
    });

    assert.deepEqual(
      parseSupadataYouTubeMetadata(
        metadataPayload({
          topLevel: { id: "different01" },
          media: { id: VIDEO_ID },
        }),
        VIDEO_ID,
      ),
      { ok: false, reason: "video_id_mismatch" },
    );
  });

  it("requires the top-level platform to be youtube", () => {
    for (const platform of ["vimeo", "YouTube", "", null, undefined]) {
      assert.deepEqual(
        parseSupadataYouTubeMetadata(
          metadataPayload({ topLevel: { platform } }),
          VIDEO_ID,
        ),
        { ok: false, reason: "platform_mismatch" },
      );
    }

    const missingPlatform = metadataPayload();
    delete missingPlatform.platform;
    assert.deepEqual(parseSupadataYouTubeMetadata(missingPlatform, VIDEO_ID), {
      ok: false,
      reason: "platform_mismatch",
    });

    const nestedPlatformOnly = metadataPayload({
      media: { platform: "youtube" },
    });
    delete nestedPlatformOnly.platform;
    assert.deepEqual(
      parseSupadataYouTubeMetadata(nestedPlatformOnly, VIDEO_ID),
      { ok: false, reason: "platform_mismatch" },
    );
  });

  it("requires top-level and nested media types to be video", () => {
    for (const type of ["playlist", "audio", "", null, undefined]) {
      assert.deepEqual(
        parseSupadataYouTubeMetadata(
          metadataPayload({ topLevel: { type } }),
          VIDEO_ID,
        ),
        { ok: false, reason: "media_type_mismatch" },
      );
    }

    const missingTopLevelType = metadataPayload();
    delete missingTopLevelType.type;
    assert.deepEqual(
      parseSupadataYouTubeMetadata(missingTopLevelType, VIDEO_ID),
      { ok: false, reason: "media_type_mismatch" },
    );

    for (const type of ["playlist", "audio", "", null, undefined]) {
      assert.deepEqual(
        parseSupadataYouTubeMetadata(
          metadataPayload({ media: { type } }),
          VIDEO_ID,
        ),
        { ok: false, reason: "media_type_mismatch" },
      );
    }

    const missingMediaType = metadataPayload();
    delete (missingMediaType.media as Record<string, unknown>).type;
    assert.deepEqual(parseSupadataYouTubeMetadata(missingMediaType, VIDEO_ID), {
      ok: false,
      reason: "media_type_mismatch",
    });
  });

  it("rejects conflicting top-level and nested media types", () => {
    for (const payload of [
      metadataPayload({
        topLevel: { type: "video" },
        media: { type: "playlist" },
      }),
      metadataPayload({
        topLevel: { type: "playlist" },
        media: { type: "video" },
      }),
      metadataPayload({
        topLevel: { type: "audio" },
        media: { type: "playlist" },
      }),
    ]) {
      assert.deepEqual(parseSupadataYouTubeMetadata(payload, VIDEO_ID), {
        ok: false,
        reason: "media_type_mismatch",
      });
    }
  });

  it("ignores unexpected extra fields without accepting fallback identifiers", () => {
    assert.deepEqual(
      parseSupadataYouTubeMetadata(
        metadataPayload({
          topLevel: {
            videoId: VIDEO_ID,
            video_id: VIDEO_ID,
            unexpectedTopLevelKey: "ignored",
          },
          media: {
            id: VIDEO_ID,
            platform: "youtube",
            unexpectedMediaKey: "ignored",
          },
        }),
        VIDEO_ID,
      ),
      {
        ok: true,
        durationMs: 125_000,
        durationSource: YOUTUBE_DURATION_SOURCE,
      },
    );

    const missingAuthoritativeId = metadataPayload({
      topLevel: { videoId: VIDEO_ID, video_id: VIDEO_ID },
      media: { id: VIDEO_ID },
    });
    delete missingAuthoritativeId.id;
    assert.deepEqual(
      parseSupadataYouTubeMetadata(missingAuthoritativeId, VIDEO_ID),
      { ok: false, reason: "video_id_mismatch" },
    );

    assert.deepEqual(
      parseSupadataYouTubeMetadata(
        metadataPayload({
          topLevel: {
            id: "different01",
            videoId: VIDEO_ID,
            video_id: VIDEO_ID,
          },
          media: { id: VIDEO_ID },
        }),
        VIDEO_ID,
      ),
      { ok: false, reason: "video_id_mismatch" },
    );
  });

  it("rejects missing, non-numeric, non-finite and non-positive durations", () => {
    for (const duration of [undefined, null]) {
      assert.deepEqual(
        parseSupadataYouTubeMetadata(
          metadataPayload({ media: { duration } }),
          VIDEO_ID,
        ),
        { ok: false, reason: "missing_duration" },
      );
    }
    for (const duration of ["125", Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.deepEqual(
        parseSupadataYouTubeMetadata(
          metadataPayload({ media: { duration } }),
          VIDEO_ID,
        ),
        { ok: false, reason: "invalid_duration" },
      );
    }
    for (const duration of [0, -1]) {
      assert.deepEqual(
        parseSupadataYouTubeMetadata(
          metadataPayload({ media: { duration } }),
          VIDEO_ID,
        ),
        { ok: false, reason: "non_positive_duration" },
      );
    }
    assert.deepEqual(
      parseSupadataYouTubeMetadata(
        metadataPayload({
          topLevel: { duration: 125 },
          media: { duration: undefined },
        }),
        VIDEO_ID,
      ),
      { ok: false, reason: "missing_duration" },
    );
  });

  it("rejects non-millisecond and overflowing converted durations", () => {
    assert.deepEqual(
      parseSupadataYouTubeMetadata(
        metadataPayload({ media: { duration: 0.0005 } }),
        VIDEO_ID,
      ),
      { ok: false, reason: "invalid_duration" },
    );
    for (const duration of [Number.MAX_SAFE_INTEGER, 1e20, Number.MAX_VALUE]) {
      assert.deepEqual(
        parseSupadataYouTubeMetadata(
          metadataPayload({ media: { duration } }),
          VIDEO_ID,
        ),
        { ok: false, reason: "duration_overflow" },
      );
    }
  });

  it("fails closed when the shared spacer has no slot before the deadline", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    let receivedDeadline = 0;

    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called without a slot");
    }) as typeof fetch;

    try {
      const result = await fetchSupadataYouTubeMetadata({
        url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
        apiKey: "test-key",
        reserveRequestSlot: async (deadline) => {
          receivedDeadline = deadline;
          return false;
        },
      });

      assert.deepEqual(result, { ok: false, reason: "timeout" });
      assert.equal(fetchCalls, 0);
      assert.ok(receivedDeadline > 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("treats a slot-reservation error as a timeout without fetching", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;

    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called after a slot error");
    }) as typeof fetch;

    try {
      const result = await fetchSupadataYouTubeMetadata({
        url: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
        apiKey: "test-key",
        reserveRequestSlot: async () => {
          throw new Error("spacer failure");
        },
      });

      assert.deepEqual(result, { ok: false, reason: "timeout" });
      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("effective plan resolution", () => {
  it("resolves valid Free and Pro identifiers without consulting availability", () => {
    assert.equal(selectEffectivePlan("free"), FREE_PLAN);
    assert.equal(selectEffectivePlan("pro"), PRO_PLAN);
    assert.equal(PRO_PLAN.available, true);
  });

  it("throws on malformed or unknown identifiers instead of falling back to Free", () => {
    for (const value of [
      null,
      undefined,
      "unknown",
      { id: "pro" },
      "PRO",
      "toString",
      "",
      42,
    ]) {
      assert.throws(
        () => selectEffectivePlan(value),
        /Unsupported effective plan ID/,
      );
    }
  });

  it("keeps the Free and Pro plan limits unchanged", () => {
    assert.equal(FREE_PLAN.limits.processingMinutesPerMonth, 60);
    assert.equal(FREE_PLAN.limits.chatMessagesPerVideo, 10);
    assert.equal(PRO_PLAN.limits.processingMinutesPerMonth, 600);
    assert.equal(PRO_PLAN.limits.chatMessagesPerVideo, 35);
  });
});

describe("processing reservation state transitions", () => {
  it("allows only reserved to transition to a terminal state", () => {
    assert.equal(
      canTransitionProcessingReservation("reserved", "finalized"),
      true,
    );
    assert.equal(
      canTransitionProcessingReservation("reserved", "released"),
      true,
    );
    assert.equal(
      canTransitionProcessingReservation("reserved", "expired"),
      true,
    );
    assert.equal(
      canTransitionProcessingReservation("reserved", "reserved"),
      false,
    );
  });

  it("blocks duplicate finalize, release and expiry", () => {
    for (const terminal of ["finalized", "released", "expired"] as const) {
      assert.equal(
        canTransitionProcessingReservation(terminal, "finalized"),
        false,
      );
      assert.equal(
        canTransitionProcessingReservation(terminal, "released"),
        false,
      );
      assert.equal(
        canTransitionProcessingReservation(terminal, "expired"),
        false,
      );
    }
  });

  it("only reserved/finalized statuses block idempotency replay", () => {
    assert.equal(blocksIdempotencyReplay("reserved"), true);
    assert.equal(blocksIdempotencyReplay("finalized"), true);
    assert.equal(blocksIdempotencyReplay("released"), false);
    assert.equal(blocksIdempotencyReplay("expired"), false);
  });
});

describe("operation and failure code validation", () => {
  it("accepts only known operation kinds and sanitized failure codes", () => {
    assert.equal(isProcessingOperationKind("local_transcription"), true);
    assert.equal(isProcessingOperationKind("youtube_import"), true);
    assert.equal(isProcessingOperationKind("legacy"), false);
    assert.equal(isProcessingFailureCode("provider_timeout"), true);
    assert.equal(isProcessingFailureCode("abandoned"), true);
    assert.equal(isProcessingFailureCode("raw provider message"), false);
  });
});

describe("chat allowance rules", () => {
  it("allows only pending to complete or release", () => {
    assert.equal(canTransitionChatAllowance("pending", "complete"), true);
    assert.equal(canTransitionChatAllowance("pending", "released"), true);
    assert.equal(canTransitionChatAllowance("pending", "pending"), false);
    assert.equal(canTransitionChatAllowance("complete", "released"), false);
    assert.equal(canTransitionChatAllowance("released", "complete"), false);
    assert.equal(canTransitionChatAllowance("complete", "complete"), false);
  });

  it("counts completed chat and suggested-answer reservations equally", () => {
    const records: ChatAllowanceCountRecord[] = [
      { kind: "chat", status: "complete" },
      { kind: "suggested", status: "complete" },
    ];
    assert.equal(countCompletedChatAllowance(records), 2);
    assert.equal(countOccupiedChatAllowance(records), 2);
    assert.equal(doesChatAllowanceCount("complete"), true);
  });

  it("does not count pending or released attempts as completed", () => {
    const records: ChatAllowanceCountRecord[] = [
      { kind: "chat", status: "pending" },
      { kind: "suggested", status: "released" },
      { kind: "chat", status: "released" },
    ];
    assert.equal(countCompletedChatAllowance(records), 0);
    assert.equal(countOccupiedChatAllowance(records), 1);
    assert.equal(doesChatAllowanceCount("pending"), false);
    assert.equal(doesChatAllowanceCount("released"), false);
    assert.equal(doesChatAllowanceOccupySlot("pending"), true);
    assert.equal(doesChatAllowanceOccupySlot("complete"), true);
    assert.equal(doesChatAllowanceOccupySlot("released"), false);
  });

  it("keeps released attempts out of the count while completed slots remain", () => {
    const records: ChatAllowanceCountRecord[] = [
      { kind: "chat", status: "complete" },
      { kind: "chat", status: "released" },
      { kind: "suggested", status: "pending" },
      { kind: "suggested", status: "complete" },
    ];
    assert.equal(countCompletedChatAllowance(records), 2);
    assert.equal(countOccupiedChatAllowance(records), 3);
  });

  it("does not infer historical chat messages from absent allowance rows", () => {
    // Historical chat_messages rows have no allowance reservation; only the
    // supplied new allowance records participate in counting.
    assert.equal(countCompletedChatAllowance([]), 0);
    assert.equal(countOccupiedChatAllowance([]), 0);
  });
});

describe("unified per-video chat allowance across plan switches", () => {
  const request = {
    workspaceItemId: WORKSPACE_ID,
    userId: USER_ID,
    requestId: REQUEST_ID,
    kind: "chat" as const,
  };
  const freeLimit = FREE_PLAN.limits.chatMessagesPerVideo;
  const proLimit = PRO_PLAN.limits.chatMessagesPerVideo;

  it("allows a Free reservation at 9 occupied slots and blocks at 10", () => {
    assert.equal(
      decideChatAllowanceAction(null, request, 9, freeLimit),
      "reserve",
    );
    assert.equal(
      decideChatAllowanceAction(null, request, 10, freeLimit),
      "limit_reached",
    );
  });

  it("allows a Pro reservation at 34 occupied slots and blocks at 35", () => {
    assert.equal(
      decideChatAllowanceAction(null, request, 34, proLimit),
      "reserve",
    );
    assert.equal(
      decideChatAllowanceAction(null, request, 35, proLimit),
      "limit_reached",
    );
  });

  it("counts mixed-plan, legacy, pending and completed slots but not released rows", () => {
    const records = [
      { planId: "free", kind: "chat", status: "complete" },
      { planId: "pro", kind: "suggested", status: "pending" },
      { planId: null, kind: "chat", status: "complete" },
      { planId: "pro", kind: "chat", status: "released" },
    ] as const;

    assert.equal(countOccupiedChatAllowance(records), 3);
    assert.equal(countCompletedChatAllowance(records), 2);
  });

  it("preserves Free usage after switching to Pro and allows up to 35 total", () => {
    assert.equal(
      decideChatAllowanceAction(null, request, 10, freeLimit),
      "limit_reached",
    );
    assert.equal(
      decideChatAllowanceAction(null, request, 10, proLimit),
      "reserve",
    );
    assert.equal(
      decideChatAllowanceAction(null, request, 34, proLimit),
      "reserve",
    );
    assert.equal(
      decideChatAllowanceAction(null, request, 35, proLimit),
      "limit_reached",
    );
  });

  it("preserves Pro history after switching to Free and blocks at the Free cap", () => {
    assert.equal(
      decideChatAllowanceAction(null, request, 24, proLimit),
      "reserve",
    );
    assert.equal(
      decideChatAllowanceAction(null, request, 24, freeLimit),
      "limit_reached",
    );
    assert.equal(
      decideChatAllowanceAction(null, request, 10, freeLimit),
      "limit_reached",
    );
  });

  type StoredChatReservation = {
    readonly planId: "free" | "pro" | null;
    readonly requestId: string;
    readonly kind: ChatAllowanceCountRecord["kind"];
    status: ChatAllowanceStatus;
  };

  function summaryFor(
    planId: "free" | "pro",
    records: readonly StoredChatReservation[],
  ) {
    const completedCount = countCompletedChatAllowance(records);
    const occupiedCount = countOccupiedChatAllowance(records);
    return resolveChatAllowancePlanSummary({
      plan_id: planId,
      pending_count: occupiedCount - completedCount,
      completed_count: completedCount,
    });
  }

  function replayCandidate(record: StoredChatReservation): ChatReplayCandidate {
    return {
      id: record.requestId,
      workspaceItemId: WORKSPACE_ID,
      userId: USER_ID,
      requestId: record.requestId,
      kind: record.kind,
      status: record.status,
    };
  }

  function actionFor(
    planId: "free" | "pro",
    records: readonly StoredChatReservation[],
    requestId: string,
  ) {
    const current = records.find(
      (record) =>
        record.requestId === requestId &&
        doesChatAllowanceOccupySlot(record.status),
    );
    return decideChatAllowanceAction(
      current ? replayCandidate(current) : null,
      { ...request, requestId },
      countOccupiedChatAllowance(records),
      planId === "free" ? freeLimit : proLimit,
    );
  }

  it("preserves pending and completed history through a Free to Pro to Free round trip", () => {
    const records: StoredChatReservation[] = Array.from(
      { length: 4 },
      (_, index) => ({
        planId: "free" as const,
        requestId: `free-complete-${index}`,
        kind: "chat" as const,
        status: "complete" as const,
      }),
    );
    records.push({
      planId: "free",
      requestId: "free-pending-1",
      kind: "suggested",
      status: "pending",
    });

    assert.deepEqual(summaryFor("free", records), {
      limit: 10,
      pendingCount: 1,
      completedCount: 4,
      remainingSlots: 5,
    });
    assert.deepEqual(summaryFor("pro", records), {
      limit: 35,
      pendingCount: 1,
      completedCount: 4,
      remainingSlots: 30,
    });

    for (let index = 0; index < 5; index += 1) {
      records.push({
        planId: "pro",
        requestId: `pro-complete-${index}`,
        kind: index % 2 === 0 ? "chat" : "suggested",
        status: "complete",
      });
    }
    for (let index = 0; index < 25; index += 1) {
      const requestId = `pro-pending-${index}`;
      assert.equal(actionFor("pro", records, requestId), "reserve");
      records.push({
        planId: "pro",
        requestId,
        kind: index % 2 === 0 ? "chat" : "suggested",
        status: "pending",
      });
    }

    assert.equal(actionFor("pro", records, "pro-over-limit"), "limit_reached");
    assert.deepEqual(summaryFor("pro", records), {
      limit: 35,
      pendingCount: 26,
      completedCount: 9,
      remainingSlots: 0,
    });

    const historyBeforeDowngrade = records.map((record) => ({ ...record }));
    assert.deepEqual(summaryFor("free", records), {
      limit: 10,
      pendingCount: 26,
      completedCount: 9,
      remainingSlots: 0,
    });
    assert.deepEqual(records, historyBeforeDowngrade);
    assert.equal(
      actionFor("free", records, "free-over-limit"),
      "limit_reached",
    );
    assert.equal(
      records.filter((record) => record.planId === "pro").length,
      30,
    );
    assert.equal(
      records.filter((record) => record.planId === "free").length,
      5,
    );

    for (const record of records) {
      if (record.status !== "pending") {
        continue;
      }
      assert.equal(canTransitionChatAllowance(record.status, "released"), true);
      record.status = "released";
    }

    assert.deepEqual(summaryFor("free", records), {
      limit: 10,
      pendingCount: 0,
      completedCount: 9,
      remainingSlots: 1,
    });
    assert.equal(actionFor("free", records, "free-after-release"), "reserve");
    records.push({
      planId: "free",
      requestId: "free-after-release",
      kind: "chat",
      status: "pending",
    });
    assert.deepEqual(summaryFor("free", records), {
      limit: 10,
      pendingCount: 1,
      completedCount: 9,
      remainingSlots: 0,
    });
    assert.equal(actionFor("free", records, "free-at-cap"), "limit_reached");
  });

  it("completes or releases outstanding Pro reservations after switching to Free", () => {
    const records: StoredChatReservation[] = [
      {
        planId: "pro",
        requestId: "complete-after-switch",
        kind: "chat",
        status: "pending",
      },
      {
        planId: "pro",
        requestId: "release-after-switch",
        kind: "suggested",
        status: "pending",
      },
    ];

    assert.deepEqual(summaryFor("free", records), {
      limit: 10,
      pendingCount: 2,
      completedCount: 0,
      remainingSlots: 8,
    });

    const toComplete = records[0];
    const toRelease = records[1];
    assert.ok(toComplete);
    assert.ok(toRelease);

    assert.equal(
      canTransitionChatAllowance(toComplete.status, "complete"),
      true,
    );
    toComplete.status = "complete";
    assert.equal(
      canTransitionChatAllowance(toRelease.status, "released"),
      true,
    );
    toRelease.status = "released";

    assert.deepEqual(
      records.map((record) => record.planId),
      ["pro", "pro"],
    );
    assert.deepEqual(summaryFor("free", records), {
      limit: 10,
      pendingCount: 0,
      completedCount: 1,
      remainingSlots: 9,
    });
  });

  it("keeps replay precedence and ownership checks after downgrading at the Free cap", () => {
    const pending: StoredChatReservation = {
      planId: "pro",
      requestId: REQUEST_ID,
      kind: "chat",
      status: "pending",
    };
    const records: StoredChatReservation[] = [
      ...Array.from({ length: 9 }, (_, index) => ({
        planId: "free" as const,
        requestId: `free-complete-${index}`,
        kind: "chat" as const,
        status: "complete" as const,
      })),
      pending,
    ];
    const candidate = replayCandidate(pending);

    assert.equal(actionFor("free", records, REQUEST_ID), "replay");
    assert.equal(
      decideChatAllowanceAction(
        candidate,
        { ...request, requestId: REQUEST_ID },
        10,
        freeLimit,
      ),
      "replay",
    );
    assert.equal(
      decideChatAllowanceAction(
        { ...candidate, userId: OTHER_USER_ID },
        { ...request, requestId: REQUEST_ID },
        10,
        freeLimit,
      ),
      "limit_reached",
    );
    assert.equal(
      decideChatAllowanceAction(
        { ...candidate, workspaceItemId: OTHER_WORKSPACE_ID },
        { ...request, requestId: REQUEST_ID },
        10,
        freeLimit,
      ),
      "limit_reached",
    );
    assert.equal(
      decideChatAllowanceAction(
        candidate,
        { ...request, requestId: OTHER_REQUEST_ID },
        10,
        freeLimit,
      ),
      "limit_reached",
    );
    assert.equal(
      decideChatRequestReplay(
        { ...candidate, status: "released" },
        { ...request, requestId: REQUEST_ID },
      ),
      "none",
    );
  });
});

describe("processing idempotency key bounds", () => {
  it("accepts UUIDs and keys at the documented maximum length", () => {
    assert.deepEqual(validateProcessingIdempotencyKey(REQUEST_ID), {
      ok: true,
      idempotencyKey: REQUEST_ID,
    });
    const maxKey = "k".repeat(MAX_PROCESSING_IDEMPOTENCY_KEY_LENGTH);
    assert.deepEqual(validateProcessingIdempotencyKey(maxKey), {
      ok: true,
      idempotencyKey: maxKey,
    });
  });

  it("rejects missing, invalid and oversized keys", () => {
    assert.deepEqual(validateProcessingIdempotencyKey(""), {
      ok: false,
      reason: "missing",
    });
    assert.deepEqual(validateProcessingIdempotencyKey("   "), {
      ok: false,
      reason: "missing",
    });
    assert.deepEqual(validateProcessingIdempotencyKey(null), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(validateProcessingIdempotencyKey(123), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(
      validateProcessingIdempotencyKey(
        "k".repeat(MAX_PROCESSING_IDEMPOTENCY_KEY_LENGTH + 1),
      ),
      { ok: false, reason: "too_long" },
    );
  });

  it("validates repository UUID syntax", () => {
    assert.equal(isValidUsageUuid(REQUEST_ID), true);
    assert.equal(isValidUsageUuid("not-a-uuid"), false);
    assert.equal(isValidUsageUuid(REQUEST_ID.toUpperCase()), true);
  });
});

describe("processing replay selection", () => {
  const candidate = (
    overrides: Partial<ProcessingReplayCandidate> = {},
  ): ProcessingReplayCandidate => ({
    id: "reservation-1",
    userId: USER_ID,
    operationKind: "local_transcription",
    idempotencyKey: REQUEST_ID,
    status: "reserved",
    periodStart: "2026-12-01",
    periodEnd: "2027-01-01",
    ...overrides,
  });

  const request = {
    userId: USER_ID,
    operationKind: "local_transcription" as const,
    idempotencyKey: REQUEST_ID,
  };

  it("replays reserved and finalized reservations independent of balance", () => {
    const reserved = candidate({ status: "reserved" });
    const finalized = candidate({ status: "finalized" });

    assert.equal(selectProcessingReplay(reserved, request), reserved);
    assert.equal(selectProcessingReplay(finalized, request), finalized);
  });

  it("selects YouTube replay without consulting duration or allowance state", () => {
    const youtubeRequest = {
      ...request,
      operationKind: "youtube_import" as const,
    };
    const youtubeReservation = candidate({
      operationKind: "youtube_import",
      status: "finalized",
    });

    assert.equal(
      selectProcessingReplay(youtubeReservation, youtubeRequest),
      youtubeReservation,
    );
    assert.equal(
      selectProcessingReplay(
        candidate({ operationKind: "youtube_import", status: "reserved" }),
        youtubeRequest,
      )?.status,
      "reserved",
    );
  });

  it("allows retry for released and expired reservations", () => {
    assert.equal(
      selectProcessingReplay(candidate({ status: "released" }), request),
      null,
    );
    assert.equal(
      selectProcessingReplay(candidate({ status: "expired" }), request),
      null,
    );
  });

  it("requires matching user, operation kind and key", () => {
    assert.equal(
      selectProcessingReplay(candidate({ userId: OTHER_USER_ID }), request),
      null,
    );
    assert.equal(
      selectProcessingReplay(
        candidate({ operationKind: "youtube_import" }),
        request,
      ),
      null,
    );
    assert.equal(
      selectProcessingReplay(
        candidate({ idempotencyKey: "different-key" }),
        request,
      ),
      null,
    );
    assert.equal(selectProcessingReplay(null, request), null);
  });

  it("keeps the original reservation period distinct from the current period", () => {
    const reserved = candidate({
      status: "finalized",
      periodStart: "2026-12-01",
      periodEnd: "2027-01-01",
    });
    const replay = selectProcessingReplay(reserved, request);
    const currentPeriod = utcMonthPeriodFor(
      Date.parse("2027-01-02T00:00:00.000Z"),
    );

    assert.ok(replay);
    assert.equal(replay.periodStart, "2026-12-01");
    assert.equal(replay.periodEnd, "2027-01-01");
    assert.equal(currentPeriod.startDate, "2027-01-01");
    assert.notEqual(replay.periodStart, currentPeriod.startDate);
  });
});

describe("processing reference validation", () => {
  const workspace = {
    id: WORKSPACE_ID,
    userId: USER_ID,
    uploadIntentId: UPLOAD_INTENT_ID,
  };
  const uploadIntent = {
    id: UPLOAD_INTENT_ID,
    userId: USER_ID,
    status: "completed",
  };

  it("validates optional reference UUID syntax", () => {
    assert.deepEqual(validateProcessingReferenceIds(undefined, null), {
      ok: true,
      workspaceItemId: null,
      uploadIntentId: null,
    });
    assert.deepEqual(
      validateProcessingReferenceIds(WORKSPACE_ID, UPLOAD_INTENT_ID),
      {
        ok: true,
        workspaceItemId: WORKSPACE_ID,
        uploadIntentId: UPLOAD_INTENT_ID,
      },
    );
    assert.deepEqual(validateProcessingReferenceIds("bad", null), {
      ok: false,
      reason: "workspace_item",
    });
    assert.deepEqual(validateProcessingReferenceIds(WORKSPACE_ID, "bad"), {
      ok: false,
      reason: "upload_intent",
    });
  });

  it("permits only completed upload intents for new processing", () => {
    assert.equal(isPermittedUploadIntentStatusForProcessing("completed"), true);
    for (const status of ["pending", "consumed", "failed", "expired"]) {
      assert.equal(isPermittedUploadIntentStatusForProcessing(status), false);
    }
  });

  it("accepts calls without optional references", () => {
    assert.deepEqual(
      validateProcessingReferences({
        userId: USER_ID,
        workspaceItemId: null,
        uploadIntentId: null,
        workspaceItem: null,
        uploadIntent: null,
      }),
      { ok: true },
    );
  });

  it("requires referenced workspace items to belong to the user", () => {
    assert.deepEqual(
      validateProcessingReferences({
        userId: USER_ID,
        workspaceItemId: WORKSPACE_ID,
        uploadIntentId: null,
        workspaceItem: workspace,
        uploadIntent: null,
      }),
      { ok: true },
    );
    assert.deepEqual(
      validateProcessingReferences({
        userId: OTHER_USER_ID,
        workspaceItemId: WORKSPACE_ID,
        uploadIntentId: null,
        workspaceItem: workspace,
        uploadIntent: null,
      }),
      { ok: false, reason: "workspace_item" },
    );
    assert.deepEqual(
      validateProcessingReferences({
        userId: USER_ID,
        workspaceItemId: WORKSPACE_ID,
        uploadIntentId: null,
        workspaceItem: null,
        uploadIntent: null,
      }),
      { ok: false, reason: "workspace_item" },
    );
  });

  it("requires upload intents to belong to the user and be completed", () => {
    assert.deepEqual(
      validateProcessingReferences({
        userId: USER_ID,
        workspaceItemId: null,
        uploadIntentId: UPLOAD_INTENT_ID,
        workspaceItem: null,
        uploadIntent,
      }),
      { ok: true },
    );
    for (const status of ["pending", "consumed", "failed", "expired"]) {
      assert.deepEqual(
        validateProcessingReferences({
          userId: USER_ID,
          workspaceItemId: null,
          uploadIntentId: UPLOAD_INTENT_ID,
          workspaceItem: null,
          uploadIntent: { ...uploadIntent, status },
        }),
        { ok: false, reason: "upload_intent" },
      );
    }
    assert.deepEqual(
      validateProcessingReferences({
        userId: OTHER_USER_ID,
        workspaceItemId: null,
        uploadIntentId: UPLOAD_INTENT_ID,
        workspaceItem: null,
        uploadIntent,
      }),
      { ok: false, reason: "upload_intent" },
    );
  });

  it("requires a matching workspace/upload-intent relationship when both are provided", () => {
    assert.deepEqual(
      validateProcessingReferences({
        userId: USER_ID,
        workspaceItemId: WORKSPACE_ID,
        uploadIntentId: UPLOAD_INTENT_ID,
        workspaceItem: workspace,
        uploadIntent,
      }),
      { ok: true },
    );
    assert.deepEqual(
      validateProcessingReferences({
        userId: USER_ID,
        workspaceItemId: WORKSPACE_ID,
        uploadIntentId: UPLOAD_INTENT_ID,
        workspaceItem: { ...workspace, uploadIntentId: OTHER_UPLOAD_INTENT_ID },
        uploadIntent,
      }),
      { ok: false, reason: "reference_mismatch" },
    );
    assert.deepEqual(
      validateProcessingReferences({
        userId: USER_ID,
        workspaceItemId: WORKSPACE_ID,
        uploadIntentId: UPLOAD_INTENT_ID,
        workspaceItem: { ...workspace, uploadIntentId: null },
        uploadIntent,
      }),
      { ok: false, reason: "reference_mismatch" },
    );
  });
});

describe("chat request replay and kind matching", () => {
  const candidate = (
    overrides: Partial<ChatReplayCandidate> = {},
  ): ChatReplayCandidate => ({
    id: "allowance-1",
    workspaceItemId: WORKSPACE_ID,
    userId: USER_ID,
    requestId: REQUEST_ID,
    kind: "chat",
    status: "pending",
    ...overrides,
  });

  const request = {
    workspaceItemId: WORKSPACE_ID,
    userId: USER_ID,
    requestId: REQUEST_ID,
    kind: "chat" as const,
  };

  it("replays the same request and kind for pending or complete rows", () => {
    assert.equal(decideChatRequestReplay(candidate(), request), "replay");
    assert.equal(
      decideChatRequestReplay(candidate({ status: "complete" }), request),
      "replay",
    );
  });

  it("reports kind mismatch instead of replaying a different request kind", () => {
    assert.equal(
      decideChatRequestReplay(candidate({ kind: "suggested" }), request),
      "kind_mismatch",
    );
    assert.equal(
      decideChatRequestReplay(
        candidate({ kind: "suggested", requestId: REQUEST_ID }),
        { ...request, kind: "suggested" },
      ),
      "replay",
    );
  });

  it("allows retries after release and rejects unrelated identities", () => {
    assert.equal(
      decideChatRequestReplay(candidate({ status: "released" }), request),
      "none",
    );
    assert.equal(
      decideChatRequestReplay(
        candidate({ workspaceItemId: OTHER_WORKSPACE_ID }),
        request,
      ),
      "none",
    );
    assert.equal(
      decideChatRequestReplay(candidate({ userId: OTHER_USER_ID }), request),
      "none",
    );
    assert.equal(
      decideChatRequestReplay(
        candidate({ requestId: OTHER_REQUEST_ID }),
        request,
      ),
      "none",
    );
    assert.equal(decideChatRequestReplay(null, request), "none");
  });

  it("applies replay and kind mismatch before capacity denial", () => {
    assert.equal(
      decideChatAllowanceAction(candidate(), request, 10, 10),
      "replay",
    );
    assert.equal(
      decideChatAllowanceAction(
        candidate({ kind: "suggested" }),
        request,
        10,
        10,
      ),
      "kind_mismatch",
    );
    assert.equal(
      decideChatAllowanceAction(
        candidate({ status: "released" }),
        request,
        10,
        10,
      ),
      "limit_reached",
    );
    assert.equal(
      decideChatAllowanceAction(
        candidate({ status: "released" }),
        request,
        9,
        10,
      ),
      "reserve",
    );
    assert.equal(
      decideChatAllowanceAction(null, request, 10, 10),
      "limit_reached",
    );
    assert.equal(decideChatAllowanceAction(null, request, 9, 10), "reserve");
  });

  it("validates optional chat message ownership and workspace matching", () => {
    const expected = { workspaceItemId: WORKSPACE_ID, userId: USER_ID };
    assert.equal(
      isChatMessageReferenceValid(
        { workspaceItemId: WORKSPACE_ID, userId: USER_ID },
        expected,
      ),
      true,
    );
    assert.equal(
      isChatMessageReferenceValid(
        { workspaceItemId: OTHER_WORKSPACE_ID, userId: USER_ID },
        expected,
      ),
      false,
    );
    assert.equal(
      isChatMessageReferenceValid(
        { workspaceItemId: WORKSPACE_ID, userId: OTHER_USER_ID },
        expected,
      ),
      false,
    );
    assert.equal(isChatMessageReferenceValid(null, expected), false);
  });
});
