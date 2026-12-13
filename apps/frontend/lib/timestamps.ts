// timestamps.ts
// Pure helpers for YouTube transcript cue timing and generated topic
// timestamps. No I/O, no provider SDKs and no database access: every function
// here is deterministic so it can be tested without network or credentials.
//
// All times are integer milliseconds, matching the Supadata transcript API.

export type TranscriptCue = {
  /** Cue text exactly as supplied by the transcript provider. */
  text: string;
  /** Start offset from the beginning of the video, in milliseconds. */
  startMs: number;
  /** Cue duration in milliseconds when the provider supplied a valid one. */
  durationMs: number | null;
};

export type TimestampTopic = {
  /** Short plain-text topic label. */
  title: string;
  /** Start offset of the section's first cue, in milliseconds. */
  startMs: number;
  /** Zero-based index into the sorted transcript cues. */
  cueIndex: number;
};

export type TimestampSection = {
  /** Zero-based position in the section list. */
  index: number;
  /** Start offset of the section's first cue, in milliseconds. */
  startMs: number;
  /** Zero-based index of the section's first cue in the sorted cue array. */
  cueIndex: number;
  /** Bounded section text used only for topic labelling. */
  text: string;
};

/** Fewer usable cues than this cannot produce a trustworthy topic list. */
export const MIN_USABLE_CUES = 3;

/** A topic list is only stored when at least two topics survive validation. */
export const MIN_TIMESTAMP_TOPICS = 2;

/** Upper bound on stored topics. */
export const MAX_TIMESTAMP_TOPICS = 12;

/** Longest stored topic label, in characters. */
export const MAX_TOPIC_TITLE_CHARS = 120;

/** Topics closer together than this are treated as duplicates. */
export const MIN_TOPIC_SPACING_MS = 15_000;

/** Upper bound on labelled sections, keeping the model prompt bounded. */
export const MAX_TIMESTAMP_SECTIONS = 24;

/** Upper bound on the text of one labelled section, in characters. */
export const MAX_SECTION_CHARS = 450;

/** Upper bound on the whole section prompt, in characters. */
export const MAX_PROMPT_CHARS = 12_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Truncates at a word boundary where possible so a label or section never ends
 * mid-word. The result is never longer than `maxChars`.
 */
function truncateText(value: string, maxChars: number): string {
  if (value.length <= maxChars) {
    return value;
  }

  const slice = value.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(" ");
  const boundary = lastSpace > 0 ? slice.slice(0, lastSpace) : slice;

  return boundary.trimEnd();
}

/**
 * Parses untrusted Supadata transcript content into timed cues. Accepts only
 * the structured chunk array; any other shape yields no cues. Individual
 * malformed entries are skipped instead of rejecting the whole response, and
 * cues without a usable start offset are dropped because their time cannot be
 * trusted.
 */
export function parseTranscriptCues(content: unknown): TranscriptCue[] {
  if (!Array.isArray(content)) {
    return [];
  }

  const cues: TranscriptCue[] = [];

  for (const item of content) {
    if (!isRecord(item)) {
      continue;
    }

    const rawText = item.text;
    if (typeof rawText !== "string") {
      continue;
    }

    const text = rawText.trim();
    if (!text) {
      continue;
    }

    const offset = readFiniteNumber(item.offset);
    if (offset === null || offset < 0) {
      continue;
    }

    const duration = readFiniteNumber(item.duration);

    cues.push({
      text,
      startMs: Math.floor(offset),
      durationMs:
        duration !== null && duration >= 0 ? Math.floor(duration) : null,
    });
  }

  cues.sort((a, b) => a.startMs - b.startMs);

  return cues;
}

/**
 * True when a cue set can support grounded topics: enough cues, and not every
 * cue starting at the same offset (which would make ordering meaningless).
 */
export function hasUsableCueTiming(cues: TranscriptCue[]): boolean {
  if (cues.length < MIN_USABLE_CUES) {
    return false;
  }

  const firstStart = cues[0].startMs;

  return cues.some((cue) => cue.startMs !== firstStart);
}

/**
 * Groups cues into contiguous, bounded sections that cover the whole video.
 * Section count is capped and each section's text is truncated, so the prompt
 * stays a predictable size regardless of transcript length. Every section
 * remembers the real start offset and cue index of its first cue; these are the
 * only values a topic may reference.
 */
export function buildTimestampSections(
  cues: TranscriptCue[],
): TimestampSection[] {
  if (cues.length === 0) {
    return [];
  }

  // Normalise ordering so cue indexes always mean "position in this array",
  // which is also the order persisted to the database.
  const ordered = [...cues].sort((a, b) => a.startMs - b.startMs);
  const totalChars = ordered.reduce((sum, cue) => sum + cue.text.length, 0);
  const sectionCount = Math.max(
    1,
    Math.min(
      MAX_TIMESTAMP_SECTIONS,
      ordered.length,
      Math.ceil(totalChars / MAX_SECTION_CHARS),
    ),
  );

  const sections: TimestampSection[] = [];
  let sectionStart = 0;
  let consumedChars = 0;

  for (let index = 0; index < ordered.length; index += 1) {
    consumedChars += ordered[index].text.length;

    const isLastCue = index === ordered.length - 1;
    const hasMoreSections = sections.length < sectionCount - 1;
    const reachedBoundary =
      hasMoreSections &&
      !isLastCue &&
      consumedChars >= ((sections.length + 1) * totalChars) / sectionCount;

    if (!reachedBoundary && !isLastCue) {
      continue;
    }

    const group = ordered.slice(sectionStart, index + 1);
    const text = truncateText(
      group.map((cue) => cue.text).join(" "),
      MAX_SECTION_CHARS,
    );

    sections.push({
      index: sections.length,
      startMs: group[0].startMs,
      cueIndex: sectionStart,
      text,
    });

    sectionStart = index + 1;
  }

  return sections;
}

/**
 * Formats sections for the topic-labelling prompt. Section indexes are the only
 * handles the model may return; times are included for orientation only.
 */
export function formatTimestampSections(sections: TimestampSection[]): string {
  const lines: string[] = [];
  let usedChars = 0;

  for (const section of sections) {
    const line = `[${section.index}] ${formatTimestamp(section.startMs)} — ${section.text}`;

    if (usedChars + line.length + 1 > MAX_PROMPT_CHARS) {
      break;
    }

    lines.push(line);
    usedChars += line.length + 1;
  }

  return lines.join("\n");
}

/** Normalises a topic label: control characters, whitespace and length. */
export function sanitizeTopicTitle(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }

  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return truncateText(cleaned, MAX_TOPIC_TITLE_CHARS).trim();
}

/** Keeps a deterministic, spread-out subset when a list exceeds the cap. */
function capEvenly(
  topics: TimestampTopic[],
  maxTopics: number,
): TimestampTopic[] {
  if (topics.length <= maxTopics) {
    return topics;
  }

  if (maxTopics <= 1) {
    return [topics[0]];
  }

  const selected: TimestampTopic[] = [];
  const seen = new Set<number>();

  for (let slot = 0; slot < maxTopics; slot += 1) {
    const index = Math.round((slot * (topics.length - 1)) / (maxTopics - 1));

    if (!seen.has(index)) {
      seen.add(index);
      selected.push(topics[index]);
    }
  }

  return selected;
}

/** Reads the first JSON array found in an untrusted model response. */
function readModelJsonArray(value: string): unknown[] | null {
  const trimmed = value.trim();
  const start = trimmed.indexOf("[");
  const end = trimmed.lastIndexOf("]");
  const candidates = [trimmed];

  if (start !== -1 && end > start) {
    candidates.push(trimmed.slice(start, end + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // Try the next candidate.
    }
  }

  return null;
}

/**
 * Parses a model response that references server-generated section indexes.
 * The model never supplies times or cue indexes: both are copied from the
 * validated section map, so an invented timestamp has no way to survive.
 * Invalid, duplicate and too-close topics are dropped; the result is empty
 * unless at least two valid topics remain.
 */
export function parseTimestampTopics(
  modelOutput: string,
  sections: TimestampSection[],
): TimestampTopic[] {
  if (typeof modelOutput !== "string" || sections.length === 0) {
    return [];
  }

  const entries = readModelJsonArray(modelOutput);
  if (!entries) {
    return [];
  }

  const sectionByIndex = new Map(
    sections.map((section) => [section.index, section]),
  );
  const topicByStart = new Map<number, TimestampTopic>();

  for (const entry of entries) {
    if (!isRecord(entry)) {
      continue;
    }

    const index = readFiniteNumber(entry.index);
    if (index === null || !Number.isInteger(index)) {
      continue;
    }

    const section = sectionByIndex.get(index);
    if (!section) {
      continue;
    }

    const title = sanitizeTopicTitle(entry.title);
    if (!title) {
      continue;
    }

    topicByStart.set(section.startMs, {
      title,
      startMs: section.startMs,
      cueIndex: section.cueIndex,
    });
  }

  const sorted = [...topicByStart.values()].sort(
    (a, b) => a.startMs - b.startMs,
  );

  const spaced: TimestampTopic[] = [];
  for (const topic of sorted) {
    const previous = spaced[spaced.length - 1];

    if (previous && topic.startMs - previous.startMs < MIN_TOPIC_SPACING_MS) {
      continue;
    }

    spaced.push(topic);
  }

  const capped = capEvenly(spaced, MAX_TIMESTAMP_TOPICS);

  return capped.length >= MIN_TIMESTAMP_TOPICS ? capped : [];
}

/**
 * Defensive parser for the `youtube_transcript_cues` JSONB value read back
 * from the database. Stored cues use `{ text, startMs, durationMs }`, not the
 * provider's `offset`/`duration` shape. Invalid entries are skipped rather than
 * throwing, and the stored order is preserved so cue indexes keep their
 * original meaning.
 */
export function parseStoredTranscriptCues(value: unknown): TranscriptCue[] {
  let parsed: unknown = value;

  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const cues: TranscriptCue[] = [];

  for (const item of parsed) {
    if (!isRecord(item)) {
      continue;
    }

    const rawText = item.text;
    if (typeof rawText !== "string") {
      continue;
    }

    const text = rawText.trim();
    if (!text) {
      continue;
    }

    const startMs = readFiniteNumber(item.startMs);
    if (startMs === null || startMs < 0) {
      continue;
    }

    const durationMs = readFiniteNumber(item.durationMs);

    cues.push({
      text,
      startMs: Math.floor(startMs),
      durationMs:
        durationMs !== null && durationMs >= 0 ? Math.floor(durationMs) : null,
    });
  }

  return cues;
}

/**
 * Defensive parser for the JSONB value read back from the database. Malformed
 * or partial data degrades to an empty list instead of crashing rendering.
 */
export function parseStoredTimestampTopics(value: unknown): TimestampTopic[] {
  let parsed: unknown = value;

  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const topicByStart = new Map<number, TimestampTopic>();

  for (const item of parsed) {
    if (!isRecord(item)) {
      continue;
    }

    const title = sanitizeTopicTitle(item.title);
    if (!title) {
      continue;
    }

    const startMs = readFiniteNumber(item.startMs);
    const cueIndex = readFiniteNumber(item.cueIndex);

    if (startMs === null || startMs < 0) {
      continue;
    }

    if (cueIndex === null || cueIndex < 0 || !Number.isInteger(cueIndex)) {
      continue;
    }

    const roundedStart = Math.floor(startMs);

    topicByStart.set(roundedStart, {
      title,
      startMs: roundedStart,
      cueIndex: Math.floor(cueIndex),
    });
  }

  const sorted = [...topicByStart.values()]
    .sort((a, b) => a.startMs - b.startMs)
    .slice(0, MAX_TIMESTAMP_TOPICS);

  return sorted.length >= MIN_TIMESTAMP_TOPICS ? sorted : [];
}

/**
 * Parses stored timestamp topics and keeps only those whose `cueIndex` points
 * at an existing cue and whose `startMs` exactly matches that cue's start. This
 * makes every displayed time provably a real provider cue offset. Ordering,
 * duplicate removal, spacing, the maximum count and the two-topic minimum match
 * the generation-time rules, and a topic set with fewer than two survivors is
 * reported as unavailable.
 */
export function parseVerifiedTimestampTopics(
  value: unknown,
  cues: TranscriptCue[],
): TimestampTopic[] {
  const parsed = parseStoredTimestampTopics(value);

  if (parsed.length === 0 || cues.length === 0) {
    return [];
  }

  const verified = parsed.filter((topic) => {
    if (topic.cueIndex < 0 || topic.cueIndex >= cues.length) {
      return false;
    }

    return cues[topic.cueIndex].startMs === topic.startMs;
  });

  if (verified.length === 0) {
    return [];
  }

  const ordered = [...verified].sort((a, b) => a.startMs - b.startMs);
  const spaced: TimestampTopic[] = [];

  for (const topic of ordered) {
    const previous = spaced[spaced.length - 1];

    if (previous && topic.startMs - previous.startMs < MIN_TOPIC_SPACING_MS) {
      continue;
    }

    spaced.push(topic);
  }

  const capped = capEvenly(spaced, MAX_TIMESTAMP_TOPICS);

  return capped.length >= MIN_TIMESTAMP_TOPICS ? capped : [];
}

/** Formats milliseconds as `m:ss`, or `h:mm:ss` for hour-long videos. */
export function formatTimestamp(milliseconds: number): string {
  const safeMs =
    typeof milliseconds === "number" &&
    Number.isFinite(milliseconds) &&
    milliseconds > 0
      ? Math.floor(milliseconds)
      : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");

  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

/** Renders topics as the clipboard-friendly timestamp list. */
export function formatTimestampList(topics: TimestampTopic[]): string {
  return topics
    .map((topic) => `${formatTimestamp(topic.startMs)} — ${topic.title}`)
    .join("\n");
}
