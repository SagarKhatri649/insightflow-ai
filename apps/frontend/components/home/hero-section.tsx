import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  MessageCircle,
  Play,
  Sparkles,
  Video,
} from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

const takeaways = [
  "A structured overview generated from the transcript",
  "Key points organized so you can skim instead of rewatch",
  "Saved with the video so you can revisit it later",
];

const timestamps = [
  { time: "00:00", label: "Opening" },
  { time: "02:14", label: "Key discussion" },
  { time: "05:32", label: "Wrap-up" },
];

const waveform = [8, 16, 10, 22, 14, 28, 12, 20, 9, 26, 15, 11];

export default function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-landing-bg pt-16 pb-section-y md:pt-24 md:pb-section-y-lg">
      {/* Restrained atmospheric emerald glow behind the hero copy. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[640px]"
        style={{
          background:
            "radial-gradient(ellipse 60% 45% at 50% 0%, rgba(16, 185, 129, 0.14), transparent 72%)",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-page-margin">
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-gutter-lg text-center">
          <h1 className="text-balance font-heading text-display-xl-mobile font-semibold text-landing-text md:text-display-xl">
            Turn long videos into clear transcripts, summaries, and answers.
          </h1>
          <p className="max-w-2xl text-pretty text-body-lg text-landing-text-secondary">
            Upload a recording or paste a YouTube link. InsightFlow transcribes
            it, writes an AI summary, and gives you a workspace to search,
            revisit, and ask questions about what was said.
          </p>
          <div className="flex flex-col items-center gap-gutter-sm pt-gutter-xs">
            <Button
              asChild
              size="lg"
              className="group min-h-touch-target px-gutter-lg"
            >
              <Link href="/upload">
                Upload a Video
                <ArrowRight
                  aria-hidden="true"
                  className="transition-transform duration-state ease-state motion-safe:group-hover:translate-x-0.5"
                />
              </Link>
            </Button>
            <p className="text-body-sm text-landing-text-muted">
              YouTube links and uploads up to 20 MB · No credit card required
            </p>
          </div>
        </div>

        <p className="sr-only">
          Preview of the InsightFlow video workspace showing an AI summary,
          video timestamps, and chat with the transcript.
        </p>

        {/* Decorative product preview; not interactive. */}
        <div
          aria-hidden="true"
          className="mt-14 rounded-panel border border-white/10 bg-landing-surface p-gutter-md shadow-e3 md:p-gutter-lg"
        >
          <div className="mb-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm border-b border-white/10 pb-gutter-md">
            <div className="flex min-w-0 items-center gap-gutter-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-landing-surface-elevated text-accent">
                <Video className="h-4 w-4" />
              </span>
              <span className="truncate font-heading text-title-md text-landing-text">
                Video workspace
              </span>
            </div>
            <span className="rounded-chip border border-white/10 bg-landing-surface-high px-gutter-sm py-gutter-xs text-label-md tracking-wider text-landing-text-secondary uppercase">
              Workspace preview
            </span>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-gutter-md lg:grid-cols-12">
            {/* Wide summary card */}
            <div className="flex min-w-0 flex-col rounded-card border border-white/10 bg-landing-surface-high p-gutter-lg lg:col-span-8">
              <div className="mb-gutter-lg flex flex-wrap items-center justify-between gap-gutter-sm border-b border-white/10 pb-gutter-md">
                <div className="inline-flex rounded-control border border-white/10 bg-landing-bg p-gutter-xs">
                  <span className="rounded-chip border border-white/10 bg-landing-surface-elevated px-gutter-md py-gutter-xs text-label-lg text-accent">
                    Summary
                  </span>
                  <span className="rounded-chip px-gutter-md py-gutter-xs text-label-lg text-landing-text-secondary">
                    Transcript
                  </span>
                </div>
                <span className="text-body-sm text-landing-text-secondary">
                  Summary &amp; transcript
                </span>
              </div>

              <div className="flex flex-col gap-gutter-lg">
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-accent-subtle text-accent">
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <h2 className="font-heading text-headline-md text-landing-text">
                      AI Summary
                    </h2>
                  </div>
                  <p className="text-pretty text-body-md text-landing-text-secondary">
                    InsightFlow reads the transcript and writes a structured
                    summary you can skim in minutes instead of rewatching the
                    whole video.
                  </p>
                </div>

                <div className="flex flex-col gap-gutter-sm border-t border-white/10 pt-gutter-md">
                  <h3 className="font-heading text-title-md text-landing-text">
                    Key takeaways
                  </h3>
                  <ul className="flex flex-col gap-gutter-sm">
                    {takeaways.map((takeaway) => (
                      <li
                        key={takeaway}
                        className="flex items-start gap-gutter-sm text-body-md text-landing-text-secondary"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                        <span>{takeaway}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Narrow column: media, timestamps, chat */}
            <div className="flex flex-col gap-gutter-md lg:col-span-4">
              <div className="overflow-hidden rounded-card border border-white/10 bg-surface-sunken">
                <div className="relative flex aspect-video items-center justify-center">
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        "radial-gradient(ellipse 70% 60% at 50% 40%, rgba(16, 185, 129, 0.18), transparent 72%)",
                    }}
                  />
                  <span className="relative flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-landing-text">
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                  </span>
                  <div className="absolute inset-x-0 bottom-0 flex h-12 items-end justify-center gap-1 px-gutter-md pb-gutter-sm">
                    {waveform.map((height, index) => (
                      <span
                        key={index}
                        className="w-1 rounded-full bg-accent/35"
                        style={{ height: `${height}px` }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-gutter-sm rounded-card border border-white/10 bg-landing-surface-high p-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex min-w-0 items-center gap-gutter-sm">
                    <Clock3 className="h-4 w-4 shrink-0 text-accent" />
                    <span className="truncate font-heading text-title-md text-landing-text">
                      Video Timestamps
                    </span>
                  </div>
                  <span className="rounded-chip bg-accent-subtle px-gutter-sm py-gutter-2xs text-label-sm text-on-accent-subtle">
                    YouTube
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  {timestamps.map((timestamp) => (
                    <div
                      key={timestamp.time}
                      className="flex items-center gap-gutter-sm rounded-control border border-white/10 bg-landing-bg px-gutter-sm py-gutter-xs"
                    >
                      <span className="font-mono text-mono-sm text-accent tabular-nums">
                        {timestamp.time}
                      </span>
                      <span className="truncate text-body-sm text-landing-text-secondary">
                        {timestamp.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-gutter-sm rounded-card border border-white/10 bg-landing-surface-high p-gutter-md">
                <div className="flex items-center gap-gutter-sm">
                  <MessageCircle className="h-4 w-4 shrink-0 text-accent" />
                  <span className="font-heading text-title-md text-landing-text">
                    Chat with Transcript
                  </span>
                </div>
                <div className="rounded-control border border-white/10 bg-landing-surface-elevated px-gutter-sm py-gutter-xs text-body-sm text-landing-text">
                  What are the key takeaways?
                </div>
                <div className="rounded-control border border-primary/25 bg-landing-bg px-gutter-sm py-gutter-xs text-body-sm text-landing-text-secondary">
                  Answers are generated from this video&apos;s transcript and
                  include timestamp links.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
