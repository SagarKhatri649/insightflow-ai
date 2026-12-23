import Link from "next/link";
import LegalPageLayout from "@/components/common/legal-page-layout";

export const metadata = {
  title: "Contact InsightFlow",
  description:
    "Get help with your InsightFlow account, uploads, and workspace.",
};

export default function ContactPage() {
  return (
    <LegalPageLayout
      eyebrow="Get in touch"
      title="Contact InsightFlow"
      description="We are here to help with account questions, upload issues, privacy requests, and feedback about your workspace."
      updated="November 6, 2026"
    >
      <div className="not-prose mb-gutter-2xl grid gap-gutter-md sm:grid-cols-2">
        <a
          href="mailto:insightflowai@gmail.com"
          className="group rounded-panel border border-white/10 bg-landing-surface p-gutter-xl transition-colors duration-state ease-state hover:border-accent/40 hover:bg-landing-surface-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-bg"
        >
          <p className="mb-gutter-sm text-label-md font-semibold uppercase tracking-wider text-accent">
            Email support
          </p>
          <p className="break-all font-heading text-headline-md font-semibold text-landing-text transition-colors duration-state ease-state group-hover:text-accent group-hover:underline group-hover:underline-offset-4">
            insightflowai@gmail.com
          </p>
          <p className="mt-gutter-sm text-body-md leading-6 text-landing-text-secondary">
            Send us the details of your question and we will review it.
          </p>
        </a>
        <div className="rounded-panel border border-white/10 bg-landing-surface p-gutter-xl">
          <p className="mb-gutter-sm text-label-md font-semibold uppercase tracking-wider text-accent">
            Helpful details
          </p>
          <p className="text-body-md leading-6 text-landing-text-secondary">
            Include the account email you use with InsightFlow, the workspace
            item involved, and any error message that appeared. Please do not
            send passwords or API keys.
          </p>
        </div>
      </div>

      <h2>What can we help with?</h2>
      <ul>
        <li>Account access and sign-in questions.</li>
        <li>Upload, transcription, or summary problems.</li>
        <li>Questions about transcripts, insights, or workspace data.</li>
        <li>Privacy, data deletion, or content concerns.</li>
        <li>Product feedback and partnership inquiries.</li>
      </ul>

      <h2>Explore InsightFlow</h2>
      <p>
        If you are ready to try the product, you can return to the{" "}
        <Link
          href="/"
          className="rounded-sm font-semibold text-accent underline underline-offset-4 transition-colors duration-state ease-state hover:text-landing-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          InsightFlow home page
        </Link>
        .
      </p>
    </LegalPageLayout>
  );
}
