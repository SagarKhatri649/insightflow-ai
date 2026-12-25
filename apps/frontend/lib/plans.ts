export const PLAN_IDS = ["free", "pro"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export type PlanFeatureId =
  "everything-in-free" | "transcription" | "summaries" | "chat" | "exports";

export type PlanFeature = {
  readonly id: PlanFeatureId;
  readonly label: string;
};

/**
 * Proposed limits for a plan. These values are configuration only; they do not
 * mean that usage tracking or server-side enforcement exists.
 */
export type PlanLimits = {
  /** Processing minutes allowed in each UTC calendar-month usage period. */
  readonly processingMinutesPerMonth: number;
  /** Maximum duration of a local video for one processing operation. */
  readonly maxLocalVideoMinutes: number;
  /** Maximum duration of a YouTube video for one import operation. */
  readonly maxYouTubeVideoMinutes: number;
  /** Maximum counted AI chat/suggested-answer requests per video. */
  readonly chatMessagesPerVideo: number;
};

export type PlanDefinition = {
  readonly id: PlanId;
  readonly name: string;
  readonly badge: string | null;
  readonly monthlyPriceUsd: number;
  readonly description: string;
  readonly limits: PlanLimits;
  readonly features: readonly PlanFeature[];
  readonly highlighted: boolean;
  readonly available: boolean;
};

const CORE_FEATURES = [
  { id: "transcription", label: "AI transcription" },
  { id: "summaries", label: "AI summaries and key takeaways" },
  { id: "chat", label: "Chat with your transcript" },
  {
    id: "exports",
    label: "Transcript download and PDF export where supported",
  },
] as const satisfies readonly PlanFeature[];

export const FREE_PLAN = {
  id: "free",
  name: "Free",
  badge: null,
  monthlyPriceUsd: 0,
  description: "Start free and turn your first videos into clear insights.",
  limits: {
    processingMinutesPerMonth: 60,
    maxLocalVideoMinutes: 30,
    maxYouTubeVideoMinutes: 30,
    chatMessagesPerVideo: 10,
  },
  features: CORE_FEATURES,
  highlighted: false,
  available: true,
} as const satisfies PlanDefinition;

export const PRO_PLAN = {
  id: "pro",
  name: "Pro",
  badge: "For power users",
  monthlyPriceUsd: 10,
  description: "For people who work with video regularly.",
  limits: {
    processingMinutesPerMonth: 600,
    maxLocalVideoMinutes: 180,
    maxYouTubeVideoMinutes: 180,
    chatMessagesPerVideo: 25,
  },
  features: [
    { id: "everything-in-free", label: "Everything in Free" },
    ...CORE_FEATURES,
  ],
  highlighted: true,
  available: false,
} as const satisfies PlanDefinition;

export const PLAN_CATALOG = {
  free: FREE_PLAN,
  pro: PRO_PLAN,
} as const satisfies Record<PlanId, PlanDefinition>;

export const PLANS = [PLAN_CATALOG.free, PLAN_CATALOG.pro] as const;

export type Plan = (typeof PLANS)[number];
