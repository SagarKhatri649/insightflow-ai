// Pure shared-ledger processing-usage helpers. This module stays free of
// database, server and provider imports so balance mapping and allowance rules
// can be tested deterministically.

import { FREE_PLAN, type PlanDefinition, type PlanId } from "./plans";
import { processingAllowanceMsForPlan } from "./usage-policy";

export type ProcessingLedgerSnapshot = {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly reservedMs: number;
  readonly consumedMs: number;
};

export type ProcessingLedgerBalance = {
  readonly userId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly planId: PlanId;
  readonly includedMs: number;
  readonly reservedMs: number;
  readonly consumedMs: number;
  readonly remainingMs: number;
};

/**
 * Maps the single monthly ledger row to a balance for the currently active
 * plan. Stored plan attribution and included_ms never decide the displayed
 * allowance or remaining capacity.
 */
export function resolveProcessingBalance(
  userId: string,
  ledger: ProcessingLedgerSnapshot,
  plan: PlanDefinition,
): ProcessingLedgerBalance {
  const includedMs = processingAllowanceMsForPlan(plan);
  return {
    userId,
    periodStart: ledger.periodStart,
    periodEnd: ledger.periodEnd,
    planId: plan.id,
    includedMs,
    reservedMs: ledger.reservedMs,
    consumedMs: ledger.consumedMs,
    remainingMs: Math.max(
      0,
      includedMs - ledger.reservedMs - ledger.consumedMs,
    ),
  };
}

/**
 * included_ms is a database-constraint-compatible high-water mark. Upgrades
 * may raise it; downgrades must never lower it. Actual enforcement always uses
 * the active plan allowance instead.
 */
export function processingIncludedHighWaterMs(
  storedIncludedMs: number,
  plan: PlanDefinition,
): number {
  return Math.max(storedIncludedMs, processingAllowanceMsForPlan(plan));
}

/** Mirrors the locked reservation predicate against the active plan allowance. */
export function canReserveProcessingAllowance(
  plan: PlanDefinition,
  committed: { readonly reservedMs: number; readonly consumedMs: number },
  requestedMs: number,
): boolean {
  const activeAllowanceMs = processingAllowanceMsForPlan(plan);
  return (
    committed.reservedMs + committed.consumedMs + requestedMs <=
    activeAllowanceMs
  );
}

/**
 * Resolves the plan used only to describe an already-committed lifecycle
 * result. A display-plan read failure must not undo or hide a valid ledger
 * mutation, so it falls back to the conservative Free presentation. This helper
 * never participates in reservation enforcement.
 */
export async function resolveLifecycleDisplayPlan(
  readPlan: () => Promise<PlanDefinition>,
  fallbackPlan: PlanDefinition = FREE_PLAN,
): Promise<PlanDefinition> {
  try {
    return await readPlan();
  } catch {
    return fallbackPlan;
  }
}
