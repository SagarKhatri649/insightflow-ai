// Deterministic tests for chat completion validation. No provider call is
// made: completions are plain structural objects.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  IncompleteChatCompletionError,
  readChatCompletion,
  type ChatCompletionLike,
} from "../lib/chat-completion";

function completion(
  finish_reason: string | null,
  content?: string | null,
): ChatCompletionLike {
  return { choices: [{ finish_reason, message: { content } }] };
}

function assertIncomplete(run: () => unknown, expectedReason: string): void {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof IncompleteChatCompletionError);
    assert.equal(error.reason, expectedReason);
    assert.equal(
      error.message,
      `Chat completion did not finish normally: ${expectedReason}.`,
    );
    return true;
  });
}

describe("incomplete completions", () => {
  it("rejects a token-limit truncation", () => {
    assertIncomplete(
      () => readChatCompletion(completion("length", "partial answer")),
      'finish_reason was "length"',
    );
  });

  it("rejects a filtered or tool-driven completion", () => {
    for (const reason of [
      "content_filter",
      "tool_calls",
      "function_call",
      "unexpected_reason",
    ]) {
      assertIncomplete(
        () => readChatCompletion(completion(reason, "partial answer")),
        `finish_reason was "${reason}"`,
      );
    }
  });
});

describe("missing choices and reasons", () => {
  it("rejects a completion with no choices", () => {
    assertIncomplete(
      () => readChatCompletion({ choices: [] }),
      "no choices were returned",
    );
  });

  it("rejects a null finish reason", () => {
    assertIncomplete(
      () => readChatCompletion(completion(null, "text")),
      "finish_reason was missing",
    );
  });

  it("rejects a missing finish reason property", () => {
    const withoutReason = {
      choices: [{ message: { content: "text" } }],
    } as unknown as ChatCompletionLike;

    assertIncomplete(
      () => readChatCompletion(withoutReason),
      "finish_reason was missing",
    );
  });
});

describe("valid completions", () => {
  it("returns trimmed content when the model stopped normally", () => {
    const answer = readChatCompletion(completion("stop", "  hello world  "));

    assert.equal(answer, "hello world");
  });

  it("returns empty content unchanged so callers keep their empty check", () => {
    assert.equal(readChatCompletion(completion("stop", "")), "");
    assert.equal(readChatCompletion(completion("stop", "   ")), "");
    assert.equal(readChatCompletion(completion("stop", null)), "");
    assert.equal(
      readChatCompletion({ choices: [{ finish_reason: "stop" }] }),
      "",
    );
  });
});
