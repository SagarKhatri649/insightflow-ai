"use client";

import { SignedIn, SignedOut } from "@clerk/nextjs";
import Link from "next/link";

import type { PlanId } from "@/lib/plans";
import { buildAuthPath, buildSettingsPlanPath } from "@/lib/plan-selection";

const ctaClassName =
  "inline-flex w-full items-center justify-center whitespace-nowrap rounded-control bg-primary px-5 py-3 font-heading text-label-lg font-medium text-primary-foreground shadow-e2 transition-[background-color,box-shadow,transform] duration-200 hover:bg-accent-solid-hover hover:shadow-e3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0";

export default function PricingPlanCta({ planId }: { planId: PlanId }) {
  return (
    <>
      <SignedOut>
        <Link href={buildAuthPath("sign-up", planId)} className={ctaClassName}>
          Get Started
        </Link>
      </SignedOut>
      <SignedIn>
        <Link href={buildSettingsPlanPath(planId)} className={ctaClassName}>
          View Plan
        </Link>
      </SignedIn>
    </>
  );
}
