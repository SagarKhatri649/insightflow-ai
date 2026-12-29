export function resolveSafeAuthDestination(
  candidate: string,
  currentOrigin: string,
) {
  try {
    const url = new URL(candidate, currentOrigin);
    const isSameOrigin = url.origin === currentOrigin;
    const isHttp = url.protocol === "http:" || url.protocol === "https:";
    const isCompletionLoop =
      url.pathname === "/auth/complete" ||
      url.pathname.startsWith("/auth/complete/");
    const isAuthLoop =
      url.pathname === "/sign-in" ||
      url.pathname.startsWith("/sign-in/") ||
      url.pathname === "/sign-up" ||
      url.pathname.startsWith("/sign-up/");

    if (
      !isSameOrigin ||
      !isHttp ||
      isCompletionLoop ||
      isAuthLoop ||
      url.username ||
      url.password
    ) {
      return null;
    }

    // Keep the validated absolute URL so a pathname such as //example.com
    // cannot be reinterpreted as a protocol-relative navigation.
    return url.href;
  } catch {
    return null;
  }
}
