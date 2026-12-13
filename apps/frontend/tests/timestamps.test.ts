// Deterministic tests for the pure timestamp helpers used by the YouTube
// import pipeline and the video workspace. No provider, database or Clerk
// runtime is involved: every input is synthetic data.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_PROMPT_CHARS,
  MAX_TOPIC_TITLE_CHARS,
  MIN_TOPIC_SPACING_MS,
  buildTimestampSections,
  formatTimestamp,
  formatTimestampList,
  formatTimestampSections,
  hasUsableCueTiming,
  parseStoredTimestampTopics,
  parseStoredTranscriptCues,
  parseTimestampTopics,
  parseTranscriptCues,
  parseVerifiedTimestampTopics,
  sanitizeTopicTitle,
  type TimestampSection,
  type TranscriptCue,
} from "../lib/timestamps";

/** Builds a cue with a synthetic text long enough to stand on its own. */
function cue(
  startMs: number,
  text = `Topic at ${startMs} milliseconds`,
  durationMs: number | null = 2000,
): TranscriptCue {
  return { startMs, text, durationMs };
}

/** Builds sections directly so model-output parsing can be tested alone. */
function sectionsFromStarts(starts: number[]): TimestampSection[] {
  return starts.map((startMs, index) => ({
    index,
    startMs,
    cueIndex: index,
    text: `Section ${index} text`,
  }));
}

describe("cue parsing", () => {
  it("accepts valid structured cues and floors offsets", () => {
    const cues = parseTranscriptCues([
      { text: "  first  ", offset: 1500.9, duration: 1200.7, lang: "en" },
      { text: "second", offset: 0, duration: 800 },
    ]);

    assert.deepEqual(cues, [
      { text: "second", startMs: 0, durationMs: 800 },
      { text: "first", startMs: 1500, durationMs: 1200 },
    ]);
  });

  it("uses null when duration is missing or invalid", () => {
    const cues = parseTranscriptCues([
      { text: "no duration", offset: 0 },
      { text: "string duration", offset: 10, duration: "1200" },
      { text: "negative duration", offset: 20, duration: -5 },
    ]);

    assert.deepEqual(
      cues.map((item) => item.durationMs),
      [null, null, null],
    );
  });

  it("drops entries without usable text or offset", () => {
    const cues = parseTranscriptCues([
      { text: "", offset: 0 },
      { text: "   ", offset: 10 },
      { text: "missing offset" },
      { text: "negative offset", offset: -1 },
      { text: "string offset", offset: "1000" },
      { text: "null offset", offset: null },
      null,
      "not an object",
      { offset: 30 },
      { text: "kept", offset: 40 },
    ]);

    assert.deepEqual(cues, [{ text: "kept", startMs: 40, durationMs: null }]);
  });

  it("rejects non-array and malformed response bodies", () => {
    assert.deepEqual(parseTranscriptCues(null), []);
    assert.deepEqual(parseTranscriptCues(undefined), []);
    assert.deepEqual(parseTranscriptCues("plain text transcript"), []);
    assert.deepEqual(parseTranscriptCues({ content: [] }), []);
    assert.deepEqual(parseTranscriptCues(42), []);
    assert.deepEqual(parseTranscriptCues([]), []);
  });

  it("sorts cues by start offset", () => {
    const cues = parseTranscriptCues([
      { text: "third", offset: 20_000 },
      { text: "first", offset: 0 },
      { text: "second", offset: 10_000 },
    ]);

    assert.deepEqual(
      cues.map((item) => item.startMs),
      [0, 10_000, 20_000],
    );
  });
});

describe("cue usability", () => {
  it("requires at least three cues", () => {
    assert.equal(hasUsableCueTiming([]), false);
    assert.equal(hasUsableCueTiming([cue(0), cue(1000)]), false);
    assert.equal(hasUsableCueTiming([cue(0), cue(1000), cue(2000)]), true);
  });

  it("rejects cue sets where every offset is identical", () => {
    assert.equal(
      hasUsableCueTiming([cue(5000), cue(5000), cue(5000), cue(5000)]),
      false,
    );
  });
});

describe("section building", () => {
  it("keeps real start offsets and cue indexes after sorting", () => {
    const longText = "word ".repeat(80).trim();
    const cues = [
      cue(20_000, longText),
      cue(0, longText),
      cue(10_000, longText),
    ];
    const sections = buildTimestampSections(cues);

    assert.deepEqual(
      sections.map((section) => section.startMs),
      [0, 10_000, 20_000],
    );
    assert.deepEqual(
      sections.map((section) => section.cueIndex),
      [0, 1, 2],
    );
  });

  it("covers the whole cue list and bounds each section's text", () => {
    const cues = Array.from({ length: 24 }, (_, index) =>
      cue(index * 30_000, `section-marker-${index} ${"filler ".repeat(40)}`),
    );
    const sections = buildTimestampSections(cues);
    const joined = sections.map((section) => section.text).join(" ");

    assert.ok(sections.length > 1);
    assert.ok(sections.length <= 24);
    assert.ok(sections.every((section) => section.text.length <= 450));
    assert.ok(joined.includes("section-marker-0"));
    assert.ok(joined.includes("section-marker-23"));
  });

  it("bounds the prompt text size for long transcripts", () => {
    const cues = Array.from({ length: 80 }, (_, index) =>
      cue(index * 10_000, `chunk-${index} ${"word ".repeat(200)}`),
    );
    const sections = buildTimestampSections(cues);
    const prompt = formatTimestampSections(sections);

    assert.ok(prompt.length <= MAX_PROMPT_CHARS);
    assert.ok(prompt.startsWith("[0] 0:00"));
  });

  it("returns no sections for empty input", () => {
    assert.deepEqual(buildTimestampSections([]), []);
  });
});

describe("model output parsing", () => {
  it("derives times and cue indexes from sections, never from the model", () => {
    const sections = sectionsFromStarts([0, 210_000, 300_000]);
    const topics = parseTimestampTopics(
      JSON.stringify([
        { index: 0, title: "  Introduction  ", startMs: 999_999, cueIndex: 42 },
        { index: 1, title: "First major topic", startMs: 1 },
        { index: 2, title: "Key conclusion" },
      ]),
      sections,
    );

    assert.deepEqual(topics, [
      { title: "Introduction", startMs: 0, cueIndex: 0 },
      { title: "First major topic", startMs: 210_000, cueIndex: 1 },
      { title: "Key conclusion", startMs: 300_000, cueIndex: 2 },
    ]);
  });

  it("drops unknown, non-integer and duplicate section indexes", () => {
    const sections = sectionsFromStarts([0, 30_000, 60_000]);
    const topics = parseTimestampTopics(
      JSON.stringify([
        { index: 9, title: "unknown" },
        { index: "1", title: "string index" },
        { index: 1.5, title: "fractional index" },
        { index: 0, title: "first" },
        { index: 0, title: "second" },
        { index: 2, title: "third" },
      ]),
      sections,
    );

    assert.deepEqual(topics, [
      { title: "second", startMs: 0, cueIndex: 0 },
      { title: "third", startMs: 60_000, cueIndex: 2 },
    ]);
  });

  it("rejects malformed JSON and non-array output", () => {
    const sections = sectionsFromStarts([0, 30_000]);

    assert.deepEqual(parseTimestampTopics("not json", sections), []);
    assert.deepEqual(parseTimestampTopics("", sections), []);
    assert.deepEqual(parseTimestampTopics('{"index": 0}', sections), []);
    assert.deepEqual(parseTimestampTopics("[]", sections), []);
    assert.deepEqual(parseTimestampTopics("[1,2,3]", sections), []);
  });

  it("reads a JSON array wrapped in prose or a code fence", () => {
    const sections = sectionsFromStarts([0, 30_000]);
    const output =
      'Here are the topics:\n```json\n[{"index":0,"title":"One"},{"index":1,"title":"Two"}]\n```';

    assert.deepEqual(
      parseTimestampTopics(output, sections).map((topic) => topic.title),
      ["One", "Two"],
    );
  });

  it("requires at least two surviving topics", () => {
    const sections = sectionsFromStarts([0, 30_000, 60_000]);

    assert.deepEqual(
      parseTimestampTopics(
        JSON.stringify([{ index: 1, title: "Only one" }]),
        sections,
      ),
      [],
    );
  });

  it("removes duplicate starts and excessively close topics", () => {
    const sections = sectionsFromStarts([0, MIN_TOPIC_SPACING_MS - 1, 60_000]);
    const topics = parseTimestampTopics(
      JSON.stringify([
        { index: 0, title: "Start" },
        { index: 1, title: "Too close" },
        { index: 2, title: "Later" },
      ]),
      sections,
    );

    assert.deepEqual(topics, [
      { title: "Start", startMs: 0, cueIndex: 0 },
      { title: "Later", startMs: 60_000, cueIndex: 2 },
    ]);
  });

  it("caps the topic count while keeping spread across the list", () => {
    const starts = Array.from({ length: 20 }, (_, index) => index * 30_000);
    const sections = sectionsFromStarts(starts);
    const topics = parseTimestampTopics(
      JSON.stringify(
        sections.map((section) => ({
          index: section.index,
          title: `Topic ${section.index}`,
        })),
      ),
      sections,
    );

    assert.ok(topics.length <= 12);
    assert.equal(topics[0].startMs, 0);
    assert.equal(topics[topics.length - 1].startMs, starts[starts.length - 1]);
  });
});

describe("title sanitization", () => {
  it("trims, collapses whitespace and strips control characters", () => {
    assert.equal(
      sanitizeTopicTitle("  Hello\u0000\n\t  world  "),
      "Hello world",
    );
  });

  it("limits titles to the maximum length", () => {
    const title = sanitizeTopicTitle("word ".repeat(100));

    assert.ok(title.length <= MAX_TOPIC_TITLE_CHARS);
    assert.equal(title.endsWith(" "), false);
  });

  it("rejects non-string and empty titles", () => {
    assert.equal(sanitizeTopicTitle(null), "");
    assert.equal(sanitizeTopicTitle(42), "");
    assert.equal(sanitizeTopicTitle("   "), "");
  });
});

describe("stored JSONB parsing", () => {
  it("accepts valid stored topics", () => {
    const stored = [
      { title: "Later", startMs: 60_000, cueIndex: 3 },
      { title: "Start", startMs: 0, cueIndex: 0 },
    ];

    assert.deepEqual(parseStoredTimestampTopics(stored), [
      { title: "Start", startMs: 0, cueIndex: 0 },
      { title: "Later", startMs: 60_000, cueIndex: 3 },
    ]);
  });

  it("accepts a JSON string value", () => {
    const stored = JSON.stringify([
      { title: "One", startMs: 0, cueIndex: 0 },
      { title: "Two", startMs: 20_000, cueIndex: 1 },
    ]);

    assert.equal(parseStoredTimestampTopics(stored).length, 2);
  });

  it("degrades malformed values to unavailable", () => {
    assert.deepEqual(parseStoredTimestampTopics(null), []);
    assert.deepEqual(parseStoredTimestampTopics("not json"), []);
    assert.deepEqual(parseStoredTimestampTopics({ topics: [] }), []);
    assert.deepEqual(parseStoredTimestampTopics([1, "two", null]), []);
    assert.deepEqual(
      parseStoredTimestampTopics([
        { title: "", startMs: 0, cueIndex: 0 },
        { title: "bad start", startMs: -1, cueIndex: 1 },
        { title: "bad index", startMs: 0, cueIndex: -1 },
      ]),
      [],
    );
  });

  it("requires at least two valid topics", () => {
    assert.deepEqual(
      parseStoredTimestampTopics([
        { title: "Only one", startMs: 0, cueIndex: 0 },
      ]),
      [],
    );
  });
});

describe("stored cue parsing", () => {
  it("accepts the stored cue shape and preserves stored order", () => {
    const cues = parseStoredTranscriptCues([
      { text: "  second  ", startMs: 5_000, durationMs: 1_500 },
      { text: "first", startMs: 0, durationMs: null },
    ]);

    assert.deepEqual(cues, [
      { text: "second", startMs: 5_000, durationMs: 1_500 },
      { text: "first", startMs: 0, durationMs: null },
    ]);
  });

  it("accepts a JSON string and floors fractional values", () => {
    const cues = parseStoredTranscriptCues(
      JSON.stringify([{ text: "one", startMs: 1_000.9, durationMs: 2_000.8 }]),
    );

    assert.deepEqual(cues, [
      { text: "one", startMs: 1_000, durationMs: 2_000 },
    ]);
  });

  it("drops malformed entries and invalid cue values", () => {
    const cues = parseStoredTranscriptCues([
      null,
      "not an object",
      7,
      [],
      { text: "", startMs: 0 },
      { text: "   ", startMs: 1 },
      { text: "missing start" },
      { text: "negative", startMs: -1 },
      { text: "string start", startMs: "10" },
      { text: "null start", startMs: null },
      { text: "NaN start", startMs: Number.NaN },
      { text: "kept", startMs: 0, durationMs: -5 },
    ]);

    assert.deepEqual(cues, [{ text: "kept", startMs: 0, durationMs: null }]);
  });

  it("degrades malformed JSONB values to no cues", () => {
    assert.deepEqual(parseStoredTranscriptCues(null), []);
    assert.deepEqual(parseStoredTranscriptCues("not json"), []);
    assert.deepEqual(parseStoredTranscriptCues({ cues: [] }), []);
    assert.deepEqual(parseStoredTranscriptCues([]), []);
  });
});

describe("topic provenance", () => {
  const cues: TranscriptCue[] = [
    { text: "intro", startMs: 0, durationMs: 1_000 },
    { text: "middle", startMs: 60_000, durationMs: 1_000 },
    { text: "end", startMs: 120_000, durationMs: 1_000 },
  ];

  it("keeps topics whose index and start match an existing cue", () => {
    const topics = parseVerifiedTimestampTopics(
      [
        { title: "End", startMs: 120_000, cueIndex: 2 },
        { title: "Start", startMs: 0, cueIndex: 0 },
        { title: "Middle", startMs: 60_000, cueIndex: 1 },
      ],
      cues,
    );

    assert.deepEqual(topics, [
      { title: "Start", startMs: 0, cueIndex: 0 },
      { title: "Middle", startMs: 60_000, cueIndex: 1 },
      { title: "End", startMs: 120_000, cueIndex: 2 },
    ]);
  });

  it("drops out-of-range and negative cue indexes", () => {
    const topics = parseVerifiedTimestampTopics(
      [
        { title: "Out of range", startMs: 60_000, cueIndex: 3 },
        { title: "Negative", startMs: 60_000, cueIndex: -1 },
        { title: "Start", startMs: 0, cueIndex: 0 },
        { title: "End", startMs: 120_000, cueIndex: 2 },
      ],
      cues,
    );

    assert.deepEqual(topics, [
      { title: "Start", startMs: 0, cueIndex: 0 },
      { title: "End", startMs: 120_000, cueIndex: 2 },
    ]);
  });

  it("drops topics whose start does not match the referenced cue", () => {
    const topics = parseVerifiedTimestampTopics(
      [
        { title: "Too high", startMs: 99_999, cueIndex: 1 },
        { title: "Too low", startMs: 0, cueIndex: 1 },
        { title: "Start", startMs: 0, cueIndex: 0 },
        { title: "End", startMs: 120_000, cueIndex: 2 },
      ],
      cues,
    );

    assert.deepEqual(topics, [
      { title: "Start", startMs: 0, cueIndex: 0 },
      { title: "End", startMs: 120_000, cueIndex: 2 },
    ]);
  });

  it("returns no topics when fewer than two survive provenance checks", () => {
    assert.deepEqual(
      parseVerifiedTimestampTopics(
        [
          { title: "Mismatch", startMs: 1, cueIndex: 1 },
          { title: "Start", startMs: 0, cueIndex: 0 },
        ],
        cues,
      ),
      [],
    );

    assert.deepEqual(parseVerifiedTimestampTopics([], cues), []);
    assert.deepEqual(
      parseVerifiedTimestampTopics(
        [
          { title: "Start", startMs: 0, cueIndex: 0 },
          { title: "End", startMs: 120_000, cueIndex: 2 },
        ],
        [],
      ),
      [],
    );
  });

  it("applies spacing and the maximum count after filtering", () => {
    const closeCues: TranscriptCue[] = [
      { text: "start", startMs: 0, durationMs: null },
      { text: "too close", startMs: 10_000, durationMs: null },
      { text: "later", startMs: 60_000, durationMs: null },
    ];

    assert.deepEqual(
      parseVerifiedTimestampTopics(
        [
          { title: "Start", startMs: 0, cueIndex: 0 },
          { title: "Too close", startMs: 10_000, cueIndex: 1 },
          { title: "Later", startMs: 60_000, cueIndex: 2 },
        ],
        closeCues,
      ),
      [
        { title: "Start", startMs: 0, cueIndex: 0 },
        { title: "Later", startMs: 60_000, cueIndex: 2 },
      ],
    );

    const longCues = Array.from({ length: 20 }, (_, index) => ({
      text: `cue-${index}`,
      startMs: index * 30_000,
      durationMs: null,
    }));
    const longTopics = parseVerifiedTimestampTopics(
      longCues.map((cue, index) => ({
        title: `Topic ${index}`,
        startMs: cue.startMs,
        cueIndex: index,
      })),
      longCues,
    );

    assert.ok(longTopics.length <= 12);
    assert.equal(longTopics[0].startMs, 0);
    assert.ok(longCues.some((cue) => cue.startMs === longTopics[0].startMs));
  });

  it("degrades malformed stored topic JSONB to no topics", () => {
    assert.deepEqual(parseVerifiedTimestampTopics("not json", cues), []);
    assert.deepEqual(parseVerifiedTimestampTopics({ topics: [] }, cues), []);
    assert.deepEqual(parseVerifiedTimestampTopics([1, "two", null], cues), []);
  });
});

describe("time formatting", () => {
  it("formats minute-scale and hour-scale times", () => {
    assert.equal(formatTimestamp(0), "0:00");
    assert.equal(formatTimestamp(3_000), "0:03");
    assert.equal(formatTimestamp(211_000), "3:31");
    assert.equal(formatTimestamp(3_599_000), "59:59");
    assert.equal(formatTimestamp(3_600_000), "1:00:00");
    assert.equal(formatTimestamp(3_723_000), "1:02:03");
    assert.equal(formatTimestamp(36_000_000), "10:00:00");
  });

  it("clamps invalid values to zero", () => {
    assert.equal(formatTimestamp(-5), "0:00");
    assert.equal(formatTimestamp(Number.NaN), "0:00");
    assert.equal(formatTimestamp(Number.POSITIVE_INFINITY), "0:00");
  });

  it("formats the clipboard list in chronological order", () => {
    const topics = [
      { title: "Introduction", startMs: 0, cueIndex: 0 },
      { title: "Conclusion", startMs: 627_000, cueIndex: 4 },
    ];

    assert.equal(
      formatTimestampList(topics),
      "0:00 — Introduction\n10:27 — Conclusion",
    );
  });
});
