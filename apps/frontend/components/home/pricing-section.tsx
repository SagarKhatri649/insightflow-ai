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
      className="scroll-mt-24 bg-white py-20 md:py-24"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="pricing-heading"
            className="text-2xl font-extrabold leading-snug tracking-tight text-[#202124] md:text-3xl lg:text-4xl"
          >
            Simple, transparent pricing
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#3c4043] md:text-lg">
            Start free and turn your videos into transcripts, summaries, and
            answers. Paid plans are coming soon.
          </p>
        </div>

        <div className="mx-auto mt-12 grid max-w-4xl grid-cols-1 gap-6 md:mt-14 md:grid-cols-2">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`flex h-full flex-col rounded-xl border bg-white p-6 shadow-sm transition-shadow duration-200 hover:shadow-md sm:p-8 ${
                plan.highlighted ? "border-[#064e3b]" : "border-[#dee1e6]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-heading text-lg font-bold text-[#064e3b]">
                  {plan.name}
                </h3>
                {plan.badge && (
                  <span className="inline-flex items-center rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-2.5 py-0.5 text-xs font-semibold text-[#064e3b]">
                    {plan.badge}
                  </span>
                )}
              </div>

              <p className="mt-4 flex items-baseline gap-1">
                <span className="font-heading text-4xl font-bold tracking-tight text-[#202124]">
                  {plan.price}
                </span>
                <span className="text-sm font-medium text-[#5f6368]">
                  /month
                </span>
              </p>

              <p className="mt-2 text-sm leading-6 text-[#5f6368]">
                {plan.description}
              </p>

              <ul className="mt-6 flex-1 space-y-3 border-t border-[#dee1e6] pt-6">
                {plan.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-2.5 text-sm leading-6 text-[#3c4043]"
                  >
                    <Check
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#10b981]"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8">
                {plan.highlighted ? (
                  <button
                    type="button"
                    disabled
                    aria-describedby="pricing-availability"
                    className="inline-flex h-11 w-full cursor-not-allowed items-center justify-center rounded-lg border border-[#dee1e6] bg-[#f8faf9] px-5 font-heading text-sm font-semibold text-[#979797]"
                  >
                    Coming soon
                  </button>
                ) : (
                  <Link
                    href="/sign-up"
                    className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#064e3b] px-5 font-heading text-sm font-bold text-white shadow-sm transition-colors duration-200 hover:bg-[#04382b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2"
                  >
                    Get started
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>

        <p
          id="pricing-availability"
          className="mx-auto mt-8 max-w-2xl text-center text-xs leading-5 text-[#5f6368]"
        >
          Paid plans are not available yet. Billing and subscriptions are not
          implemented.
        </p>
      </div>
    </section>
  );
}
