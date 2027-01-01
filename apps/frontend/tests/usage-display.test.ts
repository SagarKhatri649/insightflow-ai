// Deterministic tests for the pure sidebar usage display helpers. No Clerk,
// database or server runtime is involved.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  createRefreshCoalescer,
  formatUsageMinutes,
  formatUsageResetLabel,
  getCommittedUsageMinutes,
  getUsagePlanName,
  getUsageProgressPercent,
  isUsageExhausted,
  isUsageSnapshotStale,
  MS_PER_USAGE_MINUTE,
  parseUsagePeriodEndMs,
  shouldAutoRefreshUsage,
  toUsageDisplaySnapshot,
  USAGE_REFRESH_STALE_MS,
  type UsageBalanceForDisplay,
} from "../lib/usage-display";

const MINUTE = MS_PER_USAGE_MINUTE;

function balance(
  overrides: Partial<UsageBalanceForDisplay> = {},
): UsageBalanceForDisplay {
  return {
    planId: "free",
    includedMs: 60 * MINUTE,
    reservedMs: 0,
    consumedMs: 0,
    remainingMs: 60 * MINUTE,
    periodEnd: "2027-01-01",
    ...overrides,
  };
}

describe("usage display DTO", () => {
  it("maps the empty Free balance to 60 included and 60 remaining minutes", () => {
    const snapshot = toUsageDisplaySnapshot(balance());

    assert.deepEqual(snapshot, {
      planName: "Free",
      includedMs: 60 * MINUTE,
      reservedMs: 0,
      consumedMs: 0,
      remainingMs: 60 * MINUTE,
      periodEnd: "2027-01-01",
    });
    assert.equal("userId" in snapshot, false);
    assert.equal(formatUsageMinutes(snapshot.remainingMs), "60");
    assert.equal(getCommittedUsageMinutes(snapshot), 0);
  });

  it("maps a Pro ledger snapshot to 600 included minutes", () => {
    const snapshot = toUsageDisplaySnapshot(
      balance({
        planId: "pro",
        includedMs: 600 * MINUTE,
        consumedMs: 20 * MINUTE,
        remainingMs: 580 * MINUTE,
      }),
    );

    assert.equal(snapshot.planName, "Pro");
    assert.equal(snapshot.includedMs, 600 * MINUTE);
    assert.equal(snapshot.consumedMs, 20 * MINUTE);
    assert.equal(snapshot.remainingMs, 580 * MINUTE);
  });

  it("derives plan labels from the catalog without inferring availability", () => {
    assert.equal(getUsagePlanName("free"), "Free");
    assert.equal(getUsagePlanName("pro"), "Pro");
    assert.equal(getUsagePlanName("unknown"), "Current plan");
  });
});

describe("usage display calculations", () => {
  it("uses consumed plus reserved minutes for committed capacity", () => {
    const usage = balance({
      consumedMs: 45 * MINUTE,
      reservedMs: 5 * MINUTE,
      remainingMs: 10 * MINUTE,
    });

    assert.equal(getCommittedUsageMinutes(usage), 50);
    assert.equal(formatUsageMinutes(usage.remainingMs), "10");
    assert.ok(
      Math.abs(getUsageProgressPercent(usage) - (50 / 60) * 100) < 0.000001,
    );
  });

  it("counts a reservation as committed before it is consumed", () => {
    const usage = balance({
      reservedMs: 30 * MINUTE,
      remainingMs: 30 * MINUTE,
    });

    assert.equal(getCommittedUsageMinutes(usage), 30);
    assert.equal(getUsageProgressPercent(usage), 50);
    assert.equal(isUsageExhausted(usage), false);
  });

  it("formats whole minutes and never shows negative values", () => {
    assert.equal(formatUsageMinutes(45 * MINUTE), "45");
    assert.equal(formatUsageMinutes(1_234 * MINUTE), "1,234");
    assert.equal(formatUsageMinutes(0), "0");
    assert.equal(formatUsageMinutes(-5 * MINUTE), "0");
  });

  it("marks zero remaining as exhausted", () => {
    const usage = balance({
      consumedMs: 60 * MINUTE,
      remainingMs: 0,
    });

    assert.equal(isUsageExhausted(usage), true);
    assert.equal(getUsageProgressPercent(usage), 100);
  });

  it("clamps only the visual percentage to 0 through 100", () => {
    assert.equal(
      getUsageProgressPercent(
        balance({
          includedMs: 60 * MINUTE,
          consumedMs: 70 * MINUTE,
          reservedMs: 10 * MINUTE,
          remainingMs: 0,
        }),
      ),
      100,
    );
    assert.equal(
      getUsageProgressPercent(
        balance({ includedMs: 0, consumedMs: MINUTE, remainingMs: 0 }),
      ),
      0,
    );
    assert.equal(
      getUsageProgressPercent(
        balance({ consumedMs: -MINUTE, reservedMs: -MINUTE }),
      ),
      0,
    );
  });
});

describe("UTC reset formatting", () => {
  it("formats the exclusive period end in UTC across a year boundary", () => {
    assert.equal(
      formatUsageResetLabel("2027-01-01"),
      "Resets Jan 1, 2027 at 00:00 UTC",
    );
    assert.equal(
      parseUsagePeriodEndMs("2027-01-01"),
      Date.UTC(2027, 0, 1, 0, 0, 0, 0),
    );
  });

  it("formats leap-year February and the following March correctly", () => {
    assert.equal(
      formatUsageResetLabel("2024-02-29"),
      "Resets Feb 29, 2024 at 00:00 UTC",
    );
    assert.equal(
      formatUsageResetLabel("2024-03-01"),
      "Resets Mar 1, 2024 at 00:00 UTC",
    );
  });

  it("returns no reset label for missing or impossible dates", () => {
    for (const invalid of [
      null,
      undefined,
      "",
      "2025-02-29",
      "2026-13-01",
      "2026-00-01",
      "2026-04-31",
      "2026-1-01",
      "January 1, 2027",
    ]) {
      assert.equal(parseUsagePeriodEndMs(invalid), null);
      assert.equal(formatUsageResetLabel(invalid), null);
    }
  });
});

describe("refresh staleness policy", () => {
  const base = {
    lastAttemptAtMs: 1_000,
    staleAfterMs: USAGE_REFRESH_STALE_MS,
    periodEnd: "2027-01-01",
  };

  it("waits for the full stale window before an automatic refresh", () => {
    assert.equal(
      isUsageSnapshotStale({
        ...base,
        nowMs: base.lastAttemptAtMs + USAGE_REFRESH_STALE_MS - 1,
      }),
      false,
    );
    assert.equal(
      isUsageSnapshotStale({
        ...base,
        nowMs: base.lastAttemptAtMs + USAGE_REFRESH_STALE_MS,
      }),
      true,
    );
  });

  it("treats a snapshot as stale once its UTC period has ended", () => {
    assert.equal(
      isUsageSnapshotStale({
        lastAttemptAtMs: Date.UTC(2027, 0, 1, 0, 0, 0, 0) - 1_000,
        nowMs: Date.UTC(2027, 0, 1, 0, 0, 0, 0),
        staleAfterMs: USAGE_REFRESH_STALE_MS,
        periodEnd: "2027-01-01",
      }),
      true,
    );
  });

  it("does not invent a period-boundary refresh for an invalid period end", () => {
    assert.equal(
      isUsageSnapshotStale({
        lastAttemptAtMs: 1_000,
        nowMs: 20_000,
        staleAfterMs: USAGE_REFRESH_STALE_MS,
        periodEnd: "not-a-date",
      }),
      false,
    );
  });

  it("refreshes on navigation only when visible, online and not in flight", () => {
    const staleInput = {
      ...base,
      nowMs: base.lastAttemptAtMs + USAGE_REFRESH_STALE_MS,
      isVisible: true,
      isOnline: true,
      isRefreshing: false,
    };

    assert.equal(shouldAutoRefreshUsage(staleInput), true);
    assert.equal(
      shouldAutoRefreshUsage({ ...staleInput, isVisible: false }),
      false,
    );
    assert.equal(
      shouldAutoRefreshUsage({ ...staleInput, isOnline: false }),
      false,
    );
    assert.equal(
      shouldAutoRefreshUsage({ ...staleInput, isRefreshing: true }),
      false,
    );
    assert.equal(
      shouldAutoRefreshUsage({
        ...staleInput,
        nowMs: base.lastAttemptAtMs + 1_000,
      }),
      false,
    );
  });

  it("treats an unknown previous attempt as stale", () => {
    assert.equal(
      isUsageSnapshotStale({
        ...base,
        lastAttemptAtMs: null,
        nowMs: 2_000,
      }),
      true,
    );
  });
});

describe("refresh coalescer", () => {
  it("queues one follow-up run when a plan switch arrives during an active refresh", async () => {
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const events: string[] = [];
    let runs = 0;

    const coalescer = createRefreshCoalescer(async () => {
      runs += 1;
      const runNumber = runs;
      events.push(`start:${runNumber}`);
      if (runNumber === 1) await firstGate;
      events.push(`finish:${runNumber}`);
    });

    const first = coalescer.request();
    assert.equal(coalescer.isRunning(), true);
    assert.equal(runs, 1);

    const queued = coalescer.request();
    assert.equal(queued, first);
    assert.equal(runs, 1);

    releaseFirst?.();
    await Promise.all([first, queued]);

    assert.equal(runs, 2);
    assert.deepEqual(events, ["start:1", "finish:1", "start:2", "finish:2"]);
    assert.equal(coalescer.isRunning(), false);
  });

  it("coalesces repeated requests during an active run into one follow-up", async () => {
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let runs = 0;

    const coalescer = createRefreshCoalescer(async () => {
      runs += 1;
      if (runs === 1) await firstGate;
    });

    const first = coalescer.request();
    const second = coalescer.request();
    const third = coalescer.request();
    assert.equal(second, first);
    assert.equal(third, first);

    releaseFirst?.();
    await first;

    assert.equal(runs, 2);
    assert.equal(coalescer.isRunning(), false);
  });

  it("releases the lock after a failed run so a later refresh can retry", async () => {
    let attempts = 0;
    const coalescer = createRefreshCoalescer(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("refresh failed");
    });

    await assert.rejects(coalescer.request(), /refresh failed/);
    assert.equal(coalescer.isRunning(), false);

    await coalescer.request();
    assert.equal(attempts, 2);
  });

  it("runs sequential requests independently when idle", async () => {
    let runs = 0;
    const coalescer = createRefreshCoalescer(async () => {
      runs += 1;
    });

    await coalescer.request();
    await coalescer.request();

    assert.equal(runs, 2);
  });

  it("wires the sidebar plan-switch listener through the queued refresh", () => {
    const source = readFileSync(
      path.join(
        process.cwd(),
        "components",
        "common",
        "sidebar-usage-card.tsx",
      ),
      "utf8",
    );

    assert.match(source, /createRefreshCoalescer\(performRefresh\)/);
    assert.match(source, /coalescerRef\.current\.request\(\)/);
    assert.match(
      source,
      /window\.addEventListener\(USAGE_REFRESH_EVENT, refreshAfterPlanChange\)/,
    );
    assert.match(source, /if \(canRefresh\) void refresh\(\)/);
  });
});
