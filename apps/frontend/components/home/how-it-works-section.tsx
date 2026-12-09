const steps = [
  {
    title: "Upload Your Video",
    description:
      "Upload lectures, meetings, tutorials, or presentations from your device.",
  },
  {
    title: "Generate Insights",
    description:
      "Let AI transcribe your video and create summaries and key insights.",
  },
  {
    title: "Review and Export",
    description:
      "Review the transcript, Q&A, and summary, then download your results as a PDF.",
  },
];

export default function HowItWorksSection() {
  return (
    <section
      id="how-to-use"
      className="scroll-mt-20 border-b border-[#f1f3f5] bg-white py-16 md:py-24"
    >
      <div className="mx-auto max-w-6xl px-6 lg:px-8">
        <div className="mx-auto mb-14 max-w-2xl text-center md:mb-16">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#064e3b]">
            How it works
          </p>
          <h2 className="text-balance text-2xl font-bold tracking-tight text-[#202124] md:text-3xl lg:text-[32px]">
            From video to clear insights in three simple steps.
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-10 text-center md:grid-cols-3 lg:gap-12">
          {steps.map(({ title, description }, idx) => (
            <div key={title} className="flex flex-col items-center">
              <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#064e3b]/70 bg-white font-heading text-base font-semibold tabular-nums text-[#064e3b]">
                {idx + 1}
              </span>
              <h3 className="mb-2.5 font-heading text-lg font-semibold text-[#202124]">
                {title}
              </h3>
              <p className="max-w-xs text-pretty text-sm leading-relaxed text-[#3c4043] md:text-base">
                {description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
