import { Upload } from "lucide-react";
import Link from "next/link";

export default function CTASection() {
  return (
    <section className="border-t border-white/10 bg-landing-bg py-section-y">
      <div className="mx-auto max-w-5xl px-page-margin">
        <div className="relative flex flex-col items-center gap-gutter-md overflow-hidden rounded-panel border border-white/10 bg-landing-surface p-gutter-xl text-center md:p-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,color-mix(in_srgb,var(--color-accent-solid)_12%,transparent),transparent_72%)]"
          />
          <h2 className="relative max-w-2xl text-balance font-heading text-display-lg-mobile font-semibold text-landing-text md:text-display-lg">
            Stop replaying. Start extracting what matters.
          </h2>
          <p className="relative max-w-xl text-pretty text-body-lg text-landing-text-secondary">
            Upload your next video and get the transcript, summary, and key
            insights you need in minutes.
          </p>
          <Link
            href="/upload"
            className="relative inline-flex items-center justify-center gap-gutter-sm whitespace-nowrap rounded-control bg-primary px-gutter-lg py-3 font-heading text-label-lg font-medium text-primary-foreground shadow-e2 transition-[background-color,box-shadow,transform] duration-200 hover:bg-accent-solid-hover hover:shadow-e3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0"
          >
            Upload a Video
            <Upload aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
