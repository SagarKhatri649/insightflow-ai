// Deterministic tests for the pure effective-plan resolver. The injected
// reader lets these tests cover missing rows, valid plans, malformed values
// and read failures without a database or server-only imports.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveEffectivePlanWithReader } from "../lib/entitlements-core";
import { FREE_PLAN, PRO_PLAN } from "../lib/plans";
import type { StoredUserPlan } from "../lib/user-plan-store-core";

type RecordedReader = {
  reader: (userId: string) => Promise<StoredUserPlan | null>;
  receivedUserIds: string[];
};

function createReader(result: StoredUserPlan | null): RecordedReader {
  const receivedUserIds: string[] = [];
  return {
    receivedUserIds,
    reader: async (userId) => {
      receivedUserIds.push(userId);
      return result;
    },
  };
}

describe("effective plan resolution", () => {
  it("resolves a missing stored row to Free", async () => {
    const { reader } = createReader(null);

    const plan = await resolveEffectivePlanWithReader(reader, "user_missing");

    assert.equal(plan, FREE_PLAN);
    assert.equal(plan.id, "free");
  });

  it("resolves a stored Free plan to the Free catalog plan", async () => {
    const { reader } = createReader({ planId: "free" });

    const plan = await resolveEffectivePlanWithReader(reader, "user_free");

    assert.equal(plan, FREE_PLAN);
  });

  it("resolves a stored Pro plan from the active persisted plan", async () => {
    const { reader } = createReader({ planId: "pro" });

    const plan = await resolveEffectivePlanWithReader(reader, "user_pro");

    assert.equal(plan, PRO_PLAN);
    assert.equal(plan.id, "pro");
    assert.equal(plan.available, true);
  });

  it("passes the exact authenticated user ID to the reader", async () => {
    const { reader, receivedUserIds } = createReader({ planId: "free" });

    await resolveEffectivePlanWithReader(reader, "user_exact'_OR_1=1");

    assert.deepEqual(receivedUserIds, ["user_exact'_OR_1=1"]);
  });

  it("throws on malformed stored plan values instead of returning Free", async () => {
    for (const planId of ["enterprise", "PRO", "", null, 42]) {
      const reader = async () => ({ planId }) as unknown as StoredUserPlan;

      await assert.rejects(
        resolveEffectivePlanWithReader(reader, "user_malformed"),
        /Unsupported effective plan ID/,
      );
    }
  });

  it("propagates the original database or reader failure", async () => {
    const databaseError = new Error("database connection failed");
    const reader = async (): Promise<StoredUserPlan | null> => {
      throw databaseError;
    };

    await assert.rejects(
      resolveEffectivePlanWithReader(reader, "user_failure"),
      (error) => error === databaseError,
    );
  });

  it("keeps the catalog plan limits unchanged", async () => {
    const free = await resolveEffectivePlanWithReader(
      async () => ({ planId: "free" }),
      "user_free",
    );
    const pro = await resolveEffectivePlanWithReader(
      async () => ({ planId: "pro" }),
      "user_pro",
    );

    assert.equal(free.limits.processingMinutesPerMonth, 60);
    assert.equal(free.limits.chatMessagesPerVideo, 10);
    assert.equal(pro.limits.processingMinutesPerMonth, 600);
    assert.equal(pro.limits.chatMessagesPerVideo, 25);
  });
});
