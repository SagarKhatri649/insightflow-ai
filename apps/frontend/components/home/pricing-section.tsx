import { Check } from "lucide-react";
import Link from "next/link";

type Plan = {
  name: string;
  badge?: string;
  price: string;
  description: string;
  features: string[];
  highlighted?: boolean;
};

const plans: Plan[] = [
  {
    name: "Free",
    price: "$0",
    description: "Start free and turn your first videos into clear insights.",
    features: [
      "3 videos per month",
      "AI transcription",
      "AI summaries and key takeaways",
      "Chat with your transcript",
      "Transcript download and PDF export where supported",
    ],
  },
  {
    name: "Pro",
    badge: "For power users",
    price: "$5",
    description: "For people who work with video regularly.",
    features: [
      "Everything in Free",
      "AI transcription",
      "AI summaries and key takeaways",
      "Chat with your transcript",
      "Transcript download and PDF export where supported",
    ],
    highlighted: true,
  },
];

export default function PricingSection() {
  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="scroll-mt-20 border-t border-white/10 bg-landing-bg py-section-y"
    >
      <div className="mx-auto max-w-6xl px-page-margin">
        <div className="mx-auto mb-gutter-2xl max-w-2xl text-center">
          <h2
            id="pricing-heading"
            className="mb-gutter-sm text-balance font-heading text-display-lg-mobile font-semibold text-landing-text md:text-display-lg"
          >
            Simple, transparent pricing
          </h2>
          <p className="text-pretty text-body-lg text-landing-text-secondary">
            Start free and turn your videos into transcripts, summaries, and
            answers. Paid plans are coming soon.
          </p>
        </div>

        <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-gutter-lg md:grid-cols-2">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`flex h-full flex-col justify-between rounded-panel border p-gutter-xl ${
                plan.highlighted
                  ? "border-accent/40 bg-landing-surface-high"
                  : "border-white/10 bg-landing-surface"
              }`}
            >
              <div>
                <div className="mb-gutter-md flex items-center justify-between gap-gutter-sm">
                  <h3 className="font-heading text-headline-md text-landing-text">
                    {plan.name}
                  </h3>
                  {plan.badge && (
                    <span className="whitespace-nowrap rounded-full border border-accent/30 bg-accent/10 px-gutter-sm py-gutter-2xs text-label-md font-medium text-accent">
                      {plan.badge}
                    </span>
                  )}
                </div>

                <div className="mb-gutter-sm flex items-baseline gap-gutter-xs">
                  <span className="font-heading text-display-lg font-semibold tabular-nums text-landing-text">
                    {plan.price}
                  </span>
                  <span className="text-body-sm text-landing-text-secondary">
                    /month
                  </span>
                </div>
                <p className="mb-gutter-lg text-body-sm text-landing-text-secondary">
                  {plan.description}
                </p>

                <div className="mb-gutter-xl border-t border-white/10 pt-gutter-lg">
                  <ul className="space-y-3 text-body-sm text-landing-text-secondary">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check
                          aria-hidden="true"
                          className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {plan.highlighted ? (
                <button
                  type="button"
                  disabled
                  aria-describedby="pricing-availability"
                  className="inline-flex w-full cursor-not-allowed items-center justify-center whitespace-nowrap rounded-control border border-white/10 bg-landing-bg px-5 py-3 font-heading text-label-lg font-medium text-landing-text-muted"
                >
                  Coming soon
                </button>
              ) : (
                <Link
                  href="/sign-up"
                  className="inline-flex w-full items-center justify-center whitespace-nowrap rounded-control bg-primary px-5 py-3 font-heading text-label-lg font-medium text-primary-foreground shadow-e2 transition-[background-color,box-shadow,transform] duration-200 hover:bg-accent-solid-hover hover:shadow-e3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0"
                >
                  Get started
                </Link>
              )}
            </div>
          ))}
        </div>

        <p
          id="pricing-availability"
          className="mx-auto mt-gutter-lg max-w-2xl text-center text-body-sm text-landing-text-secondary"
        >
          Paid plans are not available yet. Billing and subscriptions are not
          implemented.
        </p>
      </div>
    </section>
  );
}
