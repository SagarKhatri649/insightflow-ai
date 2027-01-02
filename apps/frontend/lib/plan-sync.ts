// Client-safe cross-tab notification transport for persisted plan switches.
// Notifications are wake-up signals only; server data remains authoritative.

export const PLAN_SYNC_CHANNEL_NAME = "insightflow:plan-sync";
export const PLAN_CHANGED_MESSAGE_TYPE = "plan-changed" as const;

export type PlanChangedNotification = {
  readonly type: typeof PLAN_CHANGED_MESSAGE_TYPE;
};

export type PlanSyncChannel = {
  postMessage(message: unknown): void;
  close(): void;
  addEventListener(
    type: "message",
    listener: (event: { readonly data: unknown }) => void,
  ): void;
  removeEventListener(
    type: "message",
    listener: (event: { readonly data: unknown }) => void,
  ): void;
};

export type PlanSyncChannelFactory = (name: string) => PlanSyncChannel | null;

function createBrowserBroadcastChannel(name: string): PlanSyncChannel | null {
  if (
    typeof globalThis === "undefined" ||
    typeof globalThis.BroadcastChannel !== "function"
  ) {
    return null;
  }

  try {
    return new globalThis.BroadcastChannel(name) as unknown as PlanSyncChannel;
  } catch {
    return null;
  }
}

export function isPlanChangedNotification(
  value: unknown,
): value is PlanChangedNotification {
  if (typeof value !== "object" || value === null) return false;
  return (
    (value as { readonly type?: unknown }).type === PLAN_CHANGED_MESSAGE_TYPE
  );
}

/**
 * Subscribes this tab to fixed plan-change signals from other same-origin tabs.
 * The callback receives no payload; callers must re-fetch authoritative state.
 * Returns a cleanup function that removes the listener and closes the channel.
 */
export function subscribeToPlanChanges(
  onPlanChanged: () => void,
  createChannel: PlanSyncChannelFactory = createBrowserBroadcastChannel,
): () => void {
  let channel: PlanSyncChannel | null = null;
  try {
    channel = createChannel(PLAN_SYNC_CHANNEL_NAME);
  } catch {
    return () => {};
  }
  if (!channel) return () => {};

  let active = true;
  const handleMessage = (event: { readonly data: unknown }) => {
    if (!active || !isPlanChangedNotification(event.data)) return;
    onPlanChanged();
  };

  try {
    channel.addEventListener("message", handleMessage);
  } catch {
    try {
      channel.close();
    } catch {
      // Ignore close failures for a channel that could not subscribe.
    }
    return () => {};
  }

  return () => {
    if (!active) return;
    active = false;
    try {
      channel?.removeEventListener("message", handleMessage);
    } catch {
      // Ignore listener cleanup failures; still attempt to close the channel.
    }
    try {
      channel?.close();
    } catch {
      // Closing a failed channel is best-effort cleanup.
    }
    channel = null;
  };
}

/**
 * Broadcasts one fixed notification after a successful persisted switch.
 * Failures and unsupported browsers are ignored; the originating tab already
 * has its authoritative result and does not need this signal to update.
 */
export function notifyPlanChange(
  createChannel: PlanSyncChannelFactory = createBrowserBroadcastChannel,
): void {
  let channel: PlanSyncChannel | null = null;
  try {
    channel = createChannel(PLAN_SYNC_CHANNEL_NAME);
    if (!channel) return;
    channel.postMessage({
      type: PLAN_CHANGED_MESSAGE_TYPE,
    } satisfies PlanChangedNotification);
  } catch {
    // Cross-tab notification is best-effort; persisted server state is truth.
  } finally {
    try {
      channel?.close();
    } catch {
      // Ignore close failures after a best-effort notification.
    }
  }
}
