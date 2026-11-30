"use client";

import { memo, useMemo, type ReactNode } from "react";
import {
  parseMarkdown,
  tokenizeInline,
  type InlineToken,
  type MarkdownBlock,
} from "@/lib/markdown";

type MarkdownVariant = "summary" | "answer";

type MarkdownContentProps = {
  /** Raw Markdown text from the model or the database. Never treated as HTML. */
  content: string;
  /** "summary" matches the summary panel; "answer" matches chat bubbles. */
  variant?: MarkdownVariant;
  className?: string;
  /** Drops a leading "Summary" heading on surfaces that already label it. */
  dropLeadingSummaryHeading?: boolean;
};

const SUMMARY_STYLES = {
  heading:
    "mb-2 mt-4 font-heading text-sm font-bold text-[#064e3b] first:mt-0 sm:text-base",
  paragraph: "mb-3 leading-relaxed last:mb-0",
  listRow: "mb-1.5 flex gap-2 leading-relaxed",
  marker: "shrink-0 font-semibold text-[#064e3b]",
} as const;

const ANSWER_STYLES = {
  heading: "mb-1.5 mt-3 text-sm font-semibold first:mt-0",
  paragraph: "mb-2 leading-relaxed last:mb-0",
  listRow: "mb-1 flex gap-2 leading-relaxed",
  marker: "shrink-0 font-semibold",
} as const;

function InlineTokenNode({ token }: { token: InlineToken }) {
  if (!token.text) {
    return null;
  }

  let node: ReactNode = token.text;

  if (token.italic) {
    node = <em>{node}</em>;
  }

  if (token.bold) {
    node = <strong className="font-semibold">{node}</strong>;
  }

  return <>{node}</>;
}

/** Renders inline tokens as real <strong>/<em> elements, never as HTML. */
function InlineText({ text }: { text: string }) {
  const tokens = tokenizeInline(text);

  if (tokens.length === 0) {
    return null;
  }

  return (
    <>
      {tokens.map((token, index) => (
        <InlineTokenNode key={index} token={token} />
      ))}
    </>
  );
}

function Block({
  block,
  variant,
}: {
  block: MarkdownBlock;
  variant: MarkdownVariant;
}) {
  const styles = variant === "summary" ? SUMMARY_STYLES : ANSWER_STYLES;

  if (block.kind === "heading") {
    // Chat answers must not inject heading elements into the page outline.
    if (variant === "answer") {
      return (
        <p className={styles.heading}>
          <InlineText text={block.text} />
        </p>
      );
    }

    return (
      <h3 className={styles.heading}>
        <InlineText text={block.text} />
      </h3>
    );
  }

  if (block.kind === "bullet") {
    return (
      <p className={styles.listRow}>
        <span
          aria-hidden="true"
          className="mt-[0.45em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#10b981]"
        />
        <span>
          <InlineText text={block.text} />
        </span>
      </p>
    );
  }

  if (block.kind === "ordered") {
    return (
      <p className={styles.listRow}>
        <span className={styles.marker}>{block.number}.</span>
        <span>
          <InlineText text={block.text} />
        </span>
      </p>
    );
  }

  return (
    <p className={styles.paragraph}>
      <InlineText text={block.text} />
    </p>
  );
}

function MarkdownContentComponent({
  content,
  variant = "summary",
  className,
  dropLeadingSummaryHeading = false,
}: MarkdownContentProps) {
  const blocks = useMemo(
    () => parseMarkdown(content, { dropLeadingSummaryHeading }),
    [content, dropLeadingSummaryHeading],
  );

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className={className}>
      {blocks.map((block, index) => (
        <Block key={index} block={block} variant={variant} />
      ))}
    </div>
  );
}

/** Memoized so typing in the chat composer cannot re-parse existing answers. */
const MarkdownContent = memo(MarkdownContentComponent);

export default MarkdownContent;
