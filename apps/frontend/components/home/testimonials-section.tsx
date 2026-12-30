import TestimonialsMarquee from "@/components/home/testimonials-marquee";

export default function TestimonialsSection() {
  return (
    <section
      id="testimonials"
      className="scroll-mt-20 border-t border-white/10 bg-landing-bg py-section-y"
    >
      <div className="mx-auto max-w-6xl px-page-margin">
        <div className="mx-auto mb-gutter-2xl flex max-w-2xl flex-col gap-gutter-sm text-center">
          <p className="text-label-md font-semibold tracking-wider text-accent uppercase">
            Testimonials
          </p>
          <h2 className="text-balance font-heading text-display-lg-mobile font-semibold text-landing-text md:text-display-lg">
            User Testimonials
          </h2>
          <p className="text-pretty text-body-lg text-landing-text-secondary">
            Designed for students, educators, and professionals working with
            video.
          </p>
        </div>
      </div>

      <TestimonialsMarquee />
    </section>
  );
}
