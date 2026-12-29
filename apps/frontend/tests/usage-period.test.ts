// Deterministic tests for the pure UTC calendar-month usage-period helpers.
// No database, Clerk or provider runtime is involved.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { utcMonthPeriodFor } from "../lib/usage-period";

describe("UTC calendar-month periods", () => {
  it("resolves a mid-month UTC timestamp to month boundaries", () => {
    const period = utcMonthPeriodFor(Date.parse("2026-12-24T15:30:45.123Z"));

    assert.equal(period.key, "2026-12");
    assert.equal(period.startDate, "2026-12-01");
    assert.equal(period.endDate, "2027-01-01");
    assert.equal(period.startMs, Date.UTC(2026, 11, 1));
    assert.equal(period.endMs, Date.UTC(2027, 0, 1));
  });

  it("rolls the period over at UTC New Year", () => {
    const lastMoment = utcMonthPeriodFor(
      Date.parse("2026-12-31T23:59:59.999Z"),
    );
    const firstMoment = utcMonthPeriodFor(
      Date.parse("2027-01-01T00:00:00.000Z"),
    );

    assert.equal(lastMoment.key, "2026-12");
    assert.equal(lastMoment.endDate, "2027-01-01");
    assert.equal(firstMoment.key, "2027-01");
    assert.equal(firstMoment.startDate, "2027-01-01");
    assert.equal(firstMoment.endDate, "2027-02-01");
    assert.equal(lastMoment.endMs, firstMoment.startMs);
  });

  it("handles leap-year and non-leap-year February", () => {
    const leapFebruary = utcMonthPeriodFor(
      Date.parse("2024-02-29T12:00:00.000Z"),
    );
    const leapNextJanuary = utcMonthPeriodFor(
      Date.parse("2025-01-15T12:00:00.000Z"),
    );
    const nonLeapFebruary = utcMonthPeriodFor(
      Date.parse("2026-02-28T12:00:00.000Z"),
    );

    assert.equal(leapFebruary.key, "2024-02");
    assert.equal(leapFebruary.endDate, "2024-03-01");
    assert.equal(
      leapFebruary.endMs - leapFebruary.startMs,
      29 * 24 * 60 * 60 * 1000,
    );
    assert.equal(leapNextJanuary.key, "2025-01");
    assert.equal(nonLeapFebruary.key, "2026-02");
    assert.equal(nonLeapFebruary.endDate, "2026-03-01");
    assert.equal(
      nonLeapFebruary.endMs - nonLeapFebruary.startMs,
      28 * 24 * 60 * 60 * 1000,
    );
  });

  it("uses UTC rather than a local timezone offset near month start", () => {
    const period = utcMonthPeriodFor(Date.parse("2026-01-01T00:00:00.000Z"));

    assert.equal(period.key, "2026-01");
    assert.equal(period.startMs, Date.UTC(2026, 0, 1));
  });

  it("keeps year-boundary instants in the UTC month regardless of input offset", () => {
    const beforeNewYearUtc = utcMonthPeriodFor(
      Date.parse("2027-01-01T00:30:00+01:00"),
    );
    const afterNewYearUtc = utcMonthPeriodFor(
      Date.parse("2027-01-01T00:30:00Z"),
    );

    assert.equal(beforeNewYearUtc.key, "2026-12");
    assert.equal(beforeNewYearUtc.startDate, "2026-12-01");
    assert.equal(beforeNewYearUtc.endDate, "2027-01-01");
    assert.equal(afterNewYearUtc.key, "2027-01");
    assert.equal(afterNewYearUtc.startDate, "2027-01-01");
    assert.equal(afterNewYearUtc.endDate, "2027-02-01");
  });

  it("rejects a non-finite clock value", () => {
    assert.throws(() => utcMonthPeriodFor(Number.NaN), RangeError);
    assert.throws(
      () => utcMonthPeriodFor(Number.POSITIVE_INFINITY),
      RangeError,
    );
    assert.throws(() => utcMonthPeriodFor(8_640_000_000_000_001), RangeError);
  });
});
