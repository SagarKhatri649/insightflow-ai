"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";

// Routes with essential auth, upload, or workspace controls that the fixed
// notice could otherwise cover on small screens.
const hiddenRoutes = [
  "/sign-in",
  "/sign-up",
  "/auth/complete",
  "/upload",
  "/videos",
];

function shouldShowPrivacyNotice(pathname: string) {
  if (pathname.startsWith("/posts/")) return false;

  return !hiddenRoutes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/**
 * Informational notice about technologies used by InsightFlow. Dismissal is
 * held in component state only; it resets on a full page load.
 */
export default function PrivacyNotice() {
  const pathname = usePathname() ?? "";
  const [isDismissed, setIsDismissed] = useState(false);

  if (isDismissed || !shouldShowPrivacyNotice(pathname)) {
    return null;
  }

  return (
    <>
      <div
        aria-hidden="true"
        className="h-32 sm:h-24"
        data-privacy-notice-spacer
      />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center p-page-margin sm:justify-end">
        <aside
          aria-label="Privacy notice"
          className="pointer-events-auto w-full max-w-[26rem] rounded-card border border-border bg-surface-3 px-gutter-md py-gutter-sm text-text shadow-e2"
          data-privacy-notice
        >
          <div className="flex items-center gap-gutter-sm">
            <p className="min-w-0 flex-1 text-body-sm text-text-secondary">
              Some technologies InsightFlow uses are essential for secure
              sign-in and core app features. Learn more in our{" "}
              <Link
                href="/privacy"
                className="rounded-sm font-medium text-accent underline decoration-accent/50 underline-offset-4 transition-colors duration-state ease-state hover:decoration-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Privacy Policy
              </Link>
              .
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="px-gutter-sm text-label-sm"
              onClick={() => setIsDismissed(true)}
            >
              Got it
            </Button>
          </div>
        </aside>
      </div>
    </>
  );
}
