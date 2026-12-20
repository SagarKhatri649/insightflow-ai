import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "file:text-foreground placeholder:text-text-muted selection:bg-selection-bg selection:text-selection-text flex h-9 w-full min-w-0 rounded-control border border-border-strong bg-surface-2 px-3 py-1 text-body-md text-text transition-colors file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-label-lg disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        "aria-invalid:border-error",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
