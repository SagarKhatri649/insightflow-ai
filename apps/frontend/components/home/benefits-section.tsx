import {
  Brain,
  FileDown,
  FileText,
  MessageCircle,
  Search,
  Zap,
} from "lucide-react";

const benefits = [
  {
    Icon: Zap,
    label: "AI Summaries",
    description:
      "Get a concise summary of a long lecture, meeting, or tutorial in minutes instead of rewatching it.",
  },
  {
    Icon: FileText,
    label: "Video Transcripts",
    description:
      "Turn the spoken audio in your uploaded video into clean, readable text you can scan and search.",
  },
  {
    Icon: Brain,
    label: "Key Insights",
    description:
      "Surface the most important takeaways and core ideas from every video without manual note-taking.",
  },
  {
    Icon: Search,
    label: "Transcript Search",
    description:
      "Search the full transcript and jump straight to the passage that holds the answer you need.",
  },
  {
    Icon: MessageCircle,
    label: "AI-powered Q&A",
    description:
      "Ask questions about your video and chat with the transcript to find specific answers right away.",
  },
  {
    Icon: FileDown,
    label: "PDF Export & Download",
    description:
      "Copy or download your transcript as text, and save your summary and results as a clean PDF.",
  },
];

const largeBenefits = benefits.slice(0, 2);
const compactBenefits = benefits.slice(2);

function BenefitVisual({ label }: { label: string }) {
  if (label === "AI Summaries") {
    return (
      <div
        aria-hidden="true"
        className="flex flex-col gap-gutter-sm rounded-control border border-white/10 bg-landing-bg p-gutter-md"
      >
        <div className="flex items-center gap-gutter-sm">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          <div className="h-1.5 w-4/5 rounded-full bg-white/15" />
        </div>
        <div className="flex items-center gap-gutter-sm">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          <div className="h-1.5 w-2/3 rounded-full bg-white/10" />
        </div>
        <div className="flex items-center gap-gutter-sm">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          <div className="h-1.5 w-3/4 rounded-full bg-white/10" />
        </div>
      </div>
    );
  }

  if (label === "Video Transcripts") {
    return (
      <div
        aria-hidden="true"
        className="flex flex-col gap-gutter-xs rounded-control border border-white/10 bg-landing-bg p-gutter-md"
      >
        <div className="h-1.5 w-4/5 rounded-full bg-white/15" />
        <div className="h-1.5 w-full rounded-full bg-white/10" />
        <div className="h-1.5 w-11/12 rounded-full bg-white/10" />
        <div className="h-1.5 w-2/3 rounded-full bg-white/10" />
      </div>
    );
  }

  if (label === "Key Insights") {
    return (
      <div
        aria-hidden="true"
        className="flex flex-col gap-gutter-xs rounded-chip border border-white/10 bg-landing-bg p-gutter-sm"
      >
        <div className="flex items-center gap-gutter-xs">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          <div className="h-1.5 w-3/4 rounded-full bg-white/15" />
        </div>
        <div className="flex items-center gap-gutter-xs">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          <div className="h-1.5 w-2/3 rounded-full bg-white/10" />
        </div>
      </div>
    );
  }

  if (label === "Transcript Search") {
    return (
      <div
        aria-hidden="true"
        className="flex items-center gap-gutter-xs rounded-chip border border-white/10 bg-landing-bg p-gutter-sm"
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-accent" />
        <div className="h-1.5 w-full rounded-full bg-white/10" />
      </div>
    );
  }

  if (label === "AI-powered Q&A") {
    return (
      <div
        aria-hidden="true"
        className="flex items-center gap-gutter-xs rounded-chip border border-white/10 bg-landing-bg p-gutter-sm"
      >
        <MessageCircle className="h-3.5 w-3.5 shrink-0 text-accent" />
        <span className="truncate text-body-sm text-landing-text-secondary">
          Ask a question about the transcript
        </span>
      </div>
    );
  }

  if (label === "PDF Export & Download") {
    return (
      <div
        aria-hidden="true"
        className="flex items-center gap-gutter-xs rounded-chip border border-white/10 bg-landing-bg p-gutter-sm"
      >
        <FileDown className="h-3.5 w-3.5 shrink-0 text-accent" />
        <span className="truncate text-body-sm text-landing-text-secondary">
          Export PDF
        </span>
      </div>
    );
  }

  return null;
}

export default function BenefitsSection() {
  return (
    <section
      id="Features"
      className="scroll-mt-20 border-t border-white/10 bg-landing-bg py-section-y"
    >
      <div className="mx-auto max-w-6xl px-page-margin">
        <div className="mx-auto mb-gutter-2xl flex max-w-2xl flex-col gap-gutter-sm text-center">
          <p className="text-label-md font-semibold tracking-wider text-accent uppercase">
            Key benefits
          </p>
          <h2 className="text-balance font-heading text-display-lg-mobile font-semibold text-landing-text md:text-display-lg">
            Everything you need to understand a video.
          </h2>
          <p className="text-pretty text-body-lg text-landing-text-secondary">
            Transcripts, summaries, insights, answers, and exports — all from
            one upload.
          </p>
        </div>

        <div className="mb-gutter-lg grid grid-cols-1 items-stretch gap-gutter-lg md:grid-cols-2">
          {largeBenefits.map(({ Icon, label, description }) => (
            <div
              key={label}
              className="flex h-full flex-col justify-between gap-gutter-lg rounded-panel border border-white/10 bg-landing-surface p-gutter-xl"
            >
              <div className="flex flex-col gap-gutter-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-control border border-white/10 bg-landing-surface-elevated text-accent">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </div>
                <h3 className="font-heading text-headline-lg text-landing-text">
                  {label}
                </h3>
                <p className="text-body-md text-landing-text-secondary">
                  {description}
                </p>
              </div>
              <BenefitVisual label={label} />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 items-stretch gap-gutter-lg sm:grid-cols-2 lg:grid-cols-4">
          {compactBenefits.map(({ Icon, label, description }) => (
            <div
              key={label}
              className="flex h-full flex-col justify-between gap-gutter-md rounded-panel border border-white/10 bg-landing-surface p-gutter-lg"
            >
              <div className="flex flex-col gap-gutter-sm">
                <div className="flex h-9 w-9 items-center justify-center rounded-control border border-white/10 bg-landing-surface-elevated text-accent">
                  <Icon aria-hidden="true" className="h-4 w-4" />
                </div>
                <h3 className="font-heading text-headline-md text-landing-text">
                  {label}
                </h3>
                <p className="text-body-sm text-landing-text-secondary">
                  {description}
                </p>
              </div>
              <BenefitVisual label={label} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
