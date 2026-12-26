// Deterministic tests for the pure chat request-idempotency helpers. No
// provider, database or Clerk runtime is involved: every input is plain data.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CHAT_LIMIT_REACHED_MESSAGE,
  classifyChatCompletion,
  classifyChatRequest,
  finishSuggestedRequest,
  isValidChatRequestId,
  normalizeChatQuestion,
  resolveChatFailureMessage,
  resolveChatRequestId,
  resolveSuggestedRequestId,
  shouldClearSuggestedRequestId,
  tryBeginSuggestedRequest,
  type ChatRequestRow,
} from "../lib/chat-request";

/** Fixed clock base; tests never read the wall clock. */
const NOW_MS = 1_700_000_000_000;

/** Fixed pending reservation lifetime used by the classification fixtures. */
const STALE_AFTER_MS = 180_000;

/** Repository-format UUIDs (version 1-5, RFC 4122 variant). */
const REQUEST_A = "3f2a8c1e-4b6d-4e2f-9a7c-1d2e3f4a5b6c";
const REQUEST_B = "7c9e1a2b-5d4f-4a3b-8c2d-6e7f8a9b0c1d";

const QUESTION = "What did they say about pricing?";

function row(
  role: ChatRequestRow["role"],
  content: string,
  status: ChatRequestRow["status"],
  requestId: string | null = REQUEST_A,
): ChatRequestRow {
  return { requestId, role, content, status };
}

function completedPair(requestId: string = REQUEST_A): ChatRequestRow[] {
  return [
    row("user", QUESTION, "complete", requestId),
    row("assistant", "They said pricing is still open.", "complete", requestId),
  ];
}

describe("question normalization", () => {
  it("trims surrounding whitespace only", () => {
    assert.equal(normalizeChatQuestion("  hello world \n"), "hello world");
  });

  it("does not rewrite internal whitespace or content", () => {
    assert.equal(
      normalizeChatQuestion("  Why  is   THIS?\t"),
      "Why  is   THIS?",
    );
  });

  it("leaves an already-trimmed question unchanged", () => {
    assert.equal(normalizeChatQuestion(QUESTION), QUESTION);
  });
});

describe("request id validation", () => {
  it("accepts repository-format UUIDs", () => {
    assert.equal(isValidChatRequestId(REQUEST_A), true);
    assert.equal(isValidChatRequestId(REQUEST_B), true);
  });

  it("rejects malformed and unsupported values", () => {
    assert.equal(isValidChatRequestId(""), false);
    assert.equal(isValidChatRequestId("not-a-uuid"), false);
    // Version 6 is outside the accepted 1-5 range.
    assert.equal(
      isValidChatRequestId("3f2a8c1e-4b6d-6e2f-9a7c-1d2e3f4a5b6c"),
      false,
    );
    // Variant nibble outside [89ab].
    assert.equal(
      isValidChatRequestId("3f2a8c1e-4b6d-4e2f-1a7c-1d2e3f4a5b6c"),
      false,
    );
    assert.equal(isValidChatRequestId(null), false);
    assert.equal(isValidChatRequestId(undefined), false);
    assert.equal(isValidChatRequestId(123), false);
    assert.equal(isValidChatRequestId({}), false);
  });
});

describe("request classification", () => {
  it("reserves when nothing matches and nothing is pending", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [],
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "reserve");
  });

  it("replays a completed pair for the same trimmed question", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: `  ${QUESTION}  `,
      rows: completedPair(),
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "replay");
  });

  it("reports a conflict when the request id carries different content", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [row("user", "A different question", "complete")],
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "request-conflict");
  });

  it("reports in-progress for a matching pending user row", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [row("user", QUESTION, "pending")],
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "in-progress");
  });

  it("keeps a matching pending reservation in-progress before the threshold", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [row("user", QUESTION, "pending")],
      pending: {
        requestId: REQUEST_A,
        content: QUESTION,
        createdAtMs: NOW_MS - (STALE_AFTER_MS - 1),
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "in-progress");
  });

  it("classifies a matching pending reservation at the threshold as stale", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [row("user", QUESTION, "pending")],
      pending: {
        requestId: REQUEST_A,
        content: QUESTION,
        createdAtMs: NOW_MS - STALE_AFTER_MS,
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "stale-retry");
  });

  it("classifies an older matching pending reservation as stale", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [row("user", QUESTION, "pending")],
      pending: {
        requestId: REQUEST_A,
        content: QUESTION,
        createdAtMs: NOW_MS - (STALE_AFTER_MS + 1),
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "stale-retry");
  });

  it("reports a conflict for a stale reservation with different content", () => {
    const differentQuestion = "A different question";
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [row("user", differentQuestion, "pending")],
      pending: {
        requestId: REQUEST_A,
        content: differentQuestion,
        createdAtMs: NOW_MS - STALE_AFTER_MS,
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "request-conflict");
  });

  it("reports an incomplete turn when the assistant row is missing", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [row("user", QUESTION, "complete")],
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "incomplete-turn");
  });

  it("reports an incomplete turn for duplicate persisted user rows", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [
        row("user", QUESTION, "complete"),
        row("user", QUESTION, "complete"),
      ],
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "incomplete-turn");
  });

  it("reports an incomplete turn for duplicate assistant rows", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [
        ...completedPair(),
        row("assistant", "A second answer", "complete"),
      ],
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "incomplete-turn");
  });

  it("reports an incomplete turn when an assistant row has no user row", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [row("assistant", "An orphaned answer", "complete")],
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "incomplete-turn");
  });

  it("never replays a fresh pending turn with a different request id", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [],
      pending: {
        requestId: REQUEST_B,
        content: QUESTION,
        createdAtMs: NOW_MS - 1_000,
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "in-progress");
  });

  it("classifies a non-stale pending turn as in-progress", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_B,
      question: QUESTION,
      rows: [],
      pending: {
        requestId: REQUEST_B,
        content: QUESTION,
        createdAtMs: NOW_MS - (STALE_AFTER_MS - 1),
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "in-progress");
  });

  it("classifies a pending turn exactly at the threshold as stale", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_B,
      question: QUESTION,
      rows: [],
      pending: {
        requestId: REQUEST_B,
        content: QUESTION,
        createdAtMs: NOW_MS - STALE_AFTER_MS,
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "stale-retry");
  });

  it("classifies an older pending turn as stale", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_B,
      question: QUESTION,
      rows: [],
      pending: {
        requestId: REQUEST_B,
        content: QUESTION,
        createdAtMs: NOW_MS - (STALE_AFTER_MS + 1),
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "stale-retry");
  });

  it("reports a conflict when the pending request id has different content", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [],
      pending: {
        requestId: REQUEST_A,
        content: "A different question",
        createdAtMs: NOW_MS - 1_000,
      },
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "request-conflict");
  });

  it("ignores persisted rows that belong to another request id", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: completedPair(REQUEST_B),
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "reserve");
  });

  it("does not treat another request's duplicate rows as a conflict", () => {
    const result = classifyChatRequest({
      requestId: REQUEST_A,
      question: QUESTION,
      rows: [
        row("user", "A different question", "complete", REQUEST_B),
        row("assistant", "A different answer", "complete", REQUEST_B),
      ],
      pending: null,
      nowMs: NOW_MS,
      staleAfterMs: STALE_AFTER_MS,
    });

    assert.equal(result, "reserve");
  });
});

describe("completion classification", () => {
  const complete = {
    persistenceFailed: false,
    reservationCompleted: true,
    assistantPersisted: true,
    allowanceCompleted: true,
  };

  it("reports complete when reservation, assistant and allowance all persisted", () => {
    assert.equal(classifyChatCompletion(complete), "complete");
  });

  it("reports expired when the reservation could not be completed", () => {
    assert.equal(
      classifyChatCompletion({
        ...complete,
        reservationCompleted: false,
        assistantPersisted: false,
        allowanceCompleted: false,
      }),
      "expired",
    );
  });

  it("gives persistence failure precedence over expiration", () => {
    assert.equal(
      classifyChatCompletion({
        ...complete,
        persistenceFailed: true,
        reservationCompleted: false,
        assistantPersisted: false,
        allowanceCompleted: false,
      }),
      "persistence-failed",
    );
  });

  it("reports persistence failure when the assistant did not persist", () => {
    assert.equal(
      classifyChatCompletion({
        ...complete,
        assistantPersisted: false,
      }),
      "persistence-failed",
    );
  });

  it("reports persistence failure when only the allowance failed to complete", () => {
    assert.equal(
      classifyChatCompletion({
        ...complete,
        allowanceCompleted: false,
      }),
      "persistence-failed",
    );
  });

  it("treats an expired reservation as expired when persistence succeeded", () => {
    assert.equal(
      classifyChatCompletion({
        ...complete,
        reservationCompleted: false,
      }),
      "expired",
    );
  });
});

describe("request id lifecycle", () => {
  it("reuses the previous id for the same workspace and question", () => {
    const state = resolveChatRequestId({
      previous: {
        workspaceItemId: "workspace-1",
        question: QUESTION,
        requestId: REQUEST_A,
      },
      workspaceItemId: "workspace-1",
      question: QUESTION,
      newRequestId: REQUEST_B,
    });

    assert.deepEqual(state, {
      workspaceItemId: "workspace-1",
      question: QUESTION,
      requestId: REQUEST_A,
    });
  });

  it("reuses the previous id when only surrounding whitespace differs", () => {
    const state = resolveChatRequestId({
      previous: {
        workspaceItemId: "workspace-1",
        question: QUESTION,
        requestId: REQUEST_A,
      },
      workspaceItemId: "workspace-1",
      question: `  ${QUESTION}\n`,
      newRequestId: REQUEST_B,
    });

    assert.deepEqual(state, {
      workspaceItemId: "workspace-1",
      question: QUESTION,
      requestId: REQUEST_A,
    });
  });

  it("uses the new id for a different question", () => {
    const state = resolveChatRequestId({
      previous: {
        workspaceItemId: "workspace-1",
        question: QUESTION,
        requestId: REQUEST_A,
      },
      workspaceItemId: "workspace-1",
      question: "A new question",
      newRequestId: REQUEST_B,
    });

    assert.deepEqual(state, {
      workspaceItemId: "workspace-1",
      question: "A new question",
      requestId: REQUEST_B,
    });
  });

  it("uses the new id for a different workspace", () => {
    const state = resolveChatRequestId({
      previous: {
        workspaceItemId: "workspace-1",
        question: QUESTION,
        requestId: REQUEST_A,
      },
      workspaceItemId: "workspace-2",
      question: QUESTION,
      newRequestId: REQUEST_B,
    });

    assert.deepEqual(state, {
      workspaceItemId: "workspace-2",
      question: QUESTION,
      requestId: REQUEST_B,
    });
  });

  it("uses the new id when nothing reusable exists", () => {
    const state = resolveChatRequestId({
      previous: null,
      workspaceItemId: "workspace-1",
      question: QUESTION,
      newRequestId: REQUEST_B,
    });

    assert.deepEqual(state, {
      workspaceItemId: "workspace-1",
      question: QUESTION,
      requestId: REQUEST_B,
    });
  });
});

describe("allowance limit failure mapping", () => {
  it("maps the limit-reached reason to the exact required message", () => {
    assert.equal(CHAT_LIMIT_REACHED_MESSAGE, "Free question limit has reached");
    assert.equal(
      resolveChatFailureMessage({
        message: "You have reached the AI answer limit for this video.",
        reason: "limit-reached",
      }),
      "Free question limit has reached",
    );
  });

  it("preserves every other server failure message unchanged", () => {
    assert.equal(
      resolveChatFailureMessage({
        message: "Please wait for the previous answer before asking again.",
        reason: "in-progress",
      }),
      "Please wait for the previous answer before asking again.",
    );
    assert.equal(
      resolveChatFailureMessage({
        message: "Failed to generate an answer. Please try again.",
      }),
      "Failed to generate an answer. Please try again.",
    );
  });
});

describe("suggested-answer request ids and duplicate prevention", () => {
  const SECOND_QUESTION = "What are the key takeaways?";

  it("uses a new id for a different suggestion", () => {
    const pending = {
      [QUESTION]: {
        workspaceItemId: "workspace-1",
        question: QUESTION,
        requestId: REQUEST_A,
      },
    };

    const state = resolveSuggestedRequestId({
      pendingByQuestion: pending,
      workspaceItemId: "workspace-1",
      question: SECOND_QUESTION,
      newRequestId: REQUEST_B,
    });

    assert.equal(state.requestId, REQUEST_B);
    assert.equal(state.question, SECOND_QUESTION);
  });

  it("reuses the pending id when retrying the same suggestion", () => {
    const pending = {
      [QUESTION]: {
        workspaceItemId: "workspace-1",
        question: QUESTION,
        requestId: REQUEST_A,
      },
    };

    const state = resolveSuggestedRequestId({
      pendingByQuestion: pending,
      workspaceItemId: "workspace-1",
      question: `  ${QUESTION}  `,
      newRequestId: REQUEST_B,
    });

    assert.equal(state.requestId, REQUEST_A);
    assert.equal(state.question, QUESTION);
  });

  it("uses a new id for a genuinely new suggestion submission", () => {
    const state = resolveSuggestedRequestId({
      pendingByQuestion: {},
      workspaceItemId: "workspace-1",
      question: QUESTION,
      newRequestId: REQUEST_B,
    });

    assert.equal(state.requestId, REQUEST_B);
  });

  it("blocks rapid duplicate submissions until the request settles", () => {
    const inFlight = new Set<string>();

    assert.equal(tryBeginSuggestedRequest(inFlight, QUESTION), true);
    assert.equal(tryBeginSuggestedRequest(inFlight, ` ${QUESTION} `), false);

    finishSuggestedRequest(inFlight, QUESTION);

    assert.equal(tryBeginSuggestedRequest(inFlight, QUESTION), true);
  });

  it("tracks in-flight suggestions independently", () => {
    const inFlight = new Set<string>();

    assert.equal(tryBeginSuggestedRequest(inFlight, QUESTION), true);
    assert.equal(tryBeginSuggestedRequest(inFlight, SECOND_QUESTION), true);
    assert.equal(tryBeginSuggestedRequest(inFlight, QUESTION), false);
  });
});

describe("suggested-answer retry state", () => {
  it("clears the pending request id only for a terminal request conflict", () => {
    assert.equal(
      shouldClearSuggestedRequestId({
        success: false,
        reason: "request-conflict",
      }),
      true,
    );
  });

  it("retains the pending request id for transient, limit, and in-progress outcomes", () => {
    for (const result of [
      { success: false, message: "Please wait.", reason: "in-progress" },
      { success: false, message: "Limit reached.", reason: "limit-reached" },
      { success: false, message: "Failed to generate an answer." },
      { success: true, answer: "Stored answer." },
    ]) {
      assert.equal(shouldClearSuggestedRequestId(result), false);
    }
  });
});
