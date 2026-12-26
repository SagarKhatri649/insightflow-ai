// Deterministic tests for the allowance-controlled chat answer orchestration.
// Ledger, provider and transaction effects are injected fakes; no Clerk, Neon
// or external provider is involved.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifySuggestedAllowanceReservation,
  runChatAllowanceAnswer,
  type ChatAllowanceReserveOutcome,
} from "../lib/chat-allowance-flow";
import {
  completeChatTurnAllowanceQuery,
  completeSuggestedAllowanceQuery,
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
  };

  it("maps a fresh reservation to its reservation ID", () => {
    assert.deepEqual(
      classifySuggestedAllowanceReservation({
        status: "reserved",
        reservation: { id: ids.reservationId },
      }),
      { status: "reserved", reservationId: ids.reservationId },
    );
  });

  it("rejects a completed replay without generating another answer", async () => {
    const decision = classifySuggestedAllowanceReservation({
      status: "replay",
      reservation: { status: "complete" },
    });
    assert.deepEqual(decision, { status: "request-conflict" });
    if (decision.status !== "request-conflict") {
      throw new Error("Expected the completed replay to be rejected");
    }

    const calls: string[] = [];
    const outcome = await runChatAllowanceAnswer({
      reserveAllowance: async () => ({ status: decision.status }),
      generateAnswer: async () => {
        calls.push("generate");
        return "should not be generated";
      },
      completeAnswer: async () => {
        calls.push("complete");
        return { counted: true };
      },
      releaseAttempt: async () => {
        calls.push("release");
      },
    });

    assert.deepEqual(outcome, { status: "request-conflict" });
    assert.deepEqual(calls, ["release"]);
  });

  it("treats a pending replay as in progress and a failed reservation as limit or unavailable", () => {
    assert.deepEqual(
      classifySuggestedAllowanceReservation({
        status: "replay",
        reservation: { status: "pending" },
      }),
      { status: "in-progress" },
    );
    assert.deepEqual(
      classifySuggestedAllowanceReservation({
        status: "denied",
        reason: "limit_reached",
      }),
      { status: "limit-reached" },
    );
    assert.deepEqual(
      classifySuggestedAllowanceReservation({
        status: "denied",
        reason: "not_found",
      }),
      { status: "unavailable" },
    );
  });

  it("builds a fenced completion query for suggested reservations only", () => {
    let capturedSql = "";
    let capturedParams: unknown[] = [];

    const sentinel = { query: "sentinel" };
    const result = completeSuggestedAllowanceQuery((strings, ...params) => {
      capturedSql = strings.join("?");
      capturedParams = params;
      return sentinel;
    }, ids);

    assert.equal(result, sentinel);
    assert.match(capturedSql, /a\.kind = 'suggested'/);
    assert.match(capturedSql, /a\.chat_message_id IS NULL/);
    assert.match(capturedSql, /a\.status = 'pending'/);
    assert.match(capturedSql, /a\.id = \?::uuid/);
    assert.match(capturedSql, /a\.workspace_item_id = \?::uuid/);
    assert.match(capturedSql, /a\.request_id = \?::uuid/);
    assert.ok(capturedParams.includes(ids.reservationId));
    assert.ok(capturedParams.includes(ids.workspaceItemId));
    assert.ok(capturedParams.includes(ids.requestId));
    assert.ok(capturedParams.includes(ids.userId));
  });

  it("rejects malformed suggested completion identifiers before building SQL", () => {
    for (const params of [
      { ...ids, reservationId: "not-a-uuid" },
      { ...ids, workspaceItemId: "not-a-uuid" },
      { ...ids, requestId: "not-a-uuid" },
      { ...ids, userId: " " },
    ]) {
      assert.throws(
        () => completeSuggestedAllowanceQuery(() => "unreachable", params),
        TypeError,
      );
    }
  });
});
