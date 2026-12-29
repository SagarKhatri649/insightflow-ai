"use client";

/**
 * Visual transition shown only after the completion route has confirmed a
 * valid, active session and consumed a fresh authentication handoff.
 */
export default function AuthLoadingOverlay() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-busy="true"
      className="fixed inset-0 z-[100] flex min-h-dvh items-center justify-center overflow-hidden bg-canvas px-page-margin text-text"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/10 blur-3xl" />
      </div>

      <div className="relative flex w-full max-w-sm flex-col items-center text-center">
        <div className="flex size-16 items-center justify-center rounded-card border border-accent/20 bg-accent-subtle/40">
          <img
            src="/breezeWhite.svg"
            alt=""
            width={32}
            height={32}
            className="size-8"
          />
        </div>

        <p className="mt-5 font-heading text-headline-md tracking-tight text-text">
          InsightFlow
        </p>

        <p className="mt-8 font-heading text-headline-lg tracking-tight text-text">
          Getting things ready
        </p>
        <p className="mt-2 text-body-md text-text-secondary">
          Preparing your workspace…
        </p>

        <div
          role="progressbar"
          aria-label="Preparing your workspace"
          className="mt-8 h-1 w-44 overflow-hidden rounded-full bg-white/10"
        >
          <span className="auth-loading-bar block h-full w-1/2 rounded-full bg-accent" />
        </div>
      </div>

      <style jsx>{`
        .auth-loading-bar {
          animation: auth-loading-slide 1.4s ease-in-out infinite;
        }

        @keyframes auth-loading-slide {
          0% {
            transform: translateX(-100%);
          }
          100% {
            transform: translateX(200%);
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .auth-loading-bar {
            animation: none;
            margin-inline: auto;
          }
        }
      `}</style>
    </div>
  );
}
