import { currentUser } from "@clerk/nextjs/server";
import { CalendarDays, Layers, Mail, UserRound } from "lucide-react";
import { redirect } from "next/navigation";
import ManageAccountButton from "@/components/settings/manage-account-button";
import PlanSwitcher from "@/components/settings/plan-switcher";
import { getEffectivePlanForUser } from "@/lib/entitlements";
import type { PlanId } from "@/lib/plans";
import { parsePlanId } from "@/lib/plan-selection";

type SettingsPageProps = {
  searchParams: Promise<{
    plan?: string | string[];
    planSetup?: string | string[];
  }>;
};

function formatAccountCreatedAt(createdAt: number | null) {
  if (!createdAt) return null;

  const accountCreatedAt = new Date(createdAt);

  if (Number.isNaN(accountCreatedAt.getTime())) return null;

  return accountCreatedAt.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default async function SettingsPage({
  searchParams,
}: SettingsPageProps) {
  const user = await currentUser();

  if (!user) {
    redirect("/sign-in");
  }

  const fullName =
    user.fullName?.trim() ||
    [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
    null;
  const primaryEmail = user.primaryEmailAddress?.emailAddress?.trim() || null;
  const accountCreatedAt = formatAccountCreatedAt(user.createdAt);
  const params = await searchParams;
  const suggestedPlanId = parsePlanId(params.plan);
  const initialPlanSetupFailed = params.planSetup === "failed";

  let currentPlanId: PlanId | null = null;
  try {
    currentPlanId = (await getEffectivePlanForUser(user.id)).id;
  } catch {
    currentPlanId = null;
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-section px-page-margin py-gutter-lg lg:py-gutter-xl">
      <header className="max-w-2xl space-y-gutter-xs">
        <h1 className="font-heading text-headline-lg text-text">Settings</h1>
        <p className="text-body-md text-text-secondary">
          Manage your account details and sign-in settings.
        </p>
      </header>

      <section
        aria-labelledby="profile-settings-heading"
        className="overflow-hidden rounded-card border border-border bg-surface-1 shadow-e1"
      >
        <div className="flex items-center gap-gutter-md border-b border-divider p-gutter-lg">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-border bg-accent-subtle text-on-accent-subtle">
            <UserRound aria-hidden="true" className="h-5 w-5" />
          </span>
          <h2
            id="profile-settings-heading"
            className="min-w-0 font-heading text-title-md text-text"
          >
            Profile
          </h2>
        </div>

        <dl className="grid grid-cols-1 gap-gutter-md p-gutter-lg md:grid-cols-2 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-gutter-xs rounded-control border border-border bg-surface-2 p-gutter-md">
            <dt className="flex items-center gap-gutter-sm text-label-md uppercase tracking-wider text-text-secondary">
              <UserRound aria-hidden="true" className="h-4 w-4 shrink-0" />
              Full name
            </dt>
            <dd
              className={`break-words text-body-md ${
                fullName ? "text-text" : "text-text-secondary"
              }`}
            >
              {fullName ?? "Not provided"}
            </dd>
          </div>

          <div className="flex min-w-0 flex-col gap-gutter-xs rounded-control border border-border bg-surface-2 p-gutter-md">
            <dt className="flex items-center gap-gutter-sm text-label-md uppercase tracking-wider text-text-secondary">
              <Mail aria-hidden="true" className="h-4 w-4 shrink-0" />
              Primary email
            </dt>
            <dd
              className={`break-words text-body-md ${
                primaryEmail ? "text-text" : "text-text-secondary"
              }`}
            >
              {primaryEmail ?? "Not provided"}
            </dd>
          </div>

          <div className="flex min-w-0 flex-col gap-gutter-xs rounded-control border border-border bg-surface-2 p-gutter-md">
            <dt className="flex items-center gap-gutter-sm text-label-md uppercase tracking-wider text-text-secondary">
              <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
              Member since
            </dt>
            <dd
              className={`break-words text-body-md ${
                accountCreatedAt ? "text-text" : "text-text-secondary"
              }`}
            >
              {accountCreatedAt ?? "Not available"}
            </dd>
          </div>
        </dl>
      </section>

      <section
        aria-labelledby="plan-settings-heading"
        className="overflow-hidden rounded-card border border-border bg-surface-1 shadow-e1"
      >
        <div className="flex items-center gap-gutter-md border-b border-divider p-gutter-lg">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-border bg-accent-subtle text-on-accent-subtle">
            <Layers aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2
              id="plan-settings-heading"
              className="font-heading text-title-md text-text"
            >
              Plan
            </h2>
            <p className="mt-gutter-xs text-body-sm text-text-secondary">
              Switch between Free and Pro at any time. Billing is not
              integrated, so switching plans does not collect payment.
            </p>
          </div>
        </div>

        <div className="p-gutter-lg">
          {currentPlanId ? (
            <PlanSwitcher
              initialPlanId={currentPlanId}
              suggestedPlanId={suggestedPlanId ?? undefined}
              initialPlanSetupFailed={initialPlanSetupFailed}
            />
          ) : (
            <p role="alert" className="text-body-sm text-error">
              Plan details are temporarily unavailable. Please try again later.
            </p>
          )}
        </div>
      </section>

      <section
        aria-labelledby="manage-account-heading"
        className="rounded-card border border-border bg-surface-1 p-gutter-lg shadow-e1"
      >
        <div className="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2
              id="manage-account-heading"
              className="font-heading text-title-md text-text"
            >
              Manage account
            </h2>
            <p className="mt-gutter-xs text-body-sm text-text-secondary">
              Update your name, email, password, and connected accounts.
            </p>
          </div>
          <ManageAccountButton />
        </div>
      </section>
    </div>
  );
}
