// Deterministic tests for the pure shared-ledger processing helpers. They
// model balance mapping, high-water and allowance rules only; no PostgreSQL
// constraints, locking or transaction behavior are exercised here.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { FREE_PLAN, PRO_PLAN } from "../lib/plans";
import { MS_PER_MINUTE } from "../lib/usage-policy";
import {
  canReserveProcessingAllowance,
  processingIncludedHighWaterMs,
  resolveLifecycleDisplayPlan,
  resolveProcessingBalance,
} from "../lib/usage-ledger-core";

const MINUTE = MS_PER_MINUTE;
const PERIOD = {
  periodStart: "2027-01-01",
  periodEnd: "2027-02-01",
} as const;

describe("shared-ledger SQL boundary", () => {
  it("keeps the single monthly conflict target and high-water enforcement", () => {
    const source = readFileSync(
      path.join(process.cwd(), "lib", "usage.ts"),
      "utf8",
    );

    assert.match(source, /ON CONFLICT \(user_id, period_start\) DO UPDATE/);
    assert.doesNotMatch(
      source,
      /ON CONFLICT \(user_id, period_start, plan_id\)/,
    );
    assert.match(
      source,
      /included_ms = GREATEST\(\s*usage_periods\.included_ms,\s*EXCLUDED\.included_ms\s*\)/,
    );
    assert.match(
      source,
      /usage_periods\.reserved_ms\s*\+ usage_periods\.consumed_ms\s*\+ EXCLUDED\.reserved_ms <= EXCLUDED\.included_ms/,
    );
  });

  it("does not filter the shared ledger by stored plan attribution", () => {
    const source = readFileSync(
      path.join(process.cwd(), "lib", "usage.ts"),
      "utf8",
    );

    assert.match(source, /resolveProcessingBalance/);
    assert.doesNotMatch(source, /AND\s+plan_id\s*=/);
  });

  it("serializes processing reservations with the shared plan lock", () => {
    const source = readFileSync(
      path.join(process.cwd(), "lib", "usage.ts"),
      "utf8",
    );
    const reserveStart = source.indexOf(
      "export async function reserveProcessingAllowance(",
    );
    const reserveEnd = source.indexOf(
      "export async function finalizeProcessingReservation(",
      reserveStart + 1,
    );
    assert.ok(reserveStart >= 0 && reserveEnd > reserveStart);
    const reserveSource = source.slice(reserveStart, reserveEnd);
    const lockIndex = reserveSource.indexOf(
      "userPlanAdvisoryLockQuery(txn, params.userId)",
    );
    const periodInsertIndex = reserveSource.indexOf(
      "INSERT INTO public.usage_periods",
    );

    assert.notEqual(lockIndex, -1);
    assert.notEqual(periodInsertIndex, -1);
    assert.ok(lockIndex < periodInsertIndex);
    assert.match(
      reserveSource,
      /ON CONFLICT \(user_id, period_start\) DO UPDATE/,
    );
    assert.match(
      reserveSource,
      /usage_periods\.reserved_ms\s*\+\s*usage_periods\.consumed_ms\s*\+\s*EXCLUDED\.reserved_ms <= EXCLUDED\.included_ms/,
    );
  });
});

describe("lifecycle display-plan resilience", () => {
  it("uses the resolved active plan when the display lookup succeeds", async () => {
    const plan = await resolveLifecycleDisplayPlan(async () => PRO_PLAN);

    assert.equal(plan, PRO_PLAN);
  });

  it("falls back to conservative Free presentation when the lookup fails", async () => {
    const plan = await resolveLifecycleDisplayPlan(async () => {
      throw new Error("plan lookup unavailable");
    });

    assert.equal(plan, FREE_PLAN);
    const balance = resolveProcessingBalance(
      "user_1",
      {
        ...PERIOD,
        reservedMs: 0,
        consumedMs: 180 * MINUTE,
      },
      plan,
    );
    assert.equal(balance.planId, "free");
    assert.equal(balance.includedMs, 60 * MINUTE);
    assert.equal(balance.remainingMs, 0);
  });

  it("commits lifecycle mutations before resolving the display plan", () => {
    const source = readFileSync(
      path.join(process.cwd(), "lib", "usage.ts"),
      "utf8",
    );

    for (const functionName of [
      "finalizeProcessingReservation",
      "finalizeProcessingReservationWithWorkspaceItem",
      "releaseProcessingReservation",
    ]) {
      const start = source.indexOf(`export async function ${functionName}(`);
      assert.notEqual(start, -1, `${functionName} must exist`);
      const nextExport = source.indexOf("\nexport ", start + 1);
      const block = source.slice(
        start,
        nextExport === -1 ? undefined : nextExport,
      );
      const mutationStart = block.indexOf("await sql`");
      const planResolution = block.indexOf("resolveLifecycleDisplayPlan(");

      assert.notEqual(mutationStart, -1, functionName);
      assert.notEqual(planResolution, -1, functionName);
      assert.ok(
        mutationStart < planResolution,
        `${functionName} must run its ledger mutation before display-plan resolution`,
      );
      assert.doesNotMatch(
        block.slice(0, mutationStart),
        /getEffectivePlanForUser/,
        `${functionName} must not gate its ledger mutation on plan lookup`,
      );
    }
  });
});

describe("shared processing ledger balance", () => {
  it("reports the active plan allowance for one shared monthly row", () => {
    const balance = resolveProcessingBalance(
      "user_1",
      {
        ...PERIOD,
        reservedMs: 5 * MINUTE,
        consumedMs: 20 * MINUTE,
      },
      PRO_PLAN,
    );

    assert.equal(balance.planId, "pro");
    assert.equal(balance.includedMs, 600 * MINUTE);
    assert.equal(balance.reservedMs, 5 * MINUTE);
    assert.equal(balance.consumedMs, 20 * MINUTE);
    assert.equal(balance.remainingMs, 575 * MINUTE);
  });

  it("immediately applies Free limits to the same accumulated usage", () => {
    const balance = resolveProcessingBalance(
      "user_1",
      {
        ...PERIOD,
        reservedMs: 0,
        consumedMs: 100 * MINUTE,
      },
      FREE_PLAN,
    );

    assert.equal(balance.planId, "free");
    assert.equal(balance.includedMs, 60 * MINUTE);
    assert.equal(balance.consumedMs, 100 * MINUTE);
    assert.equal(balance.remainingMs, 0);
  });

  it("never reports negative remaining capacity", () => {
    const balance = resolveProcessingBalance(
      "user_1",
      {
        ...PERIOD,
        reservedMs: 20 * MINUTE,
        consumedMs: 100 * MINUTE,
      },
      FREE_PLAN,
    );

    assert.equal(balance.remainingMs, 0);
  });
});

describe("processing included_ms high-water", () => {
  it("raises the stored value when upgrading from Free to Pro", () => {
    assert.equal(
      processingIncludedHighWaterMs(60 * MINUTE, PRO_PLAN),
      600 * MINUTE,
    );
  });

  it("never lowers a Pro high-water mark on downgrade", () => {
    assert.equal(
      processingIncludedHighWaterMs(600 * MINUTE, FREE_PLAN),
      600 * MINUTE,
    );
  });

  it("keeps Free and Pro high-water values unchanged when already sufficient", () => {
    assert.equal(
      processingIncludedHighWaterMs(60 * MINUTE, FREE_PLAN),
      60 * MINUTE,
    );
    assert.equal(
      processingIncludedHighWaterMs(600 * MINUTE, PRO_PLAN),
      600 * MINUTE,
    );
  });
});

describe("processing allowance across plan switches", () => {
  it("counts existing usage against Pro after a Free to Pro upgrade", () => {
    const committed = {
      reservedMs: 10 * MINUTE,
      consumedMs: 30 * MINUTE,
    };

    assert.equal(
      canReserveProcessingAllowance(PRO_PLAN, committed, 560 * MINUTE),
      true,
    );
    assert.equal(
      canReserveProcessingAllowance(PRO_PLAN, committed, 561 * MINUTE),
      false,
    );
  });

  it("enforces Free limits immediately after a Pro to Free downgrade", () => {
    const committed = {
      reservedMs: 0,
      consumedMs: 30 * MINUTE,
    };

    assert.equal(
      canReserveProcessingAllowance(FREE_PLAN, committed, 30 * MINUTE),
      true,
    );
    assert.equal(
      canReserveProcessingAllowance(FREE_PLAN, committed, 31 * MINUTE),
      false,
    );
  });

  it("denies all new Free reservations when accumulated Pro usage exceeds Free", () => {
    const committed = {
      reservedMs: 0,
      consumedMs: 61 * MINUTE,
    };

    assert.equal(
      canReserveProcessingAllowance(FREE_PLAN, committed, 1 * MINUTE),
      false,
    );
  });
});

describe("processing usage preservation across round-trip switches", () => {
  it("keeps consumed and reserved usage through Free to Pro to Free", () => {
    const ledger = {
      ...PERIOD,
      reservedMs: 5 * MINUTE,
      consumedMs: 25 * MINUTE,
    };
    const originalLedger = { ...ledger };

    const freeBefore = resolveProcessingBalance("user_1", ledger, FREE_PLAN);
    assert.equal(freeBefore.includedMs, 60 * MINUTE);
    assert.equal(freeBefore.consumedMs, 25 * MINUTE);
    assert.equal(freeBefore.reservedMs, 5 * MINUTE);
    assert.equal(freeBefore.remainingMs, 30 * MINUTE);

    const freeStoredIncluded = processingIncludedHighWaterMs(
      60 * MINUTE,
      FREE_PLAN,
    );
    assert.equal(freeStoredIncluded, 60 * MINUTE);

    const pro = resolveProcessingBalance("user_1", ledger, PRO_PLAN);
    assert.equal(pro.includedMs, 600 * MINUTE);
    assert.equal(pro.consumedMs, 25 * MINUTE);
    assert.equal(pro.reservedMs, 5 * MINUTE);
    assert.equal(pro.remainingMs, 570 * MINUTE);

    const proStoredIncluded = processingIncludedHighWaterMs(
      freeStoredIncluded,
      PRO_PLAN,
    );
    assert.equal(proStoredIncluded, 600 * MINUTE);

    const freeAfter = resolveProcessingBalance("user_1", ledger, FREE_PLAN);
    assert.equal(freeAfter.includedMs, 60 * MINUTE);
    assert.equal(freeAfter.consumedMs, 25 * MINUTE);
    assert.equal(freeAfter.reservedMs, 5 * MINUTE);
    assert.equal(freeAfter.remainingMs, 30 * MINUTE);

    assert.equal(
      processingIncludedHighWaterMs(proStoredIncluded, FREE_PLAN),
      600 * MINUTE,
    );
    assert.deepEqual(ledger, originalLedger);
  });

  it("blocks new processing when committed usage exceeds downgraded Free", () => {
    const ledger = {
      ...PERIOD,
      reservedMs: 15 * MINUTE,
      consumedMs: 50 * MINUTE,
    };
    const originalLedger = { ...ledger };
    const committed = {
      reservedMs: ledger.reservedMs,
      consumedMs: ledger.consumedMs,
    };

    assert.equal(
      canReserveProcessingAllowance(FREE_PLAN, committed, 1 * MINUTE),
      false,
    );
    assert.equal(
      canReserveProcessingAllowance(PRO_PLAN, committed, 535 * MINUTE),
      true,
    );
    assert.equal(
      canReserveProcessingAllowance(PRO_PLAN, committed, 536 * MINUTE),
      false,
    );

    const freeBalance = resolveProcessingBalance("user_1", ledger, FREE_PLAN);
    assert.equal(freeBalance.includedMs, 60 * MINUTE);
    assert.equal(freeBalance.reservedMs, 15 * MINUTE);
    assert.equal(freeBalance.consumedMs, 50 * MINUTE);
    assert.equal(freeBalance.remainingMs, 0);
    assert.deepEqual(ledger, originalLedger);

    const afterRelease = {
      reservedMs: 0,
      consumedMs: ledger.consumedMs,
    };
    assert.equal(
      canReserveProcessingAllowance(FREE_PLAN, afterRelease, 10 * MINUTE),
      true,
    );
    assert.equal(
      canReserveProcessingAllowance(FREE_PLAN, afterRelease, 11 * MINUTE),
      false,
    );
    assert.equal(ledger.reservedMs, 15 * MINUTE);
    assert.equal(ledger.consumedMs, 50 * MINUTE);
  });
});

describe("processing lifecycle responses under the shared ledger", () => {
  it("maps reserve and finalize states to the active plan allowance", () => {
    const reserved = resolveProcessingBalance(
      "user_1",
      {
        ...PERIOD,
        reservedMs: 30 * MINUTE,
        consumedMs: 0,
      },
      FREE_PLAN,
    );
    const finalized = resolveProcessingBalance(
      "user_1",
      {
        ...PERIOD,
        reservedMs: 0,
        consumedMs: 30 * MINUTE,
      },
      FREE_PLAN,
    );

    assert.equal(reserved.remainingMs, 30 * MINUTE);
    assert.equal(finalized.remainingMs, 30 * MINUTE);
    assert.equal(finalized.consumedMs, 30 * MINUTE);
  });

  it("maps a release response without changing accumulated usage", () => {
    const released = resolveProcessingBalance(
      "user_1",
      {
        ...PERIOD,
        reservedMs: 0,
        consumedMs: 45 * MINUTE,
      },
      PRO_PLAN,
    );

    assert.equal(released.includedMs, 600 * MINUTE);
    assert.equal(released.remainingMs, 555 * MINUTE);
  });

  it("maps a historical reservation finalized after downgrade using active Free", () => {
    const finalizedAfterDowngrade = resolveProcessingBalance(
      "user_1",
      {
        periodStart: "2026-12-01",
        periodEnd: "2027-01-01",
        reservedMs: 0,
        consumedMs: 180 * MINUTE,
      },
      FREE_PLAN,
    );

    assert.equal(finalizedAfterDowngrade.periodStart, "2026-12-01");
    assert.equal(finalizedAfterDowngrade.planId, "free");
    assert.equal(finalizedAfterDowngrade.includedMs, 60 * MINUTE);
    assert.equal(finalizedAfterDowngrade.consumedMs, 180 * MINUTE);
    assert.equal(finalizedAfterDowngrade.remainingMs, 0);
  });
});
