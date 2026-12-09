import { Plus } from "lucide-react";
import Link from "next/link";

type FaqItem = {
  question: string;
  answer: React.ReactNode;
};

const faqs: FaqItem[] = [
  {
    question: "What file types and sizes can I upload?",
    answer: (
      <p>
        You can upload audio or video files up to 20 MB each. Choose a file from
        your device on the Upload page, or drag and drop it into the upload
        area.
      </p>
    ),
  },
  {
    question: "How does InsightFlow turn videos into insights?",
    answer: (
      <p>
        After you upload a file, InsightFlow creates a transcript. From the
        transcript you can generate an AI summary, review the key takeaways, ask
        questions in the video workspace, and export the result.
      </p>
    ),
  },
  {
    question: "Can I import a YouTube video?",
    answer: (
      <p>
        Yes. Paste a YouTube link in the import field on the Upload page or
        dashboard. InsightFlow uses the existing captions when they are
        available, and transcribes the audio with AI when they are not.
      </p>
    ),
  },
  {
    question: "Can I ask questions about my video?",
    answer: (
      <p>
        Yes. Once a transcript is ready, open the video workspace and use Chat
        with Transcript. Answers are generated from the transcript only, and
        your conversation is saved with the video.
      </p>
    ),
  },
  {
    question: "Can I export or download my results?",
    answer: (
      <p>
        Yes. You can copy the transcript or download it as a .txt file, and
        download a PDF report from the video workspace. If no summary has been
        generated yet, the PDF contains the transcript only.
      </p>
    ),
  },
  {
    question: "Is my uploaded content private?",
    answer: (
      <p>
        For details about how InsightFlow handles uploaded content and personal
        information, please read our{" "}
        <Link
          href="/privacy"
          className="font-semibold text-[#064e3b] underline underline-offset-4 transition-colors duration-200 hover:text-[#10b981]"
        >
          Privacy Policy
        </Link>
        .
      </p>
    ),
  },
];

export default function FaqSection() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="scroll-mt-20 bg-[#f8faf9] py-16 md:py-24"
    >
      <div className="mx-auto max-w-3xl px-6 lg:px-8">
        <div className="mb-10 text-center md:mb-12">
          <h2
            id="faq-heading"
            className="text-2xl font-bold tracking-tight text-[#202124] md:text-3xl lg:text-[32px]"
          >
            Frequently asked questions
          </h2>
        </div>

        <div className="divide-y divide-[#dee1e6] border-y border-[#dee1e6]">
          {faqs.map(({ question, answer }) => (
            <details key={question} className="group py-5">
              <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-4 rounded-sm text-left text-[#202124] transition-colors duration-200 hover:text-[#064e3b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f8faf9] [&::-webkit-details-marker]:hidden">
                <h3 className="font-heading text-base font-medium group-hover:text-[#064e3b] md:text-lg">
                  {question}
                </h3>
                <Plus
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-[#5f6368] transition-transform duration-200 group-hover:text-[#064e3b] group-open:rotate-45 motion-reduce:transition-none"
                />
              </summary>
              <div className="pt-3 pr-8 text-sm leading-relaxed text-[#3c4043] md:text-base">
                {answer}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
