// Deterministic tests for the pure retrieval helpers used by chat.
// These do not call any AI provider or touch the database.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isBroadQuestion,
  sampleChunks,
  scoreChunks,
  selectRelevantChunks,
  selectRelevantChunksCoveringParts,
  splitQuestionParts,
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

describe("distinctive matches", () => {
  it("rejects a term that appears in every chunk", () => {
    const chunks = makeChunks([
      "alpha one",
      "alpha two",
      "alpha three",
      "alpha four",
    ]);

    const selection = selectRelevantChunks(chunks, "alpha", 3);

    assert.equal(selection.matched, false);
    // alpha has document frequency 4 of 4, so no chunk is distinctive.
    for (const entry of scoreChunks(chunks, "alpha")) {
      assert.equal(entry.hasDistinctiveMatch, false);
    }
    assert.deepEqual(
      selectionIndexes(selection.chunks),
      selectionIndexes(sampleChunks(chunks, 3)),
    );
  });

  it("accepts a term that appears in only one chunk", () => {
    const chunks = makeChunks([
      "Churn rose sharply in the second quarter.",
      "The weather was pleasant.",
      "Pricing was postponed.",
    ]);

    const selection = selectRelevantChunks(chunks, "churn", 3);

    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0]);
  });

  it("rejects two terms that both appear in every chunk", () => {
    // Each chunk has both tokens, but none contains the literal phrase
    // "alpha beta", so only ubiquitous-token matching can apply.
    const chunks = makeChunks([
      "alpha red beta",
      "beta red alpha",
      "alpha green beta",
    ]);

    const selection = selectRelevantChunks(chunks, "alpha beta", 3);

    assert.equal(selection.matched, false);
    assert.deepEqual(
      selectionIndexes(selection.chunks),
      selectionIndexes(sampleChunks(chunks, 3)),
    );
  });

  it("accepts a ubiquitous-token question when the literal phrase appears", () => {
    const chunks = makeChunks([
      "exact phrase here",
      "exact middle phrase",
      "phrase exact reversed",
    ]);

    // Both tokens appear in all three chunks, so only the exact-phrase bonus
    // can make a chunk distinctive.
    const scores = scoreChunks(chunks, "exact phrase");
    assert.deepEqual(
      scores.map((entry) => entry.hasDistinctiveMatch),
      [true, false, false],
    );

    const selection = selectRelevantChunks(chunks, "exact phrase", 3);
    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0]);
  });
});

describe("multi-part question coverage", () => {
  const twoPartChunks = () =>
    makeChunks([
      "Pricing was discussed first.",
      "Pricing and refund questions came up.",
      "Pricing was mentioned again.",
      "The refund process takes a week.",
      "Refunds are handled by support.",
    ]);

  it("includes evidence from both parts of a two-part question", () => {
    const chunks = twoPartChunks();
    const question = "What is the pricing and what is the refund?";

    // The single-query path ranks the pricing chunks first and drops the
    // refund-specific chunks, which is the coverage gap this helper closes.
    assert.deepEqual(
      selectionIndexes(selectRelevantChunks(chunks, question, 3).chunks),
      [0, 1, 2],
    );

    const selection = selectRelevantChunksCoveringParts(chunks, question, 3);
    const indexes = selectionIndexes(selection.chunks);

    assert.equal(selection.matched, true);
    assert.ok(indexes.length <= 3);
    assert.ok(
      indexes.some((index) => index <= 2),
      `expected pricing evidence, got ${indexes.join(",")}`,
    );
    assert.ok(
      indexes.some((index) => index >= 3),
      `expected refund-specific evidence, got ${indexes.join(",")}`,
    );
  });

  it("matches selectRelevantChunks exactly for a single-part question", () => {
    const chunks = twoPartChunks();
    const question = "What did they say about pricing?";

    assert.deepEqual(
      selectionIndexes(
        selectRelevantChunksCoveringParts(chunks, question, 3).chunks,
      ),
      selectionIndexes(selectRelevantChunks(chunks, question, 3).chunks),
    );
    assert.equal(
      selectRelevantChunksCoveringParts(chunks, question, 3).matched,
      selectRelevantChunks(chunks, question, 3).matched,
    );
  });

  it("never duplicates chunks or exceeds the chunk limit", () => {
    const chunks = makeChunks([
      "Costs and risks were both reviewed.",
      "The costs were high.",
      "The risks were low.",
    ]);

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "What are the costs; what are the risks",
      3,
    );
    const indexes = selectionIndexes(selection.chunks);
    const unique = new Set(indexes);

    assert.equal(selection.matched, true);
    assert.equal(unique.size, indexes.length);
    assert.ok(indexes.length <= 3);
  });

  it("keeps Step 8 protection when one part only matches ubiquitous terms", () => {
    const chunks = makeChunks(["churn alpha", "alpha beta", "alpha gamma"]);

    // "churn" is distinctive to chunk 0; "alpha" appears in every chunk and
    // must not contribute a false match.
    assert.equal(
      selectRelevantChunks(chunks, "what about alpha", 3).matched,
      false,
    );

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "What about churn and what about alpha?",
      3,
    );

    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0]);
  });

  it("keeps compounds intact but splits semicolon questions", () => {
    const chunks = makeChunks([
      "The costs were high.",
      "The risks were low.",
      "An unrelated note.",
    ]);

    assert.equal(splitQuestionParts("research and development").length, 1);
    assert.deepEqual(
      splitQuestionParts("what are the costs; what are the risks"),
      ["what are the costs", "what are the risks"],
    );

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "what are the costs; what are the risks",
      3,
    );

    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0, 1]);
  });

  it("splits three semicolon-separated parts", () => {
    assert.deepEqual(
      splitQuestionParts(
        "what are the costs; what are the risks; what is the timeline",
      ),
      [
        "what are the costs",
        "what are the risks",
        "what is the timeline",
      ],
    );
  });

  it("splits three and-separated parts when each side has a question word", () => {
    assert.deepEqual(
      splitQuestionParts(
        "What are the costs and what are the risks and what is the timeline?",
      ),
      [
        "What are the costs",
        "what are the risks",
        "what is the timeline?",
      ],
    );
  });

  it("caps at three parts and keeps trailing text in the final part", () => {
    const parts = splitQuestionParts(
      "What are the costs; what are the risks; what is the timeline; what is the owner?",
    );

    assert.equal(parts.length, 3);
    assert.deepEqual(parts.slice(0, 2), [
      "What are the costs",
      "what are the risks",
    ]);
    assert.ok(parts[2].includes("timeline"));
    assert.ok(parts[2].includes("owner"));
  });

  it("reports covered and no-lexical-match parts", () => {
    const chunks = makeChunks([
      "The costs were high.",
      "An unrelated note.",
      "Another unrelated note.",
    ]);

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "What are the costs and what about zorblatt?",
      3,
    );

    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0]);
    assert.deepEqual(
      selection.parts?.map((part) => part.status),
      ["covered", "no-lexical-match"],
    );
  });

  it("attaches all-unmatched coverage to the sampled fallback", () => {
    const chunks = makeChunks([
      "The costs were high.",
      "The risks were low.",
      "An unrelated note.",
    ]);

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "What about zorblatt and what about flimshaw?",
      3,
    );

    assert.equal(selection.matched, false);
    assert.deepEqual(
      selectionIndexes(selection.chunks),
      selectionIndexes(sampleChunks(chunks, 3)),
    );
    assert.deepEqual(
      selection.parts?.map((part) => part.status),
      ["no-lexical-match", "no-lexical-match"],
    );
  });

  it("covers three supported parts without exceeding the limit", () => {
    const chunks = makeChunks([
      "The costs were high.",
      "The risks were low.",
      "The timeline is short.",
      "An unrelated note.",
    ]);

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "What are the costs; what are the risks; what is the timeline?",
      3,
    );

    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0, 1, 2]);
    assert.deepEqual(
      selection.parts?.map((part) => part.status),
      ["covered", "covered", "covered"],
    );
  });

  it("counts shared evidence as covering both parts", () => {
    const chunks = makeChunks([
      "The costs and risks were both high.",
      "An unrelated note.",
    ]);

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "What are the costs; what are the risks?",
      3,
    );

    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0]);
    assert.deepEqual(
      selection.parts?.map((part) => part.status),
      ["covered", "covered"],
    );
  });

  it("marks a distinctive part as not-selected when the budget is full", () => {
    const chunks = makeChunks([
      "The costs were high.",
      "The risks were low.",
      "The timeline is short.",
    ]);

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "What are the costs; what are the risks; what is the timeline?",
      2,
    );

    assert.equal(selection.matched, true);
    assert.deepEqual(selectionIndexes(selection.chunks), [0, 1]);
    assert.deepEqual(
      selection.parts?.map((part) => part.status),
      ["covered", "covered", "not-selected"],
    );
  });

  it("marks a ubiquitous-only part as no-lexical-match", () => {
    const chunks = makeChunks(["churn alpha", "alpha beta", "alpha gamma"]);

    const selection = selectRelevantChunksCoveringParts(
      chunks,
      "What about churn and what about alpha?",
      3,
    );

    assert.equal(selection.matched, true);
    assert.deepEqual(
      selection.parts?.map((part) => part.status),
      ["covered", "no-lexical-match"],
    );
  });
});
