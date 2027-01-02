// Deterministic tests for the allowance-controlled chat answer orchestration.
// Ledger, provider and transaction effects are injected fakes; no Clerk, Neon
// or external provider is involved.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  classifySuggestedAllowanceReservation,
  runChatAllowanceAnswer,
  runSuggestedAllowanceAnswer,
  type ChatAllowanceReserveOutcome,
  type SuggestedAllowanceReservationResult,
} from "../lib/chat-allowance-flow";
import {
  completeChatTurnAllowanceQuery,
  completeSuggestedAllowanceQuery,
  resolveChatAllowancePlanSummary,
  resolveReservedChatAllowanceSummary,
} from "../lib/chat-allowance-pure";

type Calls = string[];

function tracked(calls: Calls) {
  return {
    reserveAllowance: async (): Promise<ChatAllowanceReserveOutcome> => {
      calls.push("reserve");
      return { status: "reserved" };
    },
    generateAnswer: async () => {
      calls.push("generate");
      return "grounded answer";
    },
    completeAnswer: async (answer: string) => {
      calls.push(`complete:${answer}`);
      return { counted: true };
    },
    releaseAttempt: async () => {
      calls.push("release");
    },
  };
}

describe("chat allowance answer flow", () => {
  it("returns an explicit limit result without calling the provider", async () => {
    const calls: Calls = [];
    const deps = tracked(calls);

    const outcome = await runChatAllowanceAnswer({
      ...deps,
      reserveAllowance: async () => {
        calls.push("reserve");
        return { status: "limit-reached" };
      },
    });

    assert.deepEqual(outcome, { status: "limit-reached" });
    assert.deepEqual(calls, ["reserve", "release"]);
  });

  it("counts a valid answer only after completion succeeds", async () => {
    const calls: Calls = [];

    const outcome = await runChatAllowanceAnswer(tracked(calls));

    assert.deepEqual(outcome, {
      status: "answered",
      answer: "grounded answer",
    });
    assert.deepEqual(calls, [
      "reserve",
      "generate",
      "complete:grounded answer",
    ]);
  });

  it("releases the reservation when the provider fails", async () => {
    const calls: Calls = [];
    const providerError = new Error("provider timeout");
    const deps = tracked(calls);

    const outcome = await runChatAllowanceAnswer({
      ...deps,
      generateAnswer: async () => {
        calls.push("generate");
        throw providerError;
      },
    });

    assert.deepEqual(outcome, {
      status: "generation-failed",
      error: providerError,
    });
    assert.deepEqual(calls, ["reserve", "generate", "release"]);
  });

  it("releases the reservation when generation returns an empty answer", async () => {
    const calls: Calls = [];
    const deps = tracked(calls);

    const outcome = await runChatAllowanceAnswer({
      ...deps,
      generateAnswer: async () => {
        calls.push("generate");
        return null;
      },
    });

    assert.deepEqual(outcome, {
      status: "generation-failed",
      error: null,
    });
    assert.deepEqual(calls, ["reserve", "generate", "release"]);
  });

  it("never regenerates or re-completes a replayed or in-flight request", async () => {
    for (const status of ["in-progress", "incomplete-turn"] as const) {
      const calls: Calls = [];
      const deps = tracked(calls);

      const outcome = await runChatAllowanceAnswer({
        ...deps,
        reserveAllowance: async () => {
          calls.push("reserve");
          return { status };
        },
      });

      assert.deepEqual(outcome, { status });
      assert.deepEqual(calls, ["reserve", "release"]);
    }
  });

  it("fails and releases when the atomic completion is not counted", async () => {
    const calls: Calls = [];
    const deps = tracked(calls);

    const outcome = await runChatAllowanceAnswer({
      ...deps,
      completeAnswer: async (answer) => {
        calls.push(`complete:${answer}`);
        return { counted: false };
      },
    });

    assert.deepEqual(outcome, { status: "completion-failed" });
    assert.deepEqual(calls, [
      "reserve",
      "generate",
      "complete:grounded answer",
      "release",
    ]);
  });

  it("fails, releases and never returns the answer when completion throws", async () => {
    const calls: Calls = [];
    const persistenceError = new Error("transaction rolled back");
    const deps = tracked(calls);

    const outcome = await runChatAllowanceAnswer({
      ...deps,
      completeAnswer: async (answer) => {
        calls.push(`complete:${answer}`);
        throw persistenceError;
      },
    });

    assert.deepEqual(outcome, {
      status: "completion-failed",
      error: persistenceError,
    });
    assert.deepEqual(calls, [
      "reserve",
      "generate",
      "complete:grounded answer",
      "release",
    ]);
  });
});

describe("plan-aware chat allowance summary", () => {
  it("uses the Free 10 and Pro 35 limits from the stored plan ID", () => {
    assert.deepEqual(
      resolveChatAllowancePlanSummary({
        plan_id: "free",
        pending_count: 2,
        completed_count: 3,
      }),
      {
        limit: 10,
        pendingCount: 2,
        completedCount: 3,
        remainingSlots: 5,
      },
    );
    assert.deepEqual(
      resolveChatAllowancePlanSummary({
        plan_id: "pro",
        pending_count: 2,
        completed_count: 33,
      }),
      {
        limit: 35,
        pendingCount: 2,
        completedCount: 33,
        remainingSlots: 0,
      },
    );
  });

  it("throws on invalid stored plans instead of falling back to Free", () => {
    for (const planId of ["enterprise", "PRO", "", null, 42]) {
      assert.throws(
        () =>
          resolveChatAllowancePlanSummary({
            plan_id: planId,
            pending_count: 0,
            completed_count: 0,
          }),
        /Unsupported effective plan ID/,
      );
    }
  });

  it("throws on malformed counts", () => {
    assert.throws(
      () =>
        resolveChatAllowancePlanSummary({
          plan_id: "free",
          pending_count: "not-a-number",
          completed_count: 1,
        }),
      /invalid chat allowance counts/,
    );
  });
});

describe("reservation summary fallback", () => {
  it("builds the reserved summary from transaction counts", () => {
    assert.deepEqual(
      resolveReservedChatAllowanceSummary(10, {
        pending_count: "2",
        completed_count: "3",
      }),
      {
        limit: 10,
        pendingCount: 2,
        completedCount: 3,
        remainingSlots: 5,
      },
    );
  });

  it("returns a safe summary instead of throwing for missing or malformed counts", () => {
    for (const row of [
      undefined,
      null,
      { pending_count: "not-a-number", completed_count: 3 },
      { pending_count: 2, completed_count: -1 },
    ]) {
      assert.deepEqual(resolveReservedChatAllowanceSummary(10, row), {
        limit: 10,
        pendingCount: 0,
        completedCount: 0,
        remainingSlots: 10,
      });
    }
  });
});

describe("completion allowance fencing", () => {
  const ids = {
    userId: "user-1",
    workspaceItemId: "11111111-1111-4111-8111-111111111111",
    reservationId: "22222222-2222-4222-8222-222222222222",
    chatMessageId: "33333333-3333-4333-8333-333333333333",
    requestId: "44444444-4444-4444-8444-444444444444",
  };

  it("requires the allowance row to reference the expected chat message", () => {
    let capturedSql = "";
    let capturedParams: unknown[] = [];

    const sentinel = { query: "sentinel" };
    const result = completeChatTurnAllowanceQuery((strings, ...params) => {
      capturedSql = strings.join("?");
      capturedParams = params;
      return sentinel;
    }, ids);

    assert.equal(result, sentinel);
    const fenceMatches = capturedSql.match(/a\.chat_message_id = \?::uuid/g);
    assert.equal(fenceMatches?.length, 2);
    assert.equal(
      capturedParams.filter((param) => param === ids.chatMessageId).length,
      2,
    );
  });

  it("rejects an invalid expected chat-message ID before building the query", () => {
    assert.throws(
      () =>
        completeChatTurnAllowanceQuery(() => "unreachable", {
          ...ids,
          chatMessageId: "not-a-uuid",
        }),
      TypeError,
    );
  });
});

describe("suggested-answer allowance", () => {
  const ids = {
    userId: "user-1",
    workspaceItemId: "11111111-1111-4111-8111-111111111111",
    reservationId: "22222222-2222-4222-8222-222222222222",
    requestId: "33333333-3333-4333-8333-333333333333",
    answer: "The original grounded answer.",
    question: "Summarize the main points",
  };

  function completedReplay(
    overrides: {
      readonly status?: string;
      readonly kind?: string;
      readonly chatMessageId?: string | null;
      readonly answer?: string | null;
      readonly question?: string | null;
    } = {},
  ): SuggestedAllowanceReservationResult {
    const hasReplay = "answer" in overrides || "question" in overrides;
    const replay = {
      answer: "answer" in overrides ? (overrides.answer ?? null) : ids.answer,
      question:
        "question" in overrides ? (overrides.question ?? null) : ids.question,
    };
    return {
      status: "replay",
      reservation: {
        status: overrides.status ?? "complete",
        kind: overrides.kind ?? "suggested",
        chatMessageId: overrides.chatMessageId ?? null,
      },
      ...(hasReplay ? { suggestedReplay: replay } : { suggestedReplay: null }),
    };
  }

  function suggestionDeps(
    calls: string[],
    reserveResult: SuggestedAllowanceReservationResult,
  ) {
    return {
      reserveAllowance: async () => {
        calls.push("reserve");
        return reserveResult;
      },
      question: ids.question,
      generateAnswer: async () => {
        calls.push("generate");
        return "newly generated answer";
      },
      completeAnswer: async (answer: string) => {
        calls.push(`complete:${answer}`);
        return { counted: true };
      },
      releaseAttempt: async () => {
        calls.push("release");
      },
    };
  }

  it("maps a fresh reservation to its reservation ID", () => {
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        {
          status: "reserved",
          reservation: { id: ids.reservationId },
        },
        ids.question,
      ),
      { status: "reserved", reservationId: ids.reservationId },
    );
  });

  it("returns the stored answer on a matching completed replay without generating, completing, or releasing", async () => {
    const replay: SuggestedAllowanceReservationResult = {
      status: "replay",
      reservation: {
        status: "complete",
        kind: "suggested",
        chatMessageId: null,
      },
      suggestedReplay: {
        answer: ids.answer,
        question: ids.question,
      },
    };

    assert.deepEqual(
      classifySuggestedAllowanceReservation(replay, `  ${ids.question}  `),
      { status: "replayed", answer: ids.answer },
    );

    const calls: string[] = [];
    const outcome = await runSuggestedAllowanceAnswer(
      suggestionDeps(calls, replay),
    );

    assert.deepEqual(outcome, { status: "replayed", answer: ids.answer });
    assert.deepEqual(calls, ["reserve"]);
  });

  it("returns a terminal conflict for a mismatched question without calling the provider", async () => {
    const replay = completedReplay({
      answer: "An answer for a different question.",
      question: "What are the key takeaways?",
    });

    assert.deepEqual(
      classifySuggestedAllowanceReservation(replay, ids.question),
      {
        status: "request-conflict",
        reason: "question_mismatch",
      },
    );

    const calls: string[] = [];
    const outcome = await runSuggestedAllowanceAnswer(
      suggestionDeps(calls, replay),
    );

    assert.deepEqual(outcome, {
      status: "request-conflict",
      reason: "question_mismatch",
    });
    assert.deepEqual(calls, ["reserve"]);
  });

  it("treats legacy completed rows without recoverable content as a terminal conflict", async () => {
    for (const replay of [
      completedReplay({ answer: null, question: null }),
      completedReplay({ answer: "   ", question: null }),
      completedReplay({ answer: ids.answer, question: "  " }),
    ]) {
      assert.deepEqual(
        classifySuggestedAllowanceReservation(replay, ids.question),
        { status: "request-conflict", reason: "legacy" },
      );

      const calls: string[] = [];
      const outcome = await runSuggestedAllowanceAnswer(
        suggestionDeps(calls, replay),
      );
      assert.deepEqual(outcome, {
        status: "request-conflict",
        reason: "legacy",
      });
      assert.deepEqual(calls, ["reserve"]);
    }
  });

  it("rejects replay metadata whose kind, status, or chat reference does not match", () => {
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        completedReplay({ kind: "chat" }),
        ids.question,
      ),
      { status: "request-conflict", reason: "kind_mismatch" },
    );
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        completedReplay({ status: "pending" }),
        ids.question,
      ),
      { status: "in-progress" },
    );
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        completedReplay({
          status: "pending",
          chatMessageId: ids.reservationId,
        }),
        ids.question,
      ),
      { status: "request-conflict", reason: "kind_mismatch" },
    );
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        completedReplay({
          chatMessageId: ids.reservationId,
        }),
        ids.question,
      ),
      { status: "request-conflict", reason: "kind_mismatch" },
    );
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        completedReplay({ status: "released" }),
        ids.question,
      ),
      { status: "request-conflict", reason: "legacy" },
    );
  });

  it("treats a pending replay as in progress and a failed reservation as limit or unavailable", () => {
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        {
          status: "replay",
          reservation: {
            status: "pending",
            kind: "suggested",
            chatMessageId: null,
          },
        },
        ids.question,
      ),
      { status: "in-progress" },
    );
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        { status: "denied", reason: "limit_reached" },
        ids.question,
      ),
      { status: "limit-reached" },
    );
    assert.deepEqual(
      classifySuggestedAllowanceReservation(
        { status: "denied", reason: "not_found" },
        ids.question,
      ),
      { status: "unavailable" },
    );
  });

  it("does not generate or release anything for an in-progress or canceled reservation", async () => {
    for (const replay of [
      completedReplay({ status: "pending" }),
      { status: "denied", reason: "limit_reached" } as const,
      { status: "request_conflict" } as const,
      { status: "invalid_reference" } as const,
    ]) {
      const calls: string[] = [];
      const outcome = await runSuggestedAllowanceAnswer(
        suggestionDeps(calls, replay),
      );
      assert.notEqual(outcome.status, "answered");
      assert.notEqual(outcome.status, "replayed");
      assert.deepEqual(calls, ["reserve"]);
    }
  });

  it("builds a fenced completion query that stores answer and question atomically", () => {
    let capturedSql = "";
    let capturedParams: unknown[] = [];

    const sentinel = { query: "sentinel" };
    const result = completeSuggestedAllowanceQuery((strings, ...params) => {
      capturedSql = strings.join("?");
      capturedParams = params;
      return sentinel;
    }, ids);

    assert.equal(result, sentinel);
    assert.match(capturedSql, /status = 'complete'/);
    assert.match(capturedSql, /completed_at = \(now\(\) AT TIME ZONE 'utc'\)/);
    assert.match(capturedSql, /suggested_answer = \?/);
    assert.match(capturedSql, /suggested_question = \?/);
    assert.match(capturedSql, /a\.kind = 'suggested'/);
    assert.match(capturedSql, /a\.chat_message_id IS NULL/);
    assert.match(capturedSql, /a\.status = 'pending'/);
    assert.match(capturedSql, /a\.id = \?::uuid/);
    assert.match(capturedSql, /a\.user_id = \?/);
    assert.match(capturedSql, /a\.workspace_item_id = \?::uuid/);
    assert.match(capturedSql, /a\.request_id = \?::uuid/);
    assert.ok(capturedParams.includes(ids.reservationId));
    assert.ok(capturedParams.includes(ids.workspaceItemId));
    assert.ok(capturedParams.includes(ids.requestId));
    assert.ok(capturedParams.includes(ids.userId));
    assert.ok(capturedParams.includes(ids.answer));
    assert.ok(capturedParams.includes(ids.question));
  });

  it("rejects malformed suggested completion identifiers or replay content before building SQL", () => {
    for (const params of [
      { ...ids, reservationId: "not-a-uuid" },
      { ...ids, workspaceItemId: "not-a-uuid" },
      { ...ids, requestId: "not-a-uuid" },
      { ...ids, userId: " " },
      { ...ids, answer: "   " },
      { ...ids, question: "" },
      { ...ids, question: ` ${ids.question} ` },
    ]) {
      assert.throws(
        () => completeSuggestedAllowanceQuery(() => "unreachable", params),
        TypeError,
      );
    }
  });

  it("releases and returns no answer when atomic completion is not counted or throws", async () => {
    const reserveResult: SuggestedAllowanceReservationResult = {
      status: "reserved",
      reservation: { id: ids.reservationId },
    };

    for (const failMode of ["uncounted", "throws"] as const) {
      const calls: string[] = [];
      const outcome = await runSuggestedAllowanceAnswer({
        ...suggestionDeps(calls, reserveResult),
        completeAnswer: async (answer: string) => {
          calls.push(`complete:${answer}`);
          if (failMode === "throws") {
            throw new Error("transaction rolled back");
          }
          return { counted: false };
        },
      });

      assert.equal(outcome.status, "completion-failed");
      assert.deepEqual(calls, [
        "reserve",
        "generate",
        "complete:newly generated answer",
        "release",
      ]);
    }
  });

  it("handles a duplicate concurrent request as in progress, then replays the stored answer", async () => {
    let state: "new" | "pending" | "complete" = "new";
    let storedAnswer = "";
    let providerCalls = 0;
    let completionCalls = 0;
    let releaseCalls = 0;
    let resolveGeneration: ((answer: string) => void) | undefined;
    const generation = new Promise<string>((resolve) => {
      resolveGeneration = resolve;
    });

    const deps = {
      question: ids.question,
      reserveAllowance:
        async (): Promise<SuggestedAllowanceReservationResult> => {
          if (state === "new") {
            state = "pending";
            return {
              status: "reserved",
              reservation: { id: ids.reservationId },
            };
          }
          if (state === "pending") {
            return {
              status: "replay",
              reservation: {
                status: "pending",
                kind: "suggested",
                chatMessageId: null,
              },
            };
          }
          return {
            status: "replay",
            reservation: {
              status: "complete",
              kind: "suggested",
              chatMessageId: null,
            },
            suggestedReplay: {
              answer: storedAnswer,
              question: ids.question,
            },
          };
        },
      generateAnswer: async () => {
        providerCalls += 1;
        return generation;
      },
      completeAnswer: async (answer: string) => {
        completionCalls += 1;
        storedAnswer = answer;
        state = "complete";
        return { counted: true };
      },
      releaseAttempt: async () => {
        releaseCalls += 1;
      },
    };

    const first = runSuggestedAllowanceAnswer(deps);
    const duplicate = await runSuggestedAllowanceAnswer(deps);
    assert.deepEqual(duplicate, { status: "in-progress" });
    assert.equal(providerCalls, 1);
    assert.equal(completionCalls, 0);
    assert.equal(releaseCalls, 0);

    if (!resolveGeneration) {
      throw new Error("Expected a pending generation resolver");
    }
    resolveGeneration(ids.answer);
    assert.deepEqual(await first, { status: "answered", answer: ids.answer });
    assert.equal(providerCalls, 1);
    assert.equal(completionCalls, 1);
    assert.equal(releaseCalls, 0);

    assert.deepEqual(await runSuggestedAllowanceAnswer(deps), {
      status: "replayed",
      answer: ids.answer,
    });
    assert.equal(providerCalls, 1);
    assert.equal(completionCalls, 1);
    assert.equal(releaseCalls, 0);
  });
});

describe("unified chat allowance SQL boundary", () => {
  const source = readFileSync(
    path.join(process.cwd(), "lib", "chat-allowance.ts"),
    "utf8",
  );

  it("counts each owned video's pending and complete rows without plan filters", () => {
    assert.ok(!source.includes("counted.plan_id"));
    assert.ok(!source.includes("r.plan_id"));
    assert.ok(source.includes("AND counted.status IN ('pending', 'complete')"));
    assert.ok(
      source.includes(
        "WHERE counted.workspace_item_id = ${params.workspaceItemId}::uuid",
      ),
    );
    assert.ok(source.includes("AND counted.user_id = ${params.userId}"));
    assert.ok(source.includes("ON r.workspace_item_id = w.id"));
    assert.ok(source.includes("AND r.user_id = w.user_id"));
    assert.ok(
      source.includes(
        "COUNT(r.id) FILTER (WHERE r.status = 'pending')::int AS pending_count",
      ),
    );
    assert.ok(
      source.includes(
        "COUNT(r.id) FILTER (WHERE r.status = 'complete')::int AS completed_count",
      ),
    );
    assert.ok(
      source.includes("WHEN ap.plan_id = 'free' THEN ${freeChatLimit}::int"),
    );
    assert.ok(source.includes("ELSE ${proChatLimit}::int"));
  });

  it("keeps completion, release, and stale expiry independent of plan attribution", () => {
    const staleStart = source.indexOf(
      "async function releaseStalePendingWithDb",
    );
    const staleEnd = source.indexOf("async function loadActiveChatReservation");
    assert.ok(staleStart >= 0 && staleEnd > staleStart);
    const staleSource = source.slice(staleStart, staleEnd);
    assert.ok(!staleSource.includes("plan_id"));
    assert.ok(staleSource.includes("status = 'released'"));
    assert.ok(
      staleSource.includes("workspace_item_id = ${workspaceItemId}::uuid"),
    );
    assert.ok(staleSource.includes("AND user_id = ${userId}"));
    assert.ok(staleSource.includes("AND status = 'pending'"));
    assert.ok(staleSource.includes("created_at"));
    assert.ok(
      staleSource.includes("DEFAULT_CHAT_ALLOWANCE_PENDING_TTL_SECONDS"),
    );

    const lifecycleStart = source.indexOf(
      "export async function completeChatAllowance",
    );
    const lifecycleEnd = source.indexOf(
      "export async function getChatAllowanceSummary",
    );
    assert.ok(lifecycleStart >= 0 && lifecycleEnd > lifecycleStart);
    const lifecycleSource = source.slice(lifecycleStart, lifecycleEnd);
    assert.ok(!lifecycleSource.includes("plan_id"));
    assert.ok(lifecycleSource.includes("status = 'complete'"));
    assert.ok(lifecycleSource.includes("status = 'released'"));
    assert.ok(lifecycleSource.includes("AND user_id = ${params.userId}"));
    assert.ok(lifecycleSource.includes("AND status = 'pending'"));
  });

  it("keeps ownership, request idempotency, and shared locks on the reservation path", () => {
    const reserveStart = source.indexOf(
      "export async function reserveChatAllowance",
    );
    const reserveEnd = source.indexOf(
      "export async function completeChatAllowance",
      reserveStart + 1,
    );
    assert.ok(reserveStart >= 0 && reserveEnd > reserveStart);
    const reserveSource = source.slice(reserveStart, reserveEnd);

    assert.ok(
      reserveSource.includes("userPlanAdvisoryLockQuery(txn, params.userId)"),
    );
    assert.match(
      reserveSource,
      /SELECT id\s+FROM public\.workspace_items\s+WHERE id = \$\{params\.workspaceItemId\}::uuid\s+AND user_id = \$\{params\.userId\}\s+FOR UPDATE/,
    );
    assert.ok(
      reserveSource.includes(
        "WHERE existing.workspace_item_id = ${params.workspaceItemId}::uuid",
      ),
    );
    assert.ok(
      reserveSource.includes("AND existing.user_id = ${params.userId}"),
    );
    assert.ok(
      reserveSource.includes(
        "AND existing.request_id = ${params.requestId}::uuid",
      ),
    );
    assert.ok(
      reserveSource.includes("AND existing.status IN ('pending', 'complete')"),
    );
  });
});
