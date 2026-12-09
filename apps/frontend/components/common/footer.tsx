import Link from "next/link";

const footerLinkClass =
  "inline-flex items-center rounded-sm py-1 transition-colors duration-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ecfdf5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#064e3b]";

export default function Footer() {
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
