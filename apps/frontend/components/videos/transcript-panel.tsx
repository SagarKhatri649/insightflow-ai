"use client";

import { useMemo, useRef, useState } from "react";
import { Copy, Download, FileText, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/sonner";

type TranscriptPanelProps = {
  transcript: string;
  fileName: string;
};

// Strip path segments, extensions and characters that are unsafe in a
// download filename, so the saved file is always a plain .txt name.
function sanitizeFileName(fileName: string) {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const withoutExtension = base.replace(/\.[^.]*$/, "").trim();
  const cleaned = withoutExtension
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .trim();
  return cleaned || "transcript";
}

type HighlightResult = {
  nodes: React.ReactNode[];
  matchCount: number;
};

// Split the transcript around case-insensitive matches using plain string
// comparison, so special characters in the query are never treated as a
// regular expression. The original string is only read, never modified.
function buildHighlight(
  transcript: string,
  rawQuery: string,
): HighlightResult | null {
  const query = rawQuery.trim().toLocaleLowerCase();
  if (!query) return null;

  const haystack = transcript.toLocaleLowerCase();
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let matchCount = 0;
  let index = haystack.indexOf(query);

  while (index !== -1) {
    if (index > cursor) {
      nodes.push(transcript.slice(cursor, index));
    }
    nodes.push(
      <mark
        key={matchCount}
        className="rounded-chip bg-accent-subtle px-gutter-2xs text-on-accent-subtle"
      >
        {transcript.slice(index, index + query.length)}
      </mark>,
    );
    cursor = index + query.length;
    matchCount += 1;
    index = haystack.indexOf(query, cursor);
  }
  nodes.push(transcript.slice(cursor));

  return { nodes, matchCount };
}

export default function TranscriptPanel({
  transcript,
  fileName,
}: TranscriptPanelProps) {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const trimmedQuery = query.trim();
  const highlight = useMemo(
    () => buildHighlight(transcript, trimmedQuery),
    [transcript, trimmedQuery],
  );

  const wordCount = transcript.trim().split(/\s+/).length;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(transcript);
      toast.success("Transcript copied to clipboard");
    } catch (error) {
      console.error("Failed to copy transcript:", error);
      toast.error("Could not copy transcript. Please try again.");
    }
  };

  const handleDownload = () => {
    try {
      const blob = new Blob([transcript], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${sanitizeFileName(fileName)}-transcript.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Transcript downloaded");
    } catch (error) {
      console.error("Failed to download transcript:", error);
      toast.error("Could not download transcript. Please try again.");
    }
  };

  const handleClearSearch = () => {
    setQuery("");
    // The clear button unmounts with the query, so keep focus in the search
    // field instead of letting it fall back to the document.
    searchInputRef.current?.focus();
  };

  return (
    <section aria-labelledby="transcript-heading" className="min-w-0">
      {/* Header: title, counts, actions and search */}
      <div className="flex flex-col gap-gutter-md border-b border-divider pb-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-control bg-accent-subtle text-accent">
              <FileText aria-hidden="true" className="h-4 w-4" />
            </div>
            <h2
              id="transcript-heading"
              className="font-heading text-headline-md text-text"
            >
              Full Transcript
            </h2>
          </div>
          <div className="flex items-center gap-gutter-sm text-mono-sm text-text-muted">
            <span>
              {wordCount} {wordCount === 1 ? "word" : "words"}
            </span>
            {highlight && (
              <span aria-live="polite">
                • {highlight.matchCount}{" "}
                {highlight.matchCount === 1 ? "match" : "matches"}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleCopy}
              className="min-h-touch-target"
            >
              <Copy aria-hidden="true" className="h-3.5 w-3.5" />
              Copy
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleDownload}
              className="min-h-touch-target"
            >
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
              Download
            </Button>
          </div>

          <div className="relative w-full min-w-0 sm:ml-auto sm:max-w-xs">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
            />
            <Input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search transcript…"
              aria-label="Search transcript"
              className="pl-8 pr-gutter-2xl"
            />
            {trimmedQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear transcript search"
                className="absolute right-0 top-1/2 flex min-h-touch-target min-w-touch-target -translate-y-1/2 items-center justify-center rounded-control p-gutter-xs text-text-muted transition-colors duration-state ease-state hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Transcript body — original text with optional highlights */}
      <div
        role="region"
        aria-label="Transcript content"
        tabIndex={0}
        className="min-h-0 min-w-0 max-h-[min(65vh,44rem)] overflow-y-auto whitespace-pre-wrap break-words rounded-card border border-border bg-surface-2 p-gutter-md text-body-md text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:p-gutter-lg"
      >
        <div className="sm:max-w-[75ch]">
          {highlight ? highlight.nodes : transcript}
        </div>
      </div>
    </section>
  );
}
