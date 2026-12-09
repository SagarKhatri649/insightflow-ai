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
      className="scroll-mt-20 border-b border-[#f1f3f5] bg-white py-16 md:py-24"
    >
      <div className="mx-auto max-w-6xl px-6 lg:px-8">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <h2
            id="pricing-heading"
            className="mb-3 text-balance text-2xl font-bold tracking-tight text-[#202124] md:text-3xl lg:text-[32px]"
          >
            Simple, transparent pricing
          </h2>
          <p className="text-pretty text-base leading-relaxed text-[#3c4043]">
            Start free and turn your videos into transcripts, summaries, and
            answers. Paid plans are coming soon.
          </p>
        </div>

        <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-6 md:grid-cols-2 lg:gap-8">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`flex h-full flex-col justify-between rounded-xl bg-white p-7 transition-[border-color,box-shadow] duration-200 md:p-8 ${
                plan.highlighted
                  ? "border border-[#064e3b]/40 shadow-sm ring-1 ring-[#064e3b]/15 hover:border-[#064e3b]/60 hover:shadow-md"
                  : "border border-[#dee1e6] hover:shadow-md"
              }`}
            >
              <div>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h3 className="font-heading text-lg font-semibold text-[#202124]">
                    {plan.name}
                  </h3>
                  {plan.badge && (
                    <span className="whitespace-nowrap rounded-md border border-[#a7f3d0] bg-[#ecfdf5] px-2.5 py-0.5 text-xs font-medium text-[#064e3b]">
                      {plan.badge}
                    </span>
                  )}
                </div>

                <div className="mb-2 flex items-baseline gap-1.5">
                  <span className="font-heading text-4xl font-bold tabular-nums text-[#202124]">
                    {plan.price}
                  </span>
                  <span className="text-sm text-[#5f6368]">/month</span>
                </div>
                <p className="mb-6 text-sm text-[#3c4043]">
                  {plan.description}
                </p>

                <div className="mb-8 border-t border-[#dee1e6] pt-6">
                  <ul className="space-y-3 text-sm text-[#3c4043]">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check
                          aria-hidden="true"
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#10b981]"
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
                  className="inline-flex w-full cursor-not-allowed items-center justify-center whitespace-nowrap rounded-lg border border-[#dee1e6] bg-[#f8faf9] px-5 py-3 font-heading text-sm font-medium text-[#979797]"
                >
                  Coming soon
                </button>
              ) : (
                <Link
                  href="/sign-up"
                  className="inline-flex w-full items-center justify-center whitespace-nowrap rounded-lg bg-[#064e3b] px-5 py-3 font-heading text-sm font-medium text-white shadow-sm transition-[background-color,box-shadow,transform] duration-200 hover:bg-[#075a44] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0"
                >
                  Get started
                </Link>
              )}
            </div>
          ))}
        </div>

        <p
          id="pricing-availability"
          className="mx-auto mt-6 max-w-2xl text-center text-xs leading-5 text-[#5f6368]"
        >
          Paid plans are not available yet. Billing and subscriptions are not
          implemented.
        </p>
      </div>
    </section>
  );
}
