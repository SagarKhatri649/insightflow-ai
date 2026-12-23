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
          className="font-semibold text-accent underline underline-offset-4 transition-colors duration-state ease-state hover:text-landing-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-surface"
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
      className="scroll-mt-20 border-t border-white/10 bg-landing-bg py-section-y"
    >
      <div className="mx-auto max-w-3xl px-page-margin">
        <div className="mb-gutter-2xl text-center">
          <h2
            id="faq-heading"
            className="text-balance font-heading text-display-lg-mobile font-semibold text-landing-text md:text-display-lg"
          >
            Frequently asked questions
          </h2>
        </div>

        <div className="flex flex-col gap-gutter-sm">
          {faqs.map(({ question, answer }) => (
            <details
              key={question}
              className="group overflow-hidden rounded-card border border-white/10 bg-landing-surface"
            >
              <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md text-left text-landing-text transition-colors duration-state ease-state hover:text-accent focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                <h3 className="font-heading text-title-md text-landing-text transition-colors duration-state ease-state group-hover:text-accent">
                  {question}
                </h3>
                <Plus
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-landing-text-secondary transition-transform duration-state ease-state group-hover:text-accent group-open:rotate-45 motion-reduce:transition-none"
                />
              </summary>
              <div className="px-gutter-lg pb-gutter-md text-body-md text-landing-text-secondary">
                {answer}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
