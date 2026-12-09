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
      className="scroll-mt-20 border-b border-[#f1f3f5] bg-white py-16 md:py-24"
    >
      <div className="mx-auto max-w-6xl px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="order-2 w-full pb-6 sm:pr-4 lg:order-1 lg:col-span-6">
            <div className="relative">
              <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#dee1e6] bg-[#f8faf9] shadow-md">
                <img
                  src="/problem.jpg"
                  alt="A laptop playing a recorded lecture next to a notebook filled with handwritten notes, showing how much manual work it takes to capture key points from a long video."
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="mt-4 flex items-center gap-3.5 rounded-xl border border-white/15 bg-[#064e3b] px-5 py-3.5 text-white shadow-lg sm:absolute sm:-right-4 sm:-bottom-5 sm:mt-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Lightbulb aria-hidden="true" className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-heading text-sm font-semibold text-white">
                    Your Solution Awaits
                  </p>
                  <p className="text-xs text-emerald-100/90">
                    Turn long videos into clear insights.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="order-1 space-y-6 lg:order-2 lg:col-span-6">
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#064e3b]">
                The problem
              </p>
              <h2 className="mb-4 text-balance text-2xl font-bold tracking-tight text-[#202124] md:text-3xl lg:text-[32px]">
                Important details should not get lost in a long video.
              </h2>
              <p className="text-pretty text-base leading-relaxed text-[#3c4043]">
                Lectures, meetings, tutorials, and presentations often contain
                the answers you need. Watching everything, taking notes by hand,
                and finding key points later can take hours of time and
                attention.
              </p>
            </div>

            <div className="space-y-5 pt-1">
              {challenges.map(({ title, description }) => (
                <div key={title} className="flex items-start gap-4">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#fecaca] bg-[#fef2f2] text-[#dc2626]">
                    <X aria-hidden="true" className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="mb-1 font-heading text-base font-semibold text-[#202124]">
                      {title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#3c4043]">
                      {description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
