import { FileDown, Sparkles, Upload } from "lucide-react";

const steps = [
  {
    Icon: Upload,
    title: "Upload Your Video",
    description:
      "Upload lectures, meetings, tutorials, or presentations from your device.",
  },
  {
    Icon: Sparkles,
    title: "Generate Insights",
    description:
      "Let AI transcribe your video and create summaries and key insights.",
  },
  {
    Icon: FileDown,
    title: "Review and Export",
    description:
      "Review the transcript, Q&A, and summary, then download your results as a PDF.",
  },
];

export default function HowItWorksSection() {
  return (
    <section
      id="how-to-use"
      className="scroll-mt-20 border-t border-white/10 bg-landing-bg py-section-y"
    >
      <div className="mx-auto max-w-6xl px-page-margin">
        <div className="mx-auto mb-gutter-2xl flex max-w-2xl flex-col gap-gutter-sm text-center">
          <p className="text-label-md font-semibold tracking-wider text-accent uppercase">
            How it works
          </p>
          <h2 className="text-balance font-heading text-display-lg-mobile font-semibold text-landing-text md:text-display-lg">
            From video to clear insights in three simple steps.
          </h2>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-gutter-lg md:grid-cols-3">
          {steps.map(({ Icon, title, description }, idx) => (
            <div
              key={title}
              className="flex h-full flex-col gap-gutter-md rounded-panel border border-white/10 bg-landing-surface p-gutter-xl"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-accent/30 bg-accent/10 font-mono text-mono-sm text-accent tabular-nums">
                  {idx + 1}
                </span>
                <Icon
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-landing-text-secondary"
                />
              </div>
              <h3 className="font-heading text-headline-md text-landing-text">
                {title}
              </h3>
              <p className="text-body-md text-landing-text-secondary">
                {description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
