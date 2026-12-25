"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Loader2, Youtube } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/sonner";
import { importYouTubeTranscriptAction } from "@/actions/youtube-actions";

export default function YouTubeUrlForm({
  variant = "card",
}: {
  variant?: "card" | "bare";
}) {
  const formId = useId();
  const inputId = `${formId}-url`;
  const helpId = `${formId}-help`;
  const { toast } = useToast();
  const router = useRouter();

  const [url, setUrl] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isProcessing) return;

    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      toast.error("Paste a YouTube link to import");
      return;
    }

    setIsProcessing(true);

    try {
      const result = await importYouTubeTranscriptAction({ url: trimmedUrl });

      if (!result.success) {
        toast.error(result.message);
        return;
      }

      toast.success("Transcript ready! Redirecting…");
      router.push(`/videos/${result.workspaceItemId}`);
    } catch (err: unknown) {
      console.error(err);
      toast.error("Something went wrong. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  if (variant === "bare") {
    return (
      <div className="w-full">
        <h2 className="sr-only">Import from YouTube</h2>
        <form onSubmit={handleSubmit} aria-busy={isProcessing}>
          <p className="sr-only" role="status" aria-live="polite">
            {isProcessing
              ? "Importing transcript from YouTube. Please wait."
              : ""}
          </p>
          <div className="flex items-center gap-2 rounded-xl border border-border-strong bg-canvas p-1.5 pl-3 shadow-sm transition-all duration-150 focus-within:border-accent focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus sm:pl-4">
            <Link2
              aria-hidden="true"
              className="hidden h-4 w-4 shrink-0 text-text-muted sm:block"
            />
            <label htmlFor={inputId} className="sr-only">
              YouTube link
            </label>
            <Input
              id={inputId}
              name="youtubeUrl"
              type="url"
              inputMode="url"
              autoComplete="url"
              placeholder="Paste a YouTube link to continue…"
              value={url}
              disabled={isProcessing}
              aria-describedby={helpId}
              onChange={(e) => setUrl(e.target.value)}
              className="h-9 min-w-0 flex-1 rounded-none border-0 bg-transparent px-1 text-sm text-text shadow-none placeholder:text-input focus-visible:ring-0 focus-visible:ring-offset-0 sm:px-0"
            />
            <Button
              type="submit"
              disabled={isProcessing}
              className="h-9 shrink-0 gap-1.5 rounded-lg bg-accent-solid px-4 font-heading text-sm font-medium whitespace-nowrap text-on-accent shadow-sm transition-colors hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isProcessing ? (
                <Loader2
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin text-on-accent"
                />
              ) : (
                <Youtube
                  aria-hidden="true"
                  className="h-4 w-4 text-on-accent"
                />
              )}
              <span>{isProcessing ? "Importing…" : "Import"}</span>
            </Button>
          </div>
        </form>
        <p
          id={helpId}
          className="mt-2 text-center text-xs leading-5 text-text-secondary"
        >
          Captions are used when available. Videos without captions are
          transcribed with AI, which can take a minute or two.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col rounded-panel border border-border bg-surface-1 p-gutter-md shadow-e1">
      <div className="mb-gutter-sm flex w-full items-center gap-gutter-md">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-card bg-error-container/30 text-error">
          <Youtube aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-title-md text-text">
            Paste a YouTube link
          </h2>
          <p className="mt-1 text-body-sm text-text-secondary">
            Captions are used when available, with AI transcription as a
            fallback.
          </p>
        </div>
      </div>
      <form
        onSubmit={handleSubmit}
        aria-busy={isProcessing}
        className="mt-auto flex w-full flex-col gap-gutter-sm rounded-card border border-border bg-surface-2 p-gutter-sm sm:flex-row sm:items-end"
      >
        <p className="sr-only" role="status" aria-live="polite">
          {isProcessing
            ? "Importing transcript from YouTube. Please wait."
            : ""}
        </p>
        <div className="min-w-0 flex-1">
          <label
            htmlFor={inputId}
            className="mb-gutter-xs block text-label-md text-text-secondary"
          >
            YouTube link
          </label>
          <Input
            id={inputId}
            name="youtubeUrl"
            type="url"
            inputMode="url"
            autoComplete="url"
            placeholder="https://www.youtube.com/watch?v=…"
            value={url}
            disabled={isProcessing}
            aria-describedby={helpId}
            onChange={(e) => setUrl(e.target.value)}
            className="bg-canvas"
          />
        </div>
        <Button
          type="submit"
          disabled={isProcessing}
          className="min-h-touch-target w-full sm:w-auto"
        >
          {isProcessing ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <Youtube aria-hidden="true" className="h-4 w-4" />
          )}
          <span>{isProcessing ? "Importing…" : "Import"}</span>
        </Button>
      </form>
      <p id={helpId} className="sr-only">
        Captions are used when available. Videos without captions are
        transcribed with AI, which can take a minute or two.
      </p>
    </div>
  );
}
