// chat-completion.ts
// Pure, dependency-free validation for chat completions. Kept out of the
// server action so it can be tested without Clerk, database or provider
// configuration; the behaviour is identical to the previous inline guard.

/**
 * Minimal structural view of an OpenAI-style chat completion. The SDK's
 * concrete type is assignable to this, so callers do not need to convert.
 */
export type ChatCompletionLike = {
  choices: Array<{
    finish_reason: string | null;
    message?: { content?: string | null } | null;
  }>;
};

/**
 * Thrown when a chat completion is not safe to treat as a complete answer: a
 * missing choice, a missing finish reason, or any reason other than "stop"
 * (for example "length" when the token cap was hit, or "content_filter").
 */
export class IncompleteChatCompletionError extends Error {
  constructor(readonly reason: string) {
    super(`Chat completion did not finish normally: ${reason}.`);
    this.name = "IncompleteChatCompletionError";
  }
}

/**
 * Extracts trimmed content from a completion only when the model stopped
 * normally, so truncated or filtered output is never returned as an answer or
 * persisted. Empty content is still returned as an empty string; callers keep
 * their existing empty-result handling.
 */
export function readChatCompletion(completion: ChatCompletionLike): string {
  const choice = completion.choices[0];

  if (!choice) {
    throw new IncompleteChatCompletionError("no choices were returned");
  }

  if (choice.finish_reason !== "stop") {
    throw new IncompleteChatCompletionError(
      choice.finish_reason
        ? `finish_reason was "${choice.finish_reason}"`
        : "finish_reason was missing",
    );
  }

  return choice.message?.content?.trim() ?? "";
}
