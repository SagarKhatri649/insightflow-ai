// Guards the approved plan catalog invariants. These are configuration checks
// only; no usage enforcement or billing is exercised here.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  FREE_PLAN,
  PLAN_CATALOG,
  PLAN_IDS,
  PLANS,
  PRO_PLAN,
} from "../lib/plans";

describe("approved plan catalog invariants", () => {
  it("preserves the approved Free limits", () => {
    assert.equal(FREE_PLAN.id, "free");
    assert.equal(FREE_PLAN.monthlyPriceUsd, 0);
    assert.equal(FREE_PLAN.limits.processingMinutesPerMonth, 60);
    assert.equal(FREE_PLAN.limits.maxLocalVideoMinutes, 30);
    assert.equal(FREE_PLAN.limits.maxYouTubeVideoMinutes, 30);
    assert.equal(FREE_PLAN.limits.chatMessagesPerVideo, 10);
    assert.equal(FREE_PLAN.available, true);
  });

  it("preserves the approved Pro limits and makes Pro selectable", () => {
    assert.equal(PRO_PLAN.id, "pro");
    assert.equal(PRO_PLAN.monthlyPriceUsd, 10);
    assert.equal(PRO_PLAN.limits.processingMinutesPerMonth, 600);
    assert.equal(PRO_PLAN.limits.maxLocalVideoMinutes, 180);
    assert.equal(PRO_PLAN.limits.maxYouTubeVideoMinutes, 180);
    assert.equal(PRO_PLAN.limits.chatMessagesPerVideo, 35);
    assert.equal(PRO_PLAN.available, true);
  });

  it("keeps the catalog ordered and backed by the shared plan IDs", () => {
    assert.deepEqual([...PLAN_IDS], ["free", "pro"]);
    assert.equal(PLAN_CATALOG.free, FREE_PLAN);
    assert.equal(PLAN_CATALOG.pro, PRO_PLAN);
    assert.deepEqual(PLANS, [FREE_PLAN, PRO_PLAN]);
  });

  it("retains all shared included features on both plans", () => {
    for (const plan of PLANS) {
      const featureIds = plan.features.map((feature) => feature.id);
      for (const required of [
        "transcription",
        "summaries",
        "chat",
        "exports",
      ] as const) {
        assert.equal(featureIds.includes(required), true);
      }
    }
  });

  it("presents the same catalog limits in pricing and Settings", () => {
    const pricing = readFileSync(
      path.join(process.cwd(), "components", "home", "pricing-section.tsx"),
      "utf8",
    );
    const settingsSwitcher = readFileSync(
      path.join(process.cwd(), "components", "settings", "plan-switcher.tsx"),
      "utf8",
    );

    for (const field of [
      "processingMinutesPerMonth",
      "maxLocalVideoMinutes",
      "maxYouTubeVideoMinutes",
      "chatMessagesPerVideo",
    ]) {
      const reference = new RegExp(`plan\\.limits\\.${field}`);
      assert.match(pricing, reference);
      assert.match(settingsSwitcher, reference);
    }
    assert.doesNotMatch(pricing, /Coming soon/i);
  });
});
