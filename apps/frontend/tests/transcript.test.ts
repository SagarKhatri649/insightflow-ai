// Deterministic tests for the pure retrieval helpers used by chat.
// These do not call any AI provider or touch the database.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isBroadQuestion,
  sampleChunks,
  scoreChunks,
  selectRelevantChunks,
  type TranscriptChunk,
} from "../lib/transcript";

/** Builds ordered chunks with consistent, non-overlapping offsets. */
function makeChunks(texts: string[]): TranscriptChunk[] {
  let offset = 0;
  return texts.map((text, index) => {
    const start = offset;
    offset += text.length + 1;
    return { index, start, end: start + text.length, text };
  });
}

function selectionIndexes(chunks: TranscriptChunk[]): number[] {
  return chunks.map((chunk) => chunk.index);
}

describe("specific retrieval", () => {
  it("returns the chunk that contains the question's distinctive term", () => {
    const chunks = makeChunks([
      "We talked about churn rising in the second quarter.",
      "The weather was pleasant and the coffee was good.",
      "Pricing experiments were postponed until next year.",
    ]);

    const selection = selectRelevantChunks(
      chunks,
      "What did they say about churn?",
      3,
    );

    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0]);
  });
});

describe("normalization and stemming", () => {
  it("matches a plural question term against a singular transcript term", () => {
    const chunks = makeChunks(["The cost was higher than expected."]);
    const [entry] = scoreChunks(chunks, "What did the costs include?");

    assert.ok(entry.score > 0);
  });

  it("matches an -ing transcript form against the base verb in the question", () => {
    const chunks = makeChunks(["They were running late."]);
    const [entry] = scoreChunks(chunks, "Why was the run delayed?");

    assert.ok(entry.score > 0);
  });
});

describe("token matching versus substring matching", () => {
  it("does not match 'ai' inside the word 'said'", () => {
    const chunks = makeChunks([
      "She said hello to everyone.",
      "AI is changing the world.",
    ]);
    const scores = scoreChunks(chunks, "ai");

    assert.equal(scores[0].score, 0);
    assert.ok(scores[1].score > 0);
  });
});

describe("missing evidence", () => {
  it("reports no match and falls back to evenly sampled chunks", () => {
    const chunks = makeChunks([
      "We discussed churn and onboarding.",
      "The weather was sunny.",
      "Pricing was postponed.",
      "The team hired two engineers.",
    ]);

    const selection = selectRelevantChunks(chunks, "What is the salary?", 3);

    assert.equal(selection.matched, false);
    assert.deepEqual(
      selectionIndexes(selection.chunks),
      selectionIndexes(sampleChunks(chunks, 3)),
    );
  });
});

describe("follow-up retrieval mechanics", () => {
  it("needs the prior question to reach the referenced topic", () => {
    const chunks = makeChunks([
      "We covered churn and onboarding friction first.",
      "Unrelated weather chat.",
      "An unrelated pricing note.",
    ]);

    const currentOnly = selectRelevantChunks(
      chunks,
      "What about the second one?",
      3,
    );
    assert.equal(currentOnly.matched, false);

    const withPrevious = selectRelevantChunks(
      chunks,
      "We covered churn and onboarding friction first. What about the second one?",
      3,
    );
    assert.equal(withPrevious.matched, true);
    assert.deepEqual(selectionIndexes(withPrevious.chunks), [0]);
  });
});

describe("broad-question detection", () => {
  it("recognizes overview phrasings", () => {
    const broadQuestions = [
      "Summarize the main points",
      "give me a recap",
      "what is the gist",
      "walk me through this",
      "what should I know",
      "what's this video about",
      "main themes",
    ];

    for (const question of broadQuestions) {
      assert.equal(isBroadQuestion(question), true, question);
    }
  });

  it("leaves specific questions alone", () => {
    const specificQuestions = [
      "What is the price?",
      "Who is the CEO?",
      "How much did it cost?",
    ];

    for (const question of specificQuestions) {
      assert.equal(isBroadQuestion(question), false, question);
    }
  });
});

describe("inverse-chunk-frequency and phrase weighting", () => {
  it("weights a distinctive term above one common to every chunk", () => {
    const chunks = makeChunks(["alpha beta", "alpha gamma", "alpha delta"]);
    const scores = scoreChunks(chunks, "beta alpha");

    assert.ok(scores[0].score > scores[1].score);
    assert.equal(scores[1].score, scores[2].score);
    // alpha (df 3) weighs 1; beta (df 1) weighs 1 + ln(4 / 2).
    const difference = scores[0].score - scores[1].score;
    assert.ok(Math.abs(difference - (1 + Math.log(2))) < 1e-12);
  });

  it("adds the exact-phrase bonus only for literal multi-word matches", () => {
    const chunks = makeChunks(["exact phrase only", "exact something phrase"]);
    const scores = scoreChunks(chunks, "exact phrase");

    assert.ok(Math.abs(scores[0].score - scores[1].score - 4) < 1e-12);
  });

  it("does not grant the phrase bonus to single-word questions", () => {
    const chunks = makeChunks(["exact phrase only", "exact something phrase"]);
    const scores = scoreChunks(chunks, "phrase");

    assert.equal(scores[0].score, scores[1].score);
  });
});
