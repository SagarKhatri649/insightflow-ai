import { Upload } from "lucide-react";
import Link from "next/link";

export default function CTASection() {
  return (
    <section className="bg-[#064e3b] py-16 text-white md:py-20">
      <div className="mx-auto max-w-5xl px-6 lg:px-8">
        <div className="flex flex-col items-center rounded-2xl border border-white/15 bg-black/25 px-6 py-12 text-center md:px-12 md:py-14">
          <h2 className="mb-4 max-w-2xl text-balance text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[32px]">
            Stop replaying. Start extracting what matters.
          </h2>
          <p className="mb-8 max-w-xl text-pretty text-base leading-relaxed text-emerald-50/90">
            Upload your next video and get the transcript, summary, and key
            insights you need in minutes.
          </p>
          <Link
            href="/upload"
            className="inline-flex items-center gap-2.5 whitespace-nowrap rounded-lg bg-white px-6 py-3.5 font-heading text-sm font-semibold text-[#064e3b] shadow-sm transition-[background-color,box-shadow,transform] duration-200 hover:bg-[#ecfdf5] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#064e3b] motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 md:text-base"
          >
            Upload a Video
            <Upload aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
