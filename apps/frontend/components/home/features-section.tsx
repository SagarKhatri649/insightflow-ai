import { Lightbulb, X } from "lucide-react";

const challenges = [
  {
    title: "Hours lost watching everything",
    description:
      "Scrubbing through long lectures, meetings, or tutorials just to track down a single answer.",
  },
  {
    title: "Taking notes by hand breaks focus",
    description:
      "Capturing every detail manually pulls your attention away from the discussion and leaves gaps.",
  },
  {
    title: "Hard to find key points later",
    description:
      "Without a transcript or summary, important takeaways stay buried inside raw video files.",
  },
];

export default function FeaturesSection() {
  return (
    <section
      id="problem"
      className="scroll-mt-20 border-t border-white/10 bg-landing-bg py-section-y"
    >
      <div className="mx-auto max-w-6xl px-page-margin">
        <div className="grid grid-cols-1 items-center gap-gutter-xl lg:grid-cols-2">
          <div className="flex flex-col gap-gutter-md">
            <p className="text-label-md font-semibold tracking-wider text-accent uppercase">
              The problem
            </p>
            <h2 className="text-balance font-heading text-display-md-mobile font-semibold text-landing-text md:text-display-md">
              Important details should not get lost in a long video.
            </h2>
            <p className="max-w-xl text-pretty text-body-lg text-landing-text-secondary">
              Lectures, meetings, tutorials, and presentations often contain the
              answers you need. Watching everything, taking notes by hand, and
              finding key points later can take hours of time and attention.
            </p>

            <div className="flex flex-col gap-gutter-md pt-gutter-xs">
              {challenges.map(({ title, description }) => (
                <div key={title} className="flex items-start gap-gutter-md">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-white/10 bg-landing-surface-high text-error">
                    <X aria-hidden="true" className="h-4 w-4" />
                  </div>
                  <div className="flex flex-col gap-gutter-2xs">
                    <h3 className="font-heading text-title-md text-landing-text">
                      {title}
                    </h3>
                    <p className="text-body-md text-landing-text-secondary">
                      {description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="overflow-hidden rounded-panel border border-white/10 bg-landing-surface shadow-e3">
              <img
                src="/problem.jpg"
                alt="A laptop playing a recorded lecture next to a notebook filled with handwritten notes, showing how much manual work it takes to capture key points from a long video."
                className="aspect-[4/3] h-full w-full object-cover"
              />
            </div>

            <div className="mt-gutter-md flex items-center gap-gutter-sm rounded-card border border-white/10 bg-landing-surface-high p-gutter-md text-left shadow-e3 sm:absolute sm:-right-4 sm:-bottom-5 sm:mt-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-white/10 bg-landing-surface-elevated text-accent">
                <Lightbulb aria-hidden="true" className="h-5 w-5" />
              </div>
              <div>
                <p className="font-heading text-title-md text-landing-text">
                  Your Solution Awaits
                </p>
                <p className="text-body-sm text-landing-text-secondary">
                  Turn long videos into clear insights.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
