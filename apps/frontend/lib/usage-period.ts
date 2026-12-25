// Pure UTC calendar-month helpers for usage periods. Kept dependency-free so
// the same policy can be tested without a database, Clerk or provider runtime.

/** A half-open UTC calendar-month period: [startMs, endMs). */
export type UtcMonthPeriod = {
  /** Stable period key in YYYY-MM form, based on the UTC month. */
  readonly key: string;
  /** Inclusive first day of the month as a PostgreSQL DATE string. */
  readonly startDate: string;
  /** Exclusive first day of the next month as a PostgreSQL DATE string. */
  readonly endDate: string;
  /** Inclusive epoch milliseconds for the period start. */
  readonly startMs: number;
  /** Exclusive epoch milliseconds for the period end. */
  readonly endMs: number;
};

/** Formats a year/month pair as a YYYY-MM key. */
function formatPeriodKey(year: number, monthIndex: number): string {
  return `${String(year).padStart(4, "0")}-${String(monthIndex + 1).padStart(2, "0")}`;
}

/** Formats a UTC date as a YYYY-MM-DD PostgreSQL DATE string. */
function formatUtcDate(year: number, monthIndex: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Builds a UTC timestamp at midnight on the given year/month/day without the
 * Date.UTC two-digit-year remapping for years 0-99.
 */
function utcMidnightMs(year: number, monthIndex: number, day: number): number {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  date.setUTCHours(0, 0, 0, 0);
  return date.getTime();
}

/**
 * Resolves the UTC calendar-month period containing the supplied clock value.
 * The clock is always supplied by the caller so tests can use fixed timestamps
 * and never read the wall clock implicitly.
 */
export function utcMonthPeriodFor(nowMs: number): UtcMonthPeriod {
  if (!Number.isFinite(nowMs)) {
    throw new RangeError("Usage period clock must be a finite epoch value");
  }

  const now = new Date(nowMs);
  if (Number.isNaN(now.getTime())) {
    throw new RangeError(
      "Usage period clock is outside the supported date range",
    );
  }

  const year = now.getUTCFullYear();
  const monthIndex = now.getUTCMonth();
  const nextMonthIndex = monthIndex === 11 ? 0 : monthIndex + 1;
  const nextYear = monthIndex === 11 ? year + 1 : year;

  const startMs = utcMidnightMs(year, monthIndex, 1);
  const endMs = utcMidnightMs(nextYear, nextMonthIndex, 1);

  return {
    key: formatPeriodKey(year, monthIndex),
    startDate: formatUtcDate(year, monthIndex, 1),
    endDate: formatUtcDate(nextYear, nextMonthIndex, 1),
    startMs,
    endMs,
  };
}
