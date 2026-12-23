import { Briefcase, GraduationCap, Search, Users, Video } from "lucide-react";

const audiences = [
  { Icon: GraduationCap, label: "Students" },
  { Icon: Briefcase, label: "Professionals" },
  { Icon: Video, label: "Content creators" },
  { Icon: Search, label: "Researchers" },
  { Icon: Users, label: "Teams" },
];

export default function WhoItsForSection() {
  return (
    <section className="border-t border-white/10 bg-landing-bg py-section-y">
      <div className="mx-auto max-w-6xl px-page-margin">
        <div className="mx-auto mb-gutter-2xl flex max-w-2xl flex-col gap-gutter-sm text-center">
          <p className="text-label-md font-semibold tracking-wider text-accent uppercase">
            Who it&apos;s for
          </p>
          <h2 className="text-balance font-heading text-display-lg-mobile font-semibold text-landing-text md:text-display-lg">
            Built for anyone learning from video.
          </h2>
        </div>

        <div className="grid grid-cols-2 items-stretch gap-gutter-lg sm:grid-cols-3 lg:grid-cols-5">
          {audiences.map(({ Icon, label }) => (
            <div
              key={label}
              className="flex h-full flex-col gap-gutter-sm rounded-panel border border-white/10 bg-landing-surface p-gutter-lg last:col-span-2 sm:last:col-span-1"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-control border border-white/10 bg-landing-surface-elevated text-accent">
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              </div>
              <h3 className="font-heading text-headline-md text-landing-text">
                {label}
              </h3>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
