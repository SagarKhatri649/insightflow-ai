// Guards the approved plan catalog invariants. These are configuration checks
// only; no usage enforcement or billing is exercised here.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  initializeNewAccountPlanWithDeps,
  PLAN_INITIALIZATION_METADATA_KEY,
  shouldInitializeNewAccountPlan,
  type NewAccountPlanInitializationInput,
} from "../lib/plan-initialization-core";
import {
  buildAuthCompletionUrl,
  buildAuthPath,
  buildSettingsPlanPath,
  parsePlanId,
} from "../lib/plan-selection";
import {
  isPlanChangedNotification,
  notifyPlanChange,
  PLAN_CHANGED_MESSAGE_TYPE,
  PLAN_SYNC_CHANNEL_NAME,
  subscribeToPlanChanges,
  type PlanSyncChannel,
} from "../lib/plan-sync";
import {
  FREE_PLAN,
  PLAN_CATALOG,
  PLAN_IDS,
  PLANS,
  PRO_PLAN,
  type PlanId,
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

  it("displays Free 10 and Pro 35 chat allowances from canonical limits", () => {
    assert.equal(FREE_PLAN.limits.chatMessagesPerVideo, 10);
    assert.equal(PRO_PLAN.limits.chatMessagesPerVideo, 35);

    for (const relativePath of [
      ["components", "home", "pricing-section.tsx"],
      ["components", "settings", "plan-switcher.tsx"],
    ] as const) {
      const source = readFileSync(
        path.join(process.cwd(), ...relativePath),
        "utf8",
      );
      assert.match(source, /plan\.limits\.chatMessagesPerVideo/);
      assert.doesNotMatch(source, /\b(?:10|35)\s+chat messages/i);
    }
  });

  it("states that billing is not integrated in pricing and Settings", () => {
    const pricing = readFileSync(
      path.join(process.cwd(), "components", "home", "pricing-section.tsx"),
      "utf8",
    );
    const settingsSwitcher = readFileSync(
      path.join(process.cwd(), "components", "settings", "plan-switcher.tsx"),
      "utf8",
    );
    const settingsPage = readFileSync(
      path.join(process.cwd(), "app", "(logged-in)", "settings", "page.tsx"),
      "utf8",
    );

    for (const source of [pricing, settingsSwitcher, settingsPage]) {
      assert.match(source, /billing\s+(?:is\s+)?not\s+integrated/i);
    }
    assert.match(pricing, /does not collect payment/i);
    assert.match(pricing, /never collects payment/i);
    assert.match(settingsSwitcher, /no payment collected/i);
    assert.match(settingsPage, /does not collect payment/i);
  });
});

type FakePlanSyncChannel = {
  readonly channel: PlanSyncChannel;
  readonly posted: unknown[];
  readonly emit: (data: unknown) => void;
  readonly closeCount: () => number;
  readonly listenerCount: () => number;
};

function createFakePlanSyncChannel(): FakePlanSyncChannel {
  let listener: ((event: { readonly data: unknown }) => void) | null = null;
  let closes = 0;
  const posted: unknown[] = [];

  const channel: PlanSyncChannel = {
    postMessage(message) {
      posted.push(message);
    },
    close() {
      closes += 1;
      listener = null;
    },
    addEventListener(type, handler) {
      if (type === "message") listener = handler;
    },
    removeEventListener(type, handler) {
      if (type === "message" && listener === handler) listener = null;
    },
  };

  return {
    channel,
    posted,
    emit(data) {
      listener?.({ data });
    },
    closeCount: () => closes,
    listenerCount: () => (listener ? 1 : 0),
  };
}

describe("cross-tab plan synchronization", () => {
  it("handles unsupported BroadcastChannel without throwing", () => {
    let notifications = 0;

    const unsubscribe = subscribeToPlanChanges(
      () => {
        notifications += 1;
      },
      () => null,
    );

    assert.doesNotThrow(() => unsubscribe());
    assert.doesNotThrow(() => notifyPlanChange(() => null));
    assert.equal(notifications, 0);
  });

  it("handles channel creation failures safely", () => {
    let notifications = 0;
    const fail = () => {
      throw new Error("channel blocked");
    };

    const unsubscribe = subscribeToPlanChanges(() => {
      notifications += 1;
    }, fail);

    assert.doesNotThrow(() => unsubscribe());
    assert.doesNotThrow(() => notifyPlanChange(fail));
    assert.equal(notifications, 0);
  });

  it("accepts only fixed plan-changed notifications", () => {
    assert.equal(
      isPlanChangedNotification({ type: PLAN_CHANGED_MESSAGE_TYPE }),
      true,
    );
    assert.equal(
      isPlanChangedNotification({
        type: PLAN_CHANGED_MESSAGE_TYPE,
        planId: "pro",
      }),
      true,
    );

    for (const invalid of [
      null,
      undefined,
      "",
      "plan-changed",
      1,
      {},
      { type: "free" },
      { type: "pro" },
      { planId: "pro" },
    ]) {
      assert.equal(isPlanChangedNotification(invalid), false);
    }
  });

  it("notifies subscribers for valid messages and ignores invalid ones", () => {
    const fake = createFakePlanSyncChannel();
    let notifications = 0;
    let receivedChannelName = "";

    const unsubscribe = subscribeToPlanChanges(
      () => {
        notifications += 1;
      },
      (name) => {
        receivedChannelName = name;
        return fake.channel;
      },
    );

    fake.emit({ type: "plan-changed" });
    fake.emit({ type: "pro" });
    fake.emit(null);
    fake.emit({ type: "plan-changed", planId: "free" });

    assert.equal(receivedChannelName, PLAN_SYNC_CHANNEL_NAME);
    assert.equal(notifications, 2);
    unsubscribe();
  });

  it("removes the listener and closes the channel once on cleanup", () => {
    const fake = createFakePlanSyncChannel();
    let notifications = 0;

    const unsubscribe = subscribeToPlanChanges(
      () => {
        notifications += 1;
      },
      () => fake.channel,
    );

    assert.equal(fake.listenerCount(), 1);
    unsubscribe();
    assert.equal(fake.listenerCount(), 0);
    assert.equal(fake.closeCount(), 1);

    fake.emit({ type: "plan-changed" });
    assert.equal(notifications, 0);

    unsubscribe();
    assert.equal(fake.closeCount(), 1);
  });

  it("broadcasts a fixed notification and closes its channel", () => {
    const fake = createFakePlanSyncChannel();
    let receivedChannelName = "";

    notifyPlanChange((name) => {
      receivedChannelName = name;
      return fake.channel;
    });

    assert.equal(receivedChannelName, PLAN_SYNC_CHANNEL_NAME);
    assert.deepEqual(fake.posted, [{ type: "plan-changed" }]);
    assert.equal(fake.closeCount(), 1);
  });

  it("broadcasts only after a successful plan switch", () => {
    const source = readFileSync(
      path.join(process.cwd(), "components", "settings", "plan-switcher.tsx"),
      "utf8",
    );

    assert.match(
      source,
      /import \{ notifyPlanChange \} from "@\/lib\/plan-sync"/,
    );
    assert.equal(source.match(/notifyPlanChange\(/g)?.length, 1);

    const failureGuard = source.indexOf("if (!result.ok)");
    const successStateUpdate = source.indexOf(
      "setCurrentPlanId(result.planId)",
    );
    const notification = source.indexOf("notifyPlanChange()");
    const routeRefresh = source.indexOf("router.refresh()");

    assert.ok(failureGuard >= 0);
    assert.ok(successStateUpdate > failureGuard);
    assert.ok(notification > successStateUpdate);
    assert.ok(routeRefresh > notification);
  });

  it("refreshes authoritative plan and usage state without rebroadcasting", () => {
    const bridge = readFileSync(
      path.join(process.cwd(), "components", "common", "plan-sync-bridge.tsx"),
      "utf8",
    );
    const layout = readFileSync(
      path.join(process.cwd(), "app", "(logged-in)", "layout.tsx"),
      "utf8",
    );

    assert.match(bridge, /subscribeToPlanChanges\(/);
    assert.match(bridge, /if \(!active \|\| refreshTimer !== null\) return;/);
    assert.match(bridge, /router\.refresh\(\)/);
    assert.match(
      bridge,
      /window\.dispatchEvent\(new Event\(USAGE_REFRESH_EVENT\)\)/,
    );
    assert.match(bridge, /window\.clearTimeout\(refreshTimer\)/);
    assert.match(bridge, /unsubscribe\(\)/);
    assert.doesNotMatch(bridge, /notifyPlanChange/);
    assert.doesNotMatch(bridge, /postMessage/);
    assert.doesNotMatch(bridge, /planId/);

    assert.match(layout, /import PlanSyncBridge/);
    assert.match(layout, /\{user \? <PlanSyncBridge \/> : null\}/);
  });

  it("syncs the local selected plan when the server-provided plan changes", () => {
    const source = readFileSync(
      path.join(process.cwd(), "components", "settings", "plan-switcher.tsx"),
      "utf8",
    );

    assert.match(source, /useRef\(initialPlanId\)/);
    assert.match(
      source,
      /useEffect\(\(\) => \{[\s\S]*?setCurrentPlanId\(initialPlanId\)[\s\S]*?\}, \[initialPlanId\]\)/,
    );
  });
});

describe("pricing plan selection handoff", () => {
  it("accepts only canonical plan IDs from query values", () => {
    assert.equal(parsePlanId("free"), "free");
    assert.equal(parsePlanId("pro"), "pro");

    for (const invalid of [
      "FREE",
      "Pro",
      "enterprise",
      "",
      null,
      undefined,
      42,
      ["pro"],
      { plan: "pro" },
    ]) {
      assert.equal(parsePlanId(invalid), null);
    }
  });

  it("builds validated auth and Settings destinations", () => {
    assert.equal(buildAuthPath("sign-up", "pro"), "/sign-up?plan=pro");
    assert.equal(buildAuthPath("sign-in", "free"), "/sign-in?plan=free");
    assert.equal(buildAuthPath("sign-up"), "/sign-up");

    assert.equal(
      buildAuthCompletionUrl("sign-up", "handoff-id", "pro"),
      "/auth/complete?flow=sign-up&handoff=handoff-id&plan=pro",
    );
    assert.equal(
      buildAuthCompletionUrl("sign-in", "handoff-id"),
      "/auth/complete?flow=sign-in&handoff=handoff-id",
    );

    assert.equal(buildSettingsPlanPath("pro"), "/settings?plan=pro");
    assert.equal(
      buildSettingsPlanPath("free", true),
      "/settings?plan=free&planSetup=failed",
    );
  });

  it("routes pricing cards by auth state without switching plans", () => {
    const cta = readFileSync(
      path.join(process.cwd(), "components", "home", "pricing-plan-cta.tsx"),
      "utf8",
    );
    const pricing = readFileSync(
      path.join(process.cwd(), "components", "home", "pricing-section.tsx"),
      "utf8",
    );

    assert.match(cta, /<SignedOut>/);
    assert.match(cta, /buildAuthPath\("sign-up", planId\)/);
    assert.match(cta, /Get Started/);
    assert.match(cta, /<SignedIn>/);
    assert.match(cta, /buildSettingsPlanPath\(planId\)/);
    assert.match(cta, /View Plan/);
    assert.doesNotMatch(
      cta,
      /switchCurrentUserPlan|plan-actions|notifyPlanChange/,
    );
    assert.doesNotMatch(cta, /USAGE_REFRESH_EVENT|postMessage/);
    assert.match(pricing, /<PricingPlanCta planId=\{plan\.id\} \/>/);
  });

  it("carries the plan through sign-in, sign-up, and completion", () => {
    for (const [flow, relativePath] of [
      ["sign-up", ["app", "(public)", "sign-up", "[[...sign-up]]", "page.tsx"]],
      ["sign-in", ["app", "(public)", "sign-in", "[[...sign-in]]", "page.tsx"]],
    ] as const) {
      const source = readFileSync(
        path.join(process.cwd(), ...relativePath),
        "utf8",
      );
      const otherFlow = flow === "sign-up" ? "sign-in" : "sign-up";
      assert.match(source, new RegExp(`parsePlanId\\(params\\.plan\\)`));
      assert.match(
        source,
        new RegExp(`buildAuthCompletionUrl\\("${flow}", handoff, planId\\)`),
      );
      assert.match(source, /fallbackRedirectUrl=\{completionUrl\}/);
      assert.match(
        source,
        new RegExp(`buildAuthPath\\("${otherFlow}", planId\\)`),
      );
    }

    const completionPage = readFileSync(
      path.join(process.cwd(), "app", "auth", "complete", "page.tsx"),
      "utf8",
    );
    const completionClient = readFileSync(
      path.join(process.cwd(), "components", "auth", "auth-completion.tsx"),
      "utf8",
    );

    assert.match(completionPage, /parsePlanId\(params\.plan\)/);
    assert.match(completionPage, /initializeNewAccountPlan\(/);
    assert.match(completionPage, /sessionCreatedAt: sessionCreatedAt/);
    assert.match(completionPage, /privateMetadata: user\.privateMetadata/);
    assert.match(
      completionClient,
      /buildSettingsPlanPath\(planReview\.planId, planReview\.setupFailed\)/,
    );
    assert.match(completionClient, /clerk\.buildAfterSignUpUrl\(\)/);
    assert.match(completionClient, /clerk\.buildAfterSignInUrl\(\)/);
    assert.match(completionClient, /resolveSafeAuthDestination\(/);
  });

  it("shows a suggestion in Settings without making it the active plan", () => {
    const settingsPage = readFileSync(
      path.join(process.cwd(), "app", "(logged-in)", "settings", "page.tsx"),
      "utf8",
    );
    const switcher = readFileSync(
      path.join(process.cwd(), "components", "settings", "plan-switcher.tsx"),
      "utf8",
    );

    assert.match(
      settingsPage,
      /const suggestedPlanId = parsePlanId\(params\.plan\)/,
    );
    assert.match(
      settingsPage,
      /suggestedPlanId=\{suggestedPlanId \?\? undefined\}/,
    );
    assert.match(switcher, /suggestedPlanId === currentPlanId/);
    assert.match(
      switcher,
      /already your active plan, so no switch is necessary/,
    );
    assert.match(switcher, /Review the plan below if you want to switch/);
    assert.doesNotMatch(
      switcher,
      /setCurrentPlanId\(suggestedPlanId\)|handleSwitch\(suggestedPlanId\)/,
    );
    assert.match(switcher, /initialPlanId: PlanId/);
  });
});

type InitializationRecorder = {
  readonly calls: string[];
  readonly currentPlanId: () => PlanId;
  readonly dependencies: {
    readonly markInitialized: () => Promise<void>;
    readonly getEffectivePlanId: (userId: string) => Promise<PlanId>;
    readonly setPlan: (userId: string, planId: PlanId) => Promise<void>;
  };
};

function createInitializationRecorder(options?: {
  readonly initialPlanId?: PlanId;
  readonly failMark?: boolean;
  readonly failSet?: boolean;
}): InitializationRecorder {
  let plan = options?.initialPlanId ?? "free";
  const calls: string[] = [];

  return {
    calls,
    currentPlanId: () => plan,
    dependencies: {
      async markInitialized() {
        calls.push("mark");
        if (options?.failMark) throw new Error("metadata unavailable");
      },
      async getEffectivePlanId() {
        calls.push("read");
        return plan;
      },
      async setPlan(_userId, planId) {
        calls.push(`set:${planId}`);
        if (options?.failSet) throw new Error("write failed");
        plan = planId;
      },
    },
  };
}

const NEW_ACCOUNT_NOW = Date.UTC(2030, 0, 1, 12, 0, 0);

function createNewAccountInput(
  overrides: Partial<NewAccountPlanInitializationInput> = {},
): NewAccountPlanInitializationInput {
  return {
    userId: "user_new",
    planId: "pro",
    flow: "sign-up",
    userCreatedAt: NEW_ACCOUNT_NOW - 1_000,
    sessionCreatedAt: NEW_ACCOUNT_NOW - 500,
    now: NEW_ACCOUNT_NOW,
    privateMetadata: {},
    ...overrides,
  };
}

describe("new-account initial plan assignment", () => {
  it("recognizes only fresh Clerk accounts completing sign-up", () => {
    assert.equal(shouldInitializeNewAccountPlan(createNewAccountInput()), true);
    assert.equal(
      shouldInitializeNewAccountPlan(
        createNewAccountInput({ flow: "sign-in" }),
      ),
      false,
    );
    assert.equal(
      shouldInitializeNewAccountPlan(
        createNewAccountInput({
          userCreatedAt: NEW_ACCOUNT_NOW - 24 * 60 * 60 * 1000,
        }),
      ),
      false,
    );
    assert.equal(
      shouldInitializeNewAccountPlan(
        createNewAccountInput({
          privateMetadata: { [PLAN_INITIALIZATION_METADATA_KEY]: true },
        }),
      ),
      false,
    );
    assert.equal(
      shouldInitializeNewAccountPlan(
        createNewAccountInput({
          sessionCreatedAt: NEW_ACCOUNT_NOW - 20 * 60 * 1000,
          userCreatedAt: NEW_ACCOUNT_NOW - 20 * 60 * 1000 - 500,
        }),
      ),
      false,
    );
    assert.equal(
      shouldInitializeNewAccountPlan(
        createNewAccountInput({ userCreatedAt: Number.NaN }),
      ),
      false,
    );
  });

  it("persists Pro for a fresh account after marking initialization", async () => {
    const recorder = createInitializationRecorder();
    const result = await initializeNewAccountPlanWithDeps(
      createNewAccountInput(),
      recorder.dependencies,
    );

    assert.deepEqual(result, { status: "applied", planId: "pro" });
    assert.deepEqual(recorder.calls, ["mark", "read", "set:pro"]);
    assert.equal(recorder.currentPlanId(), "pro");
  });

  it("keeps Free as the default without a plan write", async () => {
    const recorder = createInitializationRecorder();
    const result = await initializeNewAccountPlanWithDeps(
      createNewAccountInput({ planId: "free" }),
      recorder.dependencies,
    );

    assert.deepEqual(result, { status: "applied", planId: "free" });
    assert.deepEqual(recorder.calls, ["mark"]);
    assert.equal(recorder.currentPlanId(), "free");
  });

  it("does not write when the fresh account already resolves to the target plan", async () => {
    const recorder = createInitializationRecorder({ initialPlanId: "pro" });
    const result = await initializeNewAccountPlanWithDeps(
      createNewAccountInput({ planId: "pro" }),
      recorder.dependencies,
    );

    assert.deepEqual(result, { status: "applied", planId: "pro" });
    assert.deepEqual(recorder.calls, ["mark", "read"]);
  });

  it("never initializes an existing account even with sign-up query parameters", async () => {
    const recorder = createInitializationRecorder({ initialPlanId: "free" });

    const signInResult = await initializeNewAccountPlanWithDeps(
      createNewAccountInput({ flow: "sign-in" }),
      recorder.dependencies,
    );
    const oldAccountResult = await initializeNewAccountPlanWithDeps(
      createNewAccountInput({
        userCreatedAt: NEW_ACCOUNT_NOW - 24 * 60 * 60 * 1000,
      }),
      recorder.dependencies,
    );

    assert.deepEqual(signInResult, { status: "review", planId: "pro" });
    assert.deepEqual(oldAccountResult, { status: "review", planId: "pro" });
    assert.deepEqual(recorder.calls, []);
    assert.equal(recorder.currentPlanId(), "free");
  });

  it("cannot reset a plan after initialization was already recorded", async () => {
    const recorder = createInitializationRecorder({ initialPlanId: "free" });
    const result = await initializeNewAccountPlanWithDeps(
      createNewAccountInput({
        privateMetadata: {
          [PLAN_INITIALIZATION_METADATA_KEY]: true,
        },
      }),
      recorder.dependencies,
    );

    assert.deepEqual(result, { status: "review", planId: "pro" });
    assert.deepEqual(recorder.calls, []);
    assert.equal(recorder.currentPlanId(), "free");
  });

  it("reports failure without writing a plan when the marker cannot be stored", async () => {
    const recorder = createInitializationRecorder({ failMark: true });
    const result = await initializeNewAccountPlanWithDeps(
      createNewAccountInput(),
      recorder.dependencies,
    );

    assert.deepEqual(result, { status: "failed", planId: "pro" });
    assert.deepEqual(recorder.calls, ["mark"]);
    assert.equal(recorder.currentPlanId(), "free");
  });

  it("reports failure without claiming success when plan persistence fails", async () => {
    const recorder = createInitializationRecorder({ failSet: true });
    const result = await initializeNewAccountPlanWithDeps(
      createNewAccountInput(),
      recorder.dependencies,
    );

    assert.deepEqual(result, { status: "failed", planId: "pro" });
    assert.deepEqual(recorder.calls, ["mark", "read", "set:pro"]);
    assert.equal(recorder.currentPlanId(), "free");
  });
});
