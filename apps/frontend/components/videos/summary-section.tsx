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
      className="rounded-2xl border border-[#dee1e6] bg-white p-4 shadow-sm sm:p-5"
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
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#dee1e6] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#064e3b] shadow-2xs">
            <Lightbulb aria-hidden="true" className="h-4 w-4 text-[#064e3b]" />
          </div>
          <h2
            id="ai-summary-heading"
            ref={summaryHeadingRef}
            tabIndex={-1}
            className="rounded font-heading text-base font-bold text-[#064e3b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 focus-visible:ring-offset-white sm:text-lg"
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
            className="h-9 rounded-lg border border-[#a7f3d0] bg-[#ecfdf5] px-3.5 font-heading text-xs font-semibold whitespace-nowrap text-[#064e3b] shadow-sm hover:bg-[#d1fae5] focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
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
          className="max-h-[min(65vh,44rem)] overflow-y-auto rounded-xl border border-[#a7f3d0]/70 bg-[#ecfdf5]/40 p-4 text-sm leading-6 text-[#3c4043] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 sm:p-5 sm:text-base"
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
          <div className="rounded-lg border border-[#a7f3d0]/70 bg-white p-5 text-sm leading-6 text-[#5f6368] sm:p-6">
            <p className="flex items-center gap-2">
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 animate-spin text-[#064e3b]"
              />
              Generating a summary and key points from the transcript…
            </p>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-5 text-sm leading-6 text-red-700 sm:p-6"
          >
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            <p>{error}</p>
          </div>
        ) : (
          <div className="rounded-lg border border-[#a7f3d0]/70 bg-white p-5 text-sm leading-6 text-[#5f6368] sm:p-6">
            <p>Generate a summary and key points from the saved transcript.</p>
          </div>
        )
      ) : (
        <div className="rounded-lg border border-[#a7f3d0]/70 bg-white p-5 text-sm leading-6 text-[#5f6368] sm:p-6">
          <p>
            Summaries become available once transcription is complete. Check
            back after the transcript is ready.
          </p>
        </div>
      )}
    </section>
  );
}
