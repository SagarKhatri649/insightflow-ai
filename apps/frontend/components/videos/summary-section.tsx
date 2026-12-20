"use client";

import { useRef, useState } from "react";
import { AlertCircle, Lightbulb, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/sonner";
import MarkdownContent from "@/components/videos/markdown-content";
import { generateWorkspaceItemSummaryAction } from "@/actions/upload-actions";

type SummarySectionProps = {
  workspaceItemId: string;
  /** Saved summary rendered server-side, or null when none exists yet. */
  initialSummary: string | null;
  /** Whether a transcript exists — generation is only possible with one. */
  hasTranscript: boolean;
};

export default function SummarySection({
  workspaceItemId,
  initialSummary,
  hasTranscript,
}: SummarySectionProps) {
  const { toast } = useToast();
  const [summary, setSummary] = useState<string | null>(initialSummary);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const summaryHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const generateButtonRef = useRef<HTMLButtonElement | null>(null);
  const restoreGenerateFocusRef = useRef(false);

  const savedSummary = summary?.trim() ? summary : null;

  const handleGenerate = async () => {
    if (isGenerating) return;
    restoreGenerateFocusRef.current =
      document.activeElement === generateButtonRef.current;
    setIsGenerating(true);
    setError(null);
    setAnnouncement("");

    try {
      const result = await generateWorkspaceItemSummaryAction({
        workspaceItemId,
      });

      if (result.success) {
        setSummary(result.summary);
        setAnnouncement(
          result.cached ? "Saved summary loaded." : "Summary generated.",
        );
        // The Generate button unmounts once a summary exists, so move focus to
        // the stable summary heading instead of leaving it on the document.
        restoreGenerateFocusRef.current = false;
        summaryHeadingRef.current?.focus();
        toast.success(result.cached ? "Summary loaded" : "Summary ready");
      } else {
        setError(result.message);
        toast.error(result.message);
      }
    } catch (caught) {
      // Server actions can still throw on network/serialization errors;
      // show a safe, retryable message.
      console.error("Failed to generate summary:", caught);
      const message = "Failed to generate summary. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setIsGenerating(false);
      if (restoreGenerateFocusRef.current) {
        requestAnimationFrame(() => {
          // Only restore focus if generation completed without the user
          // moving focus elsewhere while the button was disabled.
          if (document.activeElement === document.body) {
            generateButtonRef.current?.focus();
          }
          restoreGenerateFocusRef.current = false;
        });
      }
    }
  };

  return (
    <section
      aria-labelledby="ai-summary-heading"
      aria-busy={isGenerating}
      className="flex min-w-0 flex-col gap-gutter-md"
    >
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </p>

      {/* Header: title and generate action */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-control bg-accent-subtle text-accent">
            <Lightbulb aria-hidden="true" className="h-4 w-4" />
          </div>
          <h2
            id="ai-summary-heading"
            ref={summaryHeadingRef}
            tabIndex={-1}
            className="rounded-control font-heading text-headline-md text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            AI Summary
          </h2>
        </div>

        {savedSummary === null && hasTranscript && (
          <Button
            type="button"
            size="sm"
            ref={generateButtonRef}
            onClick={handleGenerate}
            disabled={isGenerating}
            className="min-h-touch-target whitespace-nowrap"
          >
            {isGenerating ? (
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin"
              />
            ) : (
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {isGenerating ? "Generating…" : "Generate Summary"}
          </Button>
        )}
      </div>

      {/* Saved or generated summary */}
      {savedSummary ? (
        <div
          role="region"
          aria-label="Summary content"
          tabIndex={0}
          className="min-h-0 max-h-[min(65vh,44rem)] overflow-y-auto rounded-card border border-border bg-surface-2 p-gutter-md text-body-lg text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:p-gutter-lg"
        >
          <div className="sm:max-w-[75ch]">
            <MarkdownContent
              content={savedSummary}
              variant="summary"
              dropLeadingSummaryHeading
            />
          </div>
        </div>
      ) : hasTranscript ? (
        isGenerating ? (
          <div className="rounded-card border border-border bg-surface-2 p-gutter-md text-body-md text-text-secondary sm:p-gutter-lg">
            <p className="flex items-center gap-2">
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 animate-spin text-accent"
              />
              Generating a summary and key points from the transcript…
            </p>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-card border border-error bg-error-container p-gutter-md text-body-md text-on-error-container sm:p-gutter-lg"
          >
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            <p>{error}</p>
          </div>
        ) : (
          <div className="rounded-card border border-border bg-surface-2 p-gutter-md text-body-md text-text-secondary sm:p-gutter-lg">
            <p>Generate a summary and key points from the saved transcript.</p>
          </div>
        )
      ) : (
        <div className="rounded-card border border-border bg-surface-2 p-gutter-md text-body-md text-text-secondary sm:p-gutter-lg">
          <p>
            Summaries become available once transcription is complete. Check
            back after the transcript is ready.
          </p>
        </div>
      )}
    </section>
  );
}
