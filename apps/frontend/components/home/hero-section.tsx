import { ArrowRight, Play } from "lucide-react";
import Link from "next/link";

export default function HeroSection() {
  return (
    <section className="bg-[#064e3b] py-16 text-white md:py-24">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
        <div className="flex flex-col items-start gap-6 lg:col-span-6">
          <Link
            href="/#Features"
            className="inline-flex items-center whitespace-nowrap rounded-md border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#064e3b]"
          >
            VIDEO TO INSIGHTS
          </Link>
          <h1 className="text-balance text-3xl font-bold leading-[1.2] tracking-tight md:text-[48px]">
            Turn long videos into useful insights in minutes.
          </h1>
          <p className="max-w-lg text-pretty text-base leading-relaxed text-emerald-50/90 md:text-lg">
            Upload a video to generate a transcript, summary, key insights, and
            notes in one workspace.
          </p>
          <div className="pt-1">
            <Link
              href="/upload"
              className="group inline-flex items-center gap-2.5 whitespace-nowrap rounded-lg bg-white px-6 py-3.5 font-heading text-sm font-semibold text-[#064e3b] shadow-sm transition-[background-color,box-shadow,transform] duration-200 hover:bg-[#ecfdf5] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#064e3b] motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 md:text-base"
            >
              Upload a Video
              <ArrowRight
                aria-hidden="true"
                className="h-4 w-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5"
              />
            </Link>
          </div>
        </div>

        <div className="w-full lg:col-span-6">
          <div className="w-full rounded-xl border border-white/15 bg-black/25 p-5 shadow-xl md:p-6">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-[#10b981]"
                />
                <span className="truncate font-heading text-sm font-semibold text-white">
                  InsightFlow
                </span>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-100">
                AI-powered
              </span>
            </div>

            <div className="mb-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              <div className="flex min-h-[188px] flex-col justify-between rounded-lg border border-white/10 bg-[#064e3b]/80 p-4 sm:col-span-6">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-200/90">
                  Video preview
                </span>
                <div className="flex flex-1 items-center justify-center py-5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-white/15">
                    <Play
                      aria-hidden="true"
                      className="ml-0.5 h-5 w-5 fill-white text-white"
                    />
                  </div>
                </div>
                <div aria-hidden="true" className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div className="h-full w-2/5 rounded-full bg-[#10b981]" />
                  </div>
                  <div className="h-1.5 w-2/3 rounded-full bg-white/10" />
                </div>
              </div>

              <div className="flex flex-col gap-3.5 sm:col-span-6">
                <div className="rounded-lg border border-white/10 bg-[#064e3b]/80 p-3.5">
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/90">
                    Summary
                  </div>
                  <div aria-hidden="true" className="space-y-2">
                    <div className="h-2 w-full rounded-full bg-white/20" />
                    <div className="h-2 w-full rounded-full bg-white/20" />
                    <div className="h-2 w-4/5 rounded-full bg-white/20" />
                  </div>
                </div>

                <div className="flex-1 rounded-lg border border-white/10 bg-[#064e3b]/80 p-3.5">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/90">
                    Key insights
                  </div>
                  <div aria-hidden="true" className="space-y-1.5">
                    <div className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10b981]" />
                      <span className="h-2 flex-1 rounded-full bg-white/20" />
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10b981]" />
                      <span className="h-2 w-5/6 rounded-full bg-white/20" />
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10b981]" />
                      <span className="h-2 w-4/6 rounded-full bg-white/20" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#064e3b]/80 p-3.5">
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/90">
                Transcript preview
              </div>
              <div aria-hidden="true" className="space-y-2">
                <div className="h-2 w-full rounded-full bg-white/20" />
                <div className="h-2 w-11/12 rounded-full bg-white/20" />
                <div className="h-2 w-3/4 rounded-full bg-white/20" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
