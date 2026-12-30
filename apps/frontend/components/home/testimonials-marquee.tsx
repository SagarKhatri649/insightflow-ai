const testimonials = [
  {
    name: "Alex Morgan",
    role: "Student",
    initials: "AM",
    quote:
      "InsightFlow turns long lectures into clear summaries. I spend less time taking notes and more time learning.",
  },
  {
    name: "Sofia Rivera",
    role: "Educator",
    initials: "SR",
    quote:
      "I can turn recorded lessons into structured notes quickly. Reviewing and preparing materials feels much easier.",
  },
  {
    name: "Jordan Lee",
    role: "Professional",
    initials: "JL",
    quote:
      "InsightFlow helps me extract key points from long meetings without replaying the entire recording.",
  },
  {
    name: "Kai Patel",
    role: "Content Creator",
    initials: "KP",
    quote:
      "Getting a transcript and summary in one place makes researching video content more efficient.",
  },
];

// Two identical halves of four sequences keep the loop seamless on wide screens.
const marqueeSequenceCount = 8;

function TestimonialCard({
  name,
  role,
  initials,
  quote,
}: (typeof testimonials)[number]) {
  return (
    <article className="flex h-full flex-col gap-gutter-md rounded-panel border border-white/10 bg-landing-surface p-gutter-lg motion-safe:w-72 motion-safe:shrink-0 sm:motion-safe:w-80">
      <blockquote className="text-pretty text-body-md text-landing-text">
        &ldquo;{quote}&rdquo;
      </blockquote>
      <div className="mt-auto flex items-center gap-gutter-sm">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-landing-surface-elevated font-heading text-label-lg font-semibold text-landing-text"
        >
          {initials}
        </span>
        <div>
          <p className="font-heading text-title-md text-landing-text">{name}</p>
          <p className="text-body-sm text-landing-text-secondary">{role}</p>
        </div>
      </div>
    </article>
  );
}

export default function TestimonialsMarquee() {
  return (
    <div className="testimonials-viewport w-full motion-safe:overflow-hidden">
      <div className="testimonials-track motion-safe:flex motion-safe:w-max">
        {Array.from({ length: marqueeSequenceCount }, (_, index) => (
          <div
            key={index}
            aria-hidden={index === 0 ? undefined : "true"}
            className={
              index === 0
                ? "grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-4 motion-safe:flex motion-safe:w-max motion-safe:items-stretch motion-safe:pr-gutter-lg"
                : "hidden gap-gutter-lg motion-safe:flex motion-safe:w-max motion-safe:items-stretch motion-safe:pr-gutter-lg"
            }
          >
            {testimonials.map((testimonial) => (
              <TestimonialCard key={testimonial.name} {...testimonial} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
