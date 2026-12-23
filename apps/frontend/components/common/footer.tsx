"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const landingChromeRoutes = new Set([
  "/",
  "/privacy",
  "/terms",
  "/contact",
  "/sign-in",
  "/sign-up",
]);

const footerLinkClass =
  "inline-flex items-center rounded-sm py-1 transition-colors duration-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ecfdf5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#064e3b]";

const landingFooterLinkClass =
  "inline-flex items-center rounded-sm text-body-sm text-landing-text-secondary transition-colors duration-state ease-state hover:text-landing-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-bg";

const landingColumnHeadingClass =
  "text-label-md font-semibold tracking-wider text-landing-text uppercase";

const productLinks = [
  { href: "/#Features", label: "Features" },
  { href: "/#how-to-use", label: "How To Use" },
  { href: "/#pricing", label: "Pricing" },
];

const legalLinks = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

export default function Footer() {
  const pathname = usePathname();

  if (landingChromeRoutes.has(pathname)) {
    return (
      <footer className="border-t border-white/10 bg-landing-bg py-12">
        <div className="mx-auto max-w-6xl px-page-margin">
          <nav
            aria-label="Footer"
            className="grid grid-cols-1 gap-gutter-xl border-b border-white/10 pb-10 md:grid-cols-12"
          >
            <div className="flex flex-col gap-gutter-sm md:col-span-5">
              <Link
                href="/"
                aria-label="InsightFlow Home"
                className="inline-flex items-center gap-gutter-sm self-start rounded-sm text-landing-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-bg"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-control border border-white/10 bg-landing-surface-high">
                  <img
                    src="/breezeWhite.svg"
                    alt=""
                    aria-hidden="true"
                    className="h-4 w-4"
                  />
                </span>
                <span className="font-heading text-title-md tracking-tight">
                  InsightFlow
                </span>
              </Link>
              <p className="max-w-sm text-body-sm text-landing-text-muted">
                Turn videos into accurate transcripts, structured summaries,
                timestamps, and transcript-grounded answers.
              </p>
            </div>

            <div className="flex flex-col gap-gutter-sm md:col-span-2">
              <span className={landingColumnHeadingClass}>Product</span>
              {productLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`${landingFooterLinkClass} self-start`}
                >
                  {link.label}
                </Link>
              ))}
            </div>

            <div className="flex flex-col gap-gutter-sm md:col-span-2">
              <span className={landingColumnHeadingClass}>Legal</span>
              {legalLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`${landingFooterLinkClass} self-start`}
                >
                  {link.label}
                </Link>
              ))}
            </div>

            <div className="flex flex-col gap-gutter-sm md:col-span-3">
              <span className={landingColumnHeadingClass}>Contact</span>
              <Link
                href="/contact"
                className={`${landingFooterLinkClass} self-start`}
              >
                Contact InsightFlow
              </Link>
            </div>
          </nav>

          <div className="flex flex-col items-center justify-between gap-gutter-sm pt-gutter-lg sm:flex-row">
            <p className="text-body-sm text-landing-text-muted">
              © {new Date().getFullYear()} InsightFlow. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-white/15 bg-[#064e3b] px-6 py-8 text-xs text-emerald-100/80 lg:px-8 md:text-sm">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 md:flex-row">
        <p className="font-medium text-emerald-50">
          © {new Date().getFullYear()} InsightFlow. All rights reserved.
        </p>
        <p className="text-emerald-200/75">
          Video insights, without the extra hours.
        </p>
        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center justify-center gap-6"
        >
          <Link href="/privacy" className={footerLinkClass}>
            Privacy
          </Link>
          <Link href="/terms" className={footerLinkClass}>
            Terms
          </Link>
          <Link href="/contact" className={footerLinkClass}>
            Contact
          </Link>
        </nav>
      </div>
    </footer>
  );
}
