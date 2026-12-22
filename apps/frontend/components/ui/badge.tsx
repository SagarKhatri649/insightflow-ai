import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-chip border px-2 text-label-sm transition-colors [&>svg]:pointer-events-none [&>svg]:size-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-accent-subtle text-on-accent-subtle [a&]:hover:bg-surface-3 [a&]:hover:text-text",
        secondary:
          "border-transparent bg-surface-1 text-text-secondary [a&]:hover:bg-surface-2 [a&]:hover:text-text",
        destructive:
          "border-transparent bg-error-container text-on-error-container",
        outline:
          "border-border-strong bg-transparent text-text-secondary [a&]:hover:bg-surface-2 [a&]:hover:text-text",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "span";

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
