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
      className="rounded-card border border-border bg-surface-1 p-gutter-md shadow-e1"
    >
      <div className="mb-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm border-b border-divider pb-gutter-md">
        <div className="flex min-w-0 items-center gap-gutter-sm">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-surface-2 text-accent">
            <Clock3 aria-hidden="true" className="h-4 w-4 text-accent" />
          </div>
          <h2
            id="timestamps-heading"
            className="min-w-0 font-heading text-title-md font-semibold text-text"
          >
            Video Timestamps
          </h2>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleCopy}
        >
          <Copy aria-hidden="true" className="h-3.5 w-3.5" />
          Copy timestamps
        </Button>
      </div>

      <ul className="flex flex-col gap-gutter-xs">
        {topics.map((topic) => (
          <li key={`${topic.cueIndex}-${topic.startMs}`}>
            <a
              href={buildSeekUrl(youtubeVideoId, topic.startMs)}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex min-h-touch-target items-center gap-gutter-sm rounded-control border border-transparent px-gutter-sm py-gutter-sm transition-colors duration-state ease-state hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className="shrink-0 font-mono text-mono-sm font-medium tabular-nums text-text-secondary transition-colors group-hover:text-accent">
                {formatTimestamp(topic.startMs)}
              </span>
              <span className="min-w-0 flex-1 text-body-sm text-text-secondary transition-colors group-hover:text-text">
                {topic.title}
              </span>
              <ExternalLink
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-text-secondary transition-colors group-hover:text-accent"
              />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
