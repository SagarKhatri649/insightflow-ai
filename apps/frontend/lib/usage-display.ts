import { PLAN_CATALOG, PLAN_IDS } from "./plans";

export const MS_PER_USAGE_MINUTE = 60_000;
export const USAGE_REFRESH_STALE_MS = 60_000;
export const USAGE_REFRESH_EVENT = "insightflow:usage-refresh";

export type RefreshCoalescer = {
  readonly request: () => Promise<void>;
  readonly isRunning: () => boolean;
};

/**
 * Serializes async refresh work. A request made while a run is active is
 * queued as one follow-up run after the active run settles; repeated queued
 * requests collapse into that single follow-up. A failed run releases the
 * lock so a later request can retry.
 */
export function createRefreshCoalescer(
  runOnce: () => Promise<void>,
): RefreshCoalescer {
  let active: Promise<void> | null = null;
  let pending = false;

  async function drain(): Promise<void> {
    try {
      await runOnce();
      while (pending) {
        pending = false;
        await runOnce();
      }
    } finally {
      active = null;
      pending = false;
    }
  }

  return {
    request() {
      if (active) {
        pending = true;
        return active;
      }
      active = drain();
      return active;
    },
    isRunning() {
      return active !== null;
    },
  };
}

const utcDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const wholeMinutesFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

/** The processing-usage fields needed to build the sidebar display DTO. */
export type UsageBalanceForDisplay = {
  readonly planId: string;
  readonly includedMs: number;
  readonly reservedMs: number;
  readonly consumedMs: number;
  readonly remainingMs: number;
  readonly periodEnd: string;
};

/** Minimal, client-safe snapshot. It intentionally excludes user and period IDs. */
export type UsageDisplaySnapshot = {
  readonly planName: string;
  readonly includedMs: number;
  readonly reservedMs: number;
  readonly consumedMs: number;
  readonly remainingMs: number;
  readonly periodEnd: string;
};

export type UsageStalenessInput = {
  readonly lastAttemptAtMs: number | null;
  readonly nowMs: number;
  readonly staleAfterMs: number;
  readonly periodEnd: string | null | undefined;
};

export type UsageAutoRefreshInput = UsageStalenessInput & {
  readonly isVisible: boolean;
  readonly isOnline: boolean;
  readonly isRefreshing: boolean;
};

function nonNegativeMs(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Resolves a known plan ID to its catalog label without inferring entitlement. */
export function getUsagePlanName(planId: string): string {
  const knownPlanId = PLAN_IDS.find((candidate) => candidate === planId);
  return knownPlanId ? PLAN_CATALOG[knownPlanId].name : "Current plan";
}

/** Maps the server-only balance to the fields the client card may receive. */
export function toUsageDisplaySnapshot(
  balance: UsageBalanceForDisplay,
): UsageDisplaySnapshot {
  return {
    planName: getUsagePlanName(balance.planId),
    includedMs: balance.includedMs,
    reservedMs: balance.reservedMs,
    consumedMs: balance.consumedMs,
    remainingMs: balance.remainingMs,
    periodEnd: balance.periodEnd,
  };
}

/** Ledger amounts are whole-minute multiples; presentation never changes enforcement. */
export function getWholeUsageMinutes(ms: number): number {
  return Math.round(nonNegativeMs(ms) / MS_PER_USAGE_MINUTE);
}

export function formatUsageMinutes(ms: number): string {
  return wholeMinutesFormatter.format(getWholeUsageMinutes(ms));
}

/** Capacity already committed is consumed plus currently reserved processing. */
export function getCommittedUsageMs(
  usage: Pick<UsageDisplaySnapshot, "consumedMs" | "reservedMs">,
): number {
  return nonNegativeMs(usage.consumedMs) + nonNegativeMs(usage.reservedMs);
}

export function getCommittedUsageMinutes(
  usage: Pick<UsageDisplaySnapshot, "consumedMs" | "reservedMs">,
): number {
  return getWholeUsageMinutes(getCommittedUsageMs(usage));
}

/** Clamps only the visual progress value; the server balance remains authoritative. */
export function getUsageProgressPercent(
  usage: Pick<UsageDisplaySnapshot, "includedMs" | "consumedMs" | "reservedMs">,
): number {
  const includedMs = nonNegativeMs(usage.includedMs);
  if (includedMs === 0) return 0;

  const percent = (getCommittedUsageMs(usage) / includedMs) * 100;
  return Math.min(100, Math.max(0, percent));
}

export function isUsageExhausted(
  usage: Pick<UsageDisplaySnapshot, "remainingMs">,
): boolean {
  return nonNegativeMs(usage.remainingMs) === 0;
}

/**
 * Parses the backend's UTC date-only period end without local-timezone parsing.
 * Returns null for missing or impossible dates so callers never invent a reset.
 */
export function parseUsagePeriodEndMs(
  periodEnd: string | null | undefined,
): number | null {
  if (typeof periodEnd !== "string") return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(periodEnd);
  if (!match) return null;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null;

  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  date.setUTCHours(0, 0, 0, 0);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== monthIndex ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date.getTime();
}

/** `periodEnd` is exclusive, so the reset happens at 00:00 UTC on that date. */
export function formatUsageResetLabel(
  periodEnd: string | null | undefined,
): string | null {
  const periodEndMs = parseUsagePeriodEndMs(periodEnd);
  if (periodEndMs === null) return null;

  return `Resets ${utcDateFormatter.format(new Date(periodEndMs))} at 00:00 UTC`;
}

export function isUsageSnapshotStale({
  lastAttemptAtMs,
  nowMs,
  staleAfterMs,
  periodEnd,
}: UsageStalenessInput): boolean {
  if (
    lastAttemptAtMs === null ||
    !Number.isFinite(lastAttemptAtMs) ||
    !Number.isFinite(nowMs)
  ) {
    return true;
  }

  const refreshWindowMs =
    Number.isFinite(staleAfterMs) && staleAfterMs >= 0
      ? staleAfterMs
      : USAGE_REFRESH_STALE_MS;

  if (nowMs - lastAttemptAtMs >= refreshWindowMs) return true;

  const periodEndMs = parseUsagePeriodEndMs(periodEnd);
  return periodEndMs !== null && nowMs >= periodEndMs;
}

export function shouldAutoRefreshUsage({
  isVisible,
  isOnline,
  isRefreshing,
  ...staleness
}: UsageAutoRefreshInput): boolean {
  if (!isVisible || !isOnline || isRefreshing) return false;
  return isUsageSnapshotStale(staleness);
}
