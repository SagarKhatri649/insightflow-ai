import {
  Brain,
  // ChevronRight,
  FileDown,
  FileText,
  MessageCircle,
  Search,
  Zap,
} from "lucide-react";
// import Link from "next/link";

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

export default function BenefitsSection() {
  return (
    <section
      id="Features"
      className="scroll-mt-20 border-b border-[#f1f3f5] bg-[#f8faf9] py-16 md:py-24"
    >
      <div className="mx-auto max-w-6xl px-6 lg:px-8">
        <div className="mx-auto mb-12 max-w-2xl text-center md:mb-14">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#064e3b]">
            Key benefits
          </p>
          <h2 className="mb-3 text-balance text-2xl font-bold tracking-tight text-[#202124] md:text-3xl lg:text-[32px]">
            Everything you need to understand a video.
          </h2>
          <p className="text-pretty text-base leading-relaxed text-[#3c4043]">
            Transcripts, summaries, insights, answers, and exports — all from
            one upload.
          </p>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {benefits.map(({ Icon, label, description }) => (
            <div
              key={label}
              className="flex h-full flex-col justify-between rounded-xl border border-[#dee1e6] bg-white p-6 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-[#10b981]/60 hover:shadow-md md:p-7"
            >
              <div>
                <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-lg border border-[#d1fae5] bg-[#ecfdf5] text-[#064e3b]">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </div>
                <h3 className="mb-2.5 font-heading text-lg font-semibold text-[#202124]">
                  {label}
                </h3>
                <p className="mb-5 text-sm leading-relaxed text-[#3c4043]">
                  {description}
                </p>
              </div>
              {/* <Link
                href="/#how-to-use"
                className="group inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-[#064e3b] transition-colors duration-200 hover:text-[#10b981] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2"
              >
                Learn more
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5"
                />
              </Link> */}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
