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
    <section className="border-b border-[#f1f3f5] bg-[#f8faf9] py-16 md:py-20">
      <div className="mx-auto max-w-6xl px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#064e3b]">
            Who it&apos;s for
          </p>
          <h2 className="text-balance text-2xl font-bold tracking-tight text-[#202124] md:text-3xl lg:text-[32px]">
            Built for anyone learning from video.
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {audiences.map(({ Icon, label }) => (
            <div
              key={label}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#dee1e6] bg-white px-3 py-4 font-heading text-sm font-semibold text-[#202124] transition-[border-color,box-shadow] duration-200 last:col-span-2 hover:border-[#10b981]/60 hover:shadow-sm sm:last:col-span-1 md:text-base"
            >
              <Icon
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-[#064e3b]"
              />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
