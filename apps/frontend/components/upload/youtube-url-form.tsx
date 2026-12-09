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
          <div className="flex items-center gap-2 rounded-xl border border-[#064e3b]/35 bg-white p-1.5 pl-3 shadow-sm transition-all duration-150 focus-within:border-[#064e3b] focus-within:ring-2 focus-within:ring-[#064e3b]/15 sm:pl-4">
            <Link2
              aria-hidden="true"
              className="hidden h-4 w-4 shrink-0 text-[#064e3b]/70 sm:block"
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
              className="h-9 min-w-0 flex-1 rounded-none border-0 bg-transparent px-1 text-sm text-[#3c4043] shadow-none placeholder:text-[#979797] focus-visible:ring-0 focus-visible:ring-offset-0 sm:px-0"
            />
            <Button
              type="submit"
              disabled={isProcessing}
              className="h-9 shrink-0 gap-1.5 rounded-lg bg-[#064e3b] px-4 font-heading text-sm font-medium whitespace-nowrap text-white shadow-sm transition-colors hover:bg-[#04382b] focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isProcessing ? (
                <Loader2
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin text-[#10b981]"
                />
              ) : (
                <Youtube
                  aria-hidden="true"
                  className="h-4 w-4 text-[#10b981]"
                />
              )}
              <span>{isProcessing ? "Importing…" : "Import"}</span>
            </Button>
          </div>
        </form>
        <p
          id={helpId}
          className="mt-2 text-center text-xs leading-5 text-[#5f6368]"
        >
          Captions are used when available. Videos without captions are
          transcribed with AI, which can take a minute or two.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col rounded-xl border border-[#e2e8f0] bg-white p-4 shadow-sm transition-colors duration-200 hover:border-[#cbd5e1] sm:p-5">
      <div className="mb-4 flex items-start gap-3.5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-red-200/70 bg-red-50">
          <Youtube aria-hidden="true" className="h-5 w-5 text-red-500" />
        </span>
        <div className="min-w-0">
          <h2 className="font-heading text-sm font-bold text-[#0f172a]">
            Paste a YouTube link
          </h2>
          <p className="mt-0.5 text-sm leading-5 text-[#5f6368]">
            Uses captions when available, or transcribes with AI.
          </p>
        </div>
      </div>
      <form
        onSubmit={handleSubmit}
        aria-busy={isProcessing}
        className="mt-auto flex w-full flex-col gap-3 sm:flex-row sm:items-center"
      >
        <p className="sr-only" role="status" aria-live="polite">
          {isProcessing
            ? "Importing transcript from YouTube. Please wait."
            : ""}
        </p>
        <div className="min-w-0 flex-1">
          <label htmlFor={inputId} className="sr-only">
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
            className="h-9 border-[#e2e8f0] bg-[#f8fafc] text-sm text-[#0f172a] placeholder:text-[#94a3b8] focus-visible:border-[#064e3b] focus-visible:ring-[#064e3b]/20"
          />
        </div>
        <Button
          type="submit"
          disabled={isProcessing}
          className="h-9 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#064e3b] px-5 font-heading text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#04382b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {isProcessing ? (
            <Loader2
              aria-hidden="true"
              className="h-4 w-4 animate-spin text-[#10b981]"
            />
          ) : (
            <Youtube aria-hidden="true" className="h-4 w-4 text-[#10b981]" />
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
