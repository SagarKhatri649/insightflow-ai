"use client";

import { Clock3, Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/sonner";
import {
  formatTimestamp,
  formatTimestampList,
  type TimestampTopic,
} from "@/lib/timestamps";

type TimestampsSectionProps = {
  /** Validated topics whose offsets were checked against stored cues. */
  topics: TimestampTopic[];
  /** Canonical YouTube video id used to build the seek links. */
  youtubeVideoId: string | null;
};

// Every topic's start offset is a real transcript cue offset, so linking to it
// opens the source video at that moment.
function buildSeekUrl(youtubeVideoId: string, startMs: number) {
  const seconds = Math.floor(startMs / 1000);
  return `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeVideoId)}&t=${seconds}s`;
}

export default function TimestampsSection({
  topics,
  youtubeVideoId,
}: TimestampsSectionProps) {
  const { toast } = useToast();

  // Nothing to render for local uploads, pre-feature rows or unverified data.
  if (!youtubeVideoId || topics.length === 0) {
    return null;
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatTimestampList(topics));
      toast.success("Timestamps copied to clipboard");
    } catch (error) {
      console.error("Failed to copy timestamps:", error);
      toast.error("Could not copy timestamps. Please try again.");
    }
  };

  return (
    <section
      aria-labelledby="timestamps-heading"
      className="rounded-2xl border border-[#dee1e6] bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#dee1e6] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ecfdf5] text-[#064e3b]">
            <Clock3 aria-hidden="true" className="h-4 w-4 text-[#064e3b]" />
          </div>
          <h2
            id="timestamps-heading"
            className="font-heading text-base font-bold text-[#064e3b] sm:text-lg"
          >
            Video Timestamps
          </h2>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleCopy}
          className="h-9 rounded-lg border-[#dee1e6] bg-white px-3.5 font-heading text-xs font-semibold text-[#064e3b] shadow-2xs hover:border-[#064e3b] hover:bg-[#ecfdf5] focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2"
        >
          <Copy aria-hidden="true" className="h-3.5 w-3.5" />
          Copy timestamps
        </Button>
      </div>

      <ul className="flex flex-col gap-2">
        {topics.map((topic) => (
          <li key={`${topic.cueIndex}-${topic.startMs}`}>
            <a
              href={buildSeekUrl(youtubeVideoId, topic.startMs)}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-start gap-3 rounded-xl border border-[#dee1e6]/60 bg-[#f8faf9] px-3 py-2.5 transition-colors hover:border-[#064e3b] hover:bg-[#ecfdf5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2"
            >
              <span className="mt-0.5 shrink-0 font-heading text-xs font-semibold tabular-nums text-[#064e3b] sm:text-sm">
                {formatTimestamp(topic.startMs)}
              </span>
              <span className="min-w-0 flex-1 text-sm leading-6 text-[#3c4043] group-hover:text-[#064e3b]">
                {topic.title}
              </span>
              <ExternalLink
                aria-hidden="true"
                className="mt-1 h-3.5 w-3.5 shrink-0 text-[#5f6368] group-hover:text-[#064e3b]"
              />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
