"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  Clock3,
  Loader2,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { refreshCurrentUsage } from "@/actions/usage-actions";
import {
  createRefreshCoalescer,
  formatUsageMinutes,
  formatUsageResetLabel,
  getCommittedUsageMs,
  getCommittedUsageMinutes,
  getUsageProgressPercent,
  getWholeUsageMinutes,
  isUsageExhausted,
  shouldAutoRefreshUsage,
  USAGE_REFRESH_EVENT,
  USAGE_REFRESH_STALE_MS,
  type RefreshCoalescer,
  type UsageDisplaySnapshot,
} from "@/lib/usage-display";
import { cn } from "@/lib/utils";

const cardClassName =
  "min-w-0 rounded-card border border-border bg-surface-1 p-gutter-md shadow-e1";

const footerActionClassName =
  "inline-flex min-h-touch-target shrink-0 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-control border border-border bg-surface-2 px-gutter-sm text-label-sm text-text transition-colors duration-state ease-state hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:min-h-control";

const RESET_LABEL_SUFFIX = " at 00:00 UTC";

export function SidebarUsageCardSkeleton() {
  return (
    <section
      aria-label="Monthly processing usage"
      aria-busy="true"
      className={cardClassName}
    >
      <div
        aria-hidden="true"
        className="flex items-center justify-between gap-gutter-sm"
      >
        <div className="h-4 w-28 rounded-full bg-surface-3" />
        <div className="h-5 w-12 rounded-full bg-surface-3" />
      </div>
      <div
        aria-hidden="true"
        className="mt-gutter-sm h-7 w-32 rounded-control bg-surface-3"
      />
      <div
        aria-hidden="true"
        className="mt-gutter-sm h-1.5 w-full rounded-full bg-surface-3"
      />
      <div
        aria-hidden="true"
        className="mt-gutter-sm flex items-baseline justify-between gap-gutter-sm"
      >
        <div className="h-3 w-20 rounded-full bg-surface-3" />
        <div className="h-3 w-20 rounded-full bg-surface-3" />
      </div>
      <div
        aria-hidden="true"
        className="mt-gutter-xs h-3 w-28 rounded-full bg-surface-3"
      />
      <div
        aria-hidden="true"
        className="mt-gutter-sm flex justify-end border-t border-divider pt-gutter-sm"
      >
        <div className="h-11 w-24 rounded-control bg-surface-3 lg:h-9" />
      </div>
      <span className="sr-only">Loading monthly processing usage</span>
    </section>
  );
}

function UsageHeader({
  headingId,
  planName,
}: Readonly<{ headingId: string; planName?: string }>) {
  return (
    <div className="flex items-center justify-between gap-gutter-sm">
      <div className="flex min-w-0 items-center gap-gutter-xs">
        <Clock3 aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />
        <h2
          id={headingId}
          className="truncate text-label-md text-text-secondary uppercase"
        >
          Monthly processing
        </h2>
      </div>
      {planName ? (
        <span className="shrink-0 rounded-full border border-accent-subtle bg-accent-subtle px-gutter-sm py-gutter-2xs text-label-sm text-on-accent-subtle">
          {planName}
        </span>
      ) : null}
    </div>
  );
}

export default function SidebarUsageCard({
  initialUsage,
}: Readonly<{ initialUsage: UsageDisplaySnapshot | null }>) {
  const pathname = usePathname();
  const headingId = useId();
  const [usage, setUsage] = useState<UsageDisplaySnapshot | null>(initialUsage);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const lastAttemptAtRef = useRef(Date.now());
  const requestIdRef = useRef(0);
  const coalescerRef = useRef<RefreshCoalescer | null>(null);
  const mountedRef = useRef(true);
  const hasHandledInitialPathnameRef = useRef(false);
  const lastPathnameRef = useRef(pathname);

  const performRefresh = useCallback(async () => {
    if (!mountedRef.current) return;

    const requestId = ++requestIdRef.current;
    setIsRefreshing(true);
    setRefreshFailed(false);

    try {
      const result = await refreshCurrentUsage();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;

      if (result.ok) {
        setUsage(result.usage);
        setRefreshFailed(false);
      } else {
        setRefreshFailed(true);
      }
    } catch {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setRefreshFailed(true);
      }
    } finally {
      if (requestId === requestIdRef.current) {
        lastAttemptAtRef.current = Date.now();
        if (mountedRef.current) setIsRefreshing(false);
      }
    }
  }, []);

  if (coalescerRef.current === null) {
    coalescerRef.current = createRefreshCoalescer(performRefresh);
  }

  const refresh = useCallback(() => {
    if (!coalescerRef.current) return Promise.resolve();
    return coalescerRef.current.request();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  const autoRefreshIfStale = useCallback(() => {
    const canRefresh = shouldAutoRefreshUsage({
      isVisible: document.visibilityState === "visible",
      isOnline: navigator.onLine !== false,
      isRefreshing: coalescerRef.current?.isRunning() ?? false,
      lastAttemptAtMs: lastAttemptAtRef.current,
      nowMs: Date.now(),
      staleAfterMs: USAGE_REFRESH_STALE_MS,
      periodEnd: usage?.periodEnd,
    });

    if (canRefresh) void refresh();
  }, [refresh, usage?.periodEnd]);

  useEffect(() => {
    if (!hasHandledInitialPathnameRef.current) {
      hasHandledInitialPathnameRef.current = true;
      lastPathnameRef.current = pathname;
      return;
    }

    if (lastPathnameRef.current === pathname) return;

    lastPathnameRef.current = pathname;
    autoRefreshIfStale();
  }, [pathname, autoRefreshIfStale]);

  useEffect(() => {
    const refreshAfterPlanChange = () => {
      void refresh();
    };

    window.addEventListener("focus", autoRefreshIfStale);
    window.addEventListener("online", autoRefreshIfStale);
    window.addEventListener(USAGE_REFRESH_EVENT, refreshAfterPlanChange);
    document.addEventListener("visibilitychange", autoRefreshIfStale);

    return () => {
      window.removeEventListener("focus", autoRefreshIfStale);
      window.removeEventListener("online", autoRefreshIfStale);
      window.removeEventListener(USAGE_REFRESH_EVENT, refreshAfterPlanChange);
      document.removeEventListener("visibilitychange", autoRefreshIfStale);
    };
  }, [autoRefreshIfStale, refresh]);

  if (!usage) {
    return (
      <section
        aria-labelledby={headingId}
        aria-busy={isRefreshing}
        className={cardClassName}
      >
        <UsageHeader headingId={headingId} />
        <div role="alert">
          <p className="mt-gutter-sm font-heading text-title-md text-text">
            Usage unavailable
          </p>
          <p className="mt-gutter-xs text-body-sm text-text-secondary">
            We couldn&apos;t load your monthly processing usage right now.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={isRefreshing}
          className="mt-gutter-md inline-flex min-h-touch-target w-full items-center justify-center gap-gutter-xs rounded-control border border-border-strong bg-surface-2 px-gutter-md text-label-lg text-text transition-colors duration-state ease-state hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-60"
        >
          {isRefreshing ? (
            <Loader2
              aria-hidden="true"
              className="h-4 w-4 motion-reduce:animate-none motion-safe:animate-spin"
            />
          ) : (
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
          )}
          {isRefreshing ? "Checking usage" : "Retry"}
        </button>
      </section>
    );
  }

  const remainingMinutes = formatUsageMinutes(usage.remainingMs);
  const includedMinutes = formatUsageMinutes(usage.includedMs);
  const committedMinutes = formatUsageMinutes(getCommittedUsageMs(usage));
  const committedWholeMinutes = getCommittedUsageMinutes(usage);
  const includedWholeMinutes = getWholeUsageMinutes(usage.includedMs);
  const progressPercent = getUsageProgressPercent(usage);
  const resetLabel = formatUsageResetLabel(usage.periodEnd);
  const resetDateLabel = resetLabel?.endsWith(RESET_LABEL_SUFFIX)
    ? resetLabel.slice(0, -RESET_LABEL_SUFFIX.length)
    : resetLabel;
  const exhausted = isUsageExhausted(usage);

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={isRefreshing}
      className={cardClassName}
    >
      <UsageHeader headingId={headingId} planName={usage.planName} />

      <p className="mt-gutter-sm flex min-w-0 flex-wrap items-baseline gap-x-gutter-xs gap-y-gutter-2xs">
        <span
          className={cn(
            "font-heading text-headline-lg tabular-nums",
            exhausted ? "text-warning" : "text-text",
          )}
        >
          {remainingMinutes}
        </span>
        <span className="whitespace-nowrap text-label-sm text-text-secondary">
          min remaining
        </span>
      </p>

      {exhausted ? (
        <p className="mt-gutter-xs flex items-start gap-gutter-xs text-label-sm text-warning">
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
          />
          No processing time left this month.
        </p>
      ) : null}

      <div
        role="progressbar"
        aria-label="Monthly processing capacity committed"
        aria-valuemin={0}
        aria-valuemax={Math.max(1, includedWholeMinutes)}
        aria-valuenow={Math.min(
          committedWholeMinutes,
          Math.max(0, includedWholeMinutes),
        )}
        aria-valuetext={`${committedMinutes} of ${includedMinutes} processing minutes committed; ${remainingMinutes} remaining`}
        className="mt-gutter-sm h-1.5 w-full overflow-hidden rounded-full bg-surface-3"
      >
        <div
          aria-hidden="true"
          className={cn(
            "h-full rounded-full transition-[width] duration-state ease-state motion-reduce:transition-none",
            exhausted ? "bg-warning" : "bg-accent-solid",
          )}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="mt-gutter-xs flex flex-wrap items-center justify-between gap-x-gutter-sm gap-y-gutter-2xs text-label-sm text-text-secondary">
        <span className="whitespace-nowrap tabular-nums">
          {committedMinutes} committed
        </span>
        <span className="whitespace-nowrap tabular-nums">
          {includedMinutes} included
        </span>
      </div>

      {resetDateLabel ? (
        <p className="mt-gutter-xs text-label-sm text-text-muted">
          {resetDateLabel}
        </p>
      ) : null}

      {refreshFailed ? (
        <p role="status" className="mt-gutter-xs text-label-sm text-error">
          Couldn&apos;t refresh usage. Your previous balance is still shown.
        </p>
      ) : null}

      <div className="mt-gutter-sm flex items-center justify-end border-t border-divider pt-gutter-sm">
        <Link href="/#pricing" className={footerActionClassName}>
          View plans
          <ArrowUpRight
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-accent"
          />
        </Link>
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {isRefreshing ? "Refreshing monthly processing usage" : ""}
      </span>
    </section>
  );
}
