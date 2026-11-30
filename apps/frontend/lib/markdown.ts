// markdown.ts
// Dependency-free Markdown parsing shared by the in-app renderer, the chat UI
// and the PDF export. Deliberately small: headings, paragraphs, ordered and
// unordered lists, bold and italic. Links, tables, raw HTML and general code
// fences are not parsed; their markers stay literal text.

export type InlineToken = {
  text: string;
  bold: boolean;
  italic: boolean;
};

export type MarkdownBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "ordered"; number: number; text: string };

export type ParseMarkdownOptions = {
  /**
   * Drops a leading heading whose text is just "Summary" (optionally with a
   * trailing colon). Used by surfaces that already label the section.
   */
  dropLeadingSummaryHeading?: boolean;
};

const HEADING_PATTERN = /^(#{1,6})\s*(.*)$/;
const BULLET_PATTERN = /^[-*+•]\s+(.*)$/;
const ORDERED_PATTERN = /^(\d+)[.)]\s+(.*)$/;
const SUMMARY_HEADING_PATTERN = /^summary[:\s]*$/i;
const FENCE_PATTERN = /^```/;
const WORD_CHAR = /[A-Za-z0-9]/;
const ITALIC_OPENING_PUNCTUATION = /[([{<'"“‘]/;
const ITALIC_CLOSING_PUNCTUATION = /[)\]}>.,;:!?'"”’]/;

type InlineSegment = {
  text: string;
  bold: boolean;
};

function normalizeNewlines(source: string): string {
  return source.replace(/\r\n?/g, "\n");
}

/**
 * Removes one fence wrapping the whole document (for example ```markdown … ```
 * around the entire summary). Only a single pair of fences is unwrapped;
 * anything else is left untouched so ordinary content is never altered.
 */
function stripSingleOuterFence(source: string): string {
  const trimmed = normalizeNewlines(source).trim();
  const lines = trimmed.split("\n");

  if (lines.length < 2) {
    return trimmed;
  }

  if (!FENCE_PATTERN.test(lines[0].trim())) {
    return trimmed;
  }

  if (lines[lines.length - 1].trim() !== "```") {
    return trimmed;
  }

  let fenceCount = 0;
  for (const line of lines) {
    if (FENCE_PATTERN.test(line.trim())) {
      fenceCount += 1;
    }
  }

  if (fenceCount !== 2) {
    return trimmed;
  }

  return lines.slice(1, -1).join("\n").trim();
}

/** Treats non-ASCII letters as word characters to stay conservative. */
function isWordChar(char: string | undefined): boolean {
  if (!char) {
    return false;
  }
  if (WORD_CHAR.test(char)) {
    return true;
  }
  return char.charCodeAt(0) > 0x7f;
}

/** An `*` opens emphasis after whitespace or opening punctuation. */
function allowsItalicOpen(previous: string, marker: string): boolean {
  if (!previous) {
    return true;
  }
  if (marker === "_") {
    return !isWordChar(previous);
  }
  return /\s/.test(previous) || ITALIC_OPENING_PUNCTUATION.test(previous);
}

/** An `*` closes emphasis before whitespace or closing punctuation. */
function allowsItalicClose(next: string | undefined, marker: string): boolean {
  if (!next) {
    return true;
  }
  if (marker === "_") {
    return !isWordChar(next);
  }
  return /\s/.test(next) || ITALIC_CLOSING_PUNCTUATION.test(next);
}

/**
 * Finds the closing marker for italic text. The content must be non-empty, must
 * not start or end with whitespace, must not contain the same marker again and
 * must satisfy the closing boundary rule.
 */
function findItalicClose(
  text: string,
  openIndex: number,
  marker: string,
): number {
  for (let index = openIndex + 1; index < text.length; index += 1) {
    if (text[index] !== marker) {
      continue;
    }

    if (text[index + 1] === marker) {
      index += 1;
      continue;
    }

    const inner = text.slice(openIndex + 1, index);
    if (!inner || inner !== inner.trim() || inner.includes(marker)) {
      continue;
    }

    if (!allowsItalicClose(text[index + 1], marker)) {
      continue;
    }

    return index;
  }

  return -1;
}

/**
 * Splits at `**bold**` markers. Unmatched or empty markers stay literal, so no
 * characters are ever dropped.
 */
function splitBold(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const index = match.index;
    const inner = match[1];

    // "****" or "** **" is not meaningful emphasis; keep it literal.
    if (!inner || !inner.trim()) {
      continue;
    }

    if (index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, index), bold: false });
    }

    segments.push({ text: inner, bold: true });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), bold: false });
  }

  if (segments.length === 0) {
    segments.push({ text, bold: false });
  }

  return segments;
}

/** Splits at `*italic*`/`_italic_` markers, carrying the bold flag through. */
function splitItalic(text: string, bold: boolean): InlineToken[] {
  const tokens: InlineToken[] = [];
  let literal = "";
  let index = 0;

  const flushLiteral = () => {
    if (literal) {
      tokens.push({ text: literal, bold, italic: false });
      literal = "";
    }
  };

  while (index < text.length) {
    const char = text[index];

    if (char !== "*" && char !== "_") {
      literal += char;
      index += 1;
      continue;
    }

    // Doubled markers such as an unmatched "**" stay literal.
    if (text[index + 1] === char) {
      literal += char + char;
      index += 2;
      continue;
    }

    const previous = index === 0 ? "" : text[index - 1];
    if (!allowsItalicOpen(previous, char)) {
      literal += char;
      index += 1;
      continue;
    }

    const close = findItalicClose(text, index, char);
    if (close === -1) {
      literal += char;
      index += 1;
      continue;
    }

    flushLiteral();
    tokens.push({ text: text.slice(index + 1, close), bold, italic: true });
    index = close + 1;
  }

  flushLiteral();
  return tokens;
}

/**
 * Tokenizes inline Markdown into plain text runs with bold/italic flags. Bold is
 * resolved first, then italics inside each run, so `**bold _italic_**` works.
 */
export function tokenizeInline(text: string): InlineToken[] {
  if (!text) {
    return [];
  }

  const tokens: InlineToken[] = [];

  for (const segment of splitBold(text)) {
    for (const token of splitItalic(segment.text, segment.bold)) {
      const previous = tokens[tokens.length - 1];

      if (
        previous &&
        previous.bold === token.bold &&
        previous.italic === token.italic
      ) {
        previous.text += token.text;
      } else if (token.text) {
        tokens.push({ ...token });
      }
    }
  }

  return tokens;
}

function isRedundantSummaryHeading(block: MarkdownBlock): boolean {
  return (
    block.kind === "heading" && SUMMARY_HEADING_PATTERN.test(block.text.trim())
  );
}

/**
 * Parses Markdown into renderable blocks. Consecutive plain lines form one
 * paragraph, blank lines separate blocks, and every unmatched marker is kept as
 * literal text. Raw HTML is never interpreted.
 */
export function parseMarkdown(
  source: string,
  options: ParseMarkdownOptions = {},
): MarkdownBlock[] {
  if (typeof source !== "string" || !source.trim()) {
    return [];
  }

  const text = stripSingleOuterFence(source);
  const blocks: MarkdownBlock[] = [];
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) {
      return;
    }

    const paragraph = paragraphLines.join(" ").replace(/\s+/g, " ").trim();
    paragraphLines = [];

    if (paragraph) {
      blocks.push({ kind: "paragraph", text: paragraph });
    }
  };

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      continue;
    }

    const heading = HEADING_PATTERN.exec(line);
    if (heading) {
      flushParagraph();
      const headingText = heading[2].trim();
      if (headingText) {
        blocks.push({
          kind: "heading",
          level: heading[1].length,
          text: headingText,
        });
      }
      continue;
    }

    const bullet = BULLET_PATTERN.exec(line);
    if (bullet) {
      flushParagraph();
      const bulletText = bullet[1].trim();
      if (bulletText) {
        blocks.push({ kind: "bullet", text: bulletText });
      }
      continue;
    }

    const ordered = ORDERED_PATTERN.exec(line);
    if (ordered) {
      flushParagraph();
      const orderedText = ordered[2].trim();
      if (orderedText) {
        blocks.push({
          kind: "ordered",
          number: Number.parseInt(ordered[1], 10),
          text: orderedText,
        });
      }
      continue;
    }

    paragraphLines.push(line);
  }

  flushParagraph();

  if (
    options.dropLeadingSummaryHeading &&
    blocks.length > 0 &&
    isRedundantSummaryHeading(blocks[0])
  ) {
    return blocks.slice(1);
  }

  return blocks;
}
