export type AuthFlow = "sign-in" | "sign-up";

const AUTH_HANDOFF_STORAGE_KEY = "insightflow.auth-handoff";
const AUTH_HANDOFF_MAX_AGE_MS = 10 * 60 * 1000;

type StoredAuthHandoff = {
  flow: AuthFlow;
  id: string;
  issuedAt: number;
};

export function getAuthPath(flow: AuthFlow) {
  return flow === "sign-up" ? "/sign-up" : "/sign-in";
}

export function storeAuthHandoff(flow: AuthFlow, id: string) {
  if (!id) return;

  try {
    const handoff: StoredAuthHandoff = { flow, id, issuedAt: Date.now() };
    window.sessionStorage.setItem(
      AUTH_HANDOFF_STORAGE_KEY,
      JSON.stringify(handoff),
    );
  } catch {
    // Storage can be unavailable in private or hardened browser contexts.
    // Authentication still works, but the visual transition is skipped.
  }
}

export function clearAuthHandoff() {
  try {
    window.sessionStorage.removeItem(AUTH_HANDOFF_STORAGE_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

function hasMatchingHandoff(flow: AuthFlow, id: string, raw: string | null) {
  if (!raw) return false;

  try {
    const handoff = JSON.parse(raw) as Partial<StoredAuthHandoff>;
    const age = Date.now() - Number(handoff.issuedAt);

    return (
      handoff.flow === flow &&
      handoff.id === id &&
      Number.isFinite(age) &&
      age >= 0 &&
      age <= AUTH_HANDOFF_MAX_AGE_MS
    );
  } catch {
    return false;
  }
}

export function consumeAuthHandoff(flow: AuthFlow, id: string) {
  if (!id) return false;

  try {
    const raw = window.sessionStorage.getItem(AUTH_HANDOFF_STORAGE_KEY);
    window.sessionStorage.removeItem(AUTH_HANDOFF_STORAGE_KEY);
    return hasMatchingHandoff(flow, id, raw);
  } catch {
    return false;
  }
}
