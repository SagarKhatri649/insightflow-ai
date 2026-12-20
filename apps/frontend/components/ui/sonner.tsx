"use client";

import {
  Toaster as Sonner,
  toast as sonnerToast, // <- grab helper
  type ToasterProps,
} from "sonner";

/* — dark-only toaster styled with InsightFlow 2.0 tokens — */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      className="toaster group font-sans"
      style={
        {
          "--normal-bg": "var(--color-popover)",
          "--normal-bg-hover": "var(--color-surface-bright)",
          "--normal-text": "var(--color-popover-foreground)",
          "--normal-border": "var(--color-border)",
          "--normal-border-hover": "var(--color-border)",
          "--border-radius": "var(--radius-control)",
          "--success-bg": "var(--color-success-container)",
          "--success-border": "var(--color-success)",
          "--success-text": "var(--color-on-success-container)",
          "--info-bg": "var(--color-surface-2)",
          "--info-border": "var(--color-border)",
          "--info-text": "var(--color-text)",
          "--warning-bg": "var(--color-warning-container)",
          "--warning-border": "var(--color-warning)",
          "--warning-text": "var(--color-on-warning-container)",
          "--error-bg": "var(--color-error-container)",
          "--error-border": "var(--color-error)",
          "--error-text": "var(--color-on-error-container)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

/* — tiny hook wrapper — */
function useToast() {
  return { toast: sonnerToast };
}

export { Toaster, useToast };
// optional: export raw toast if you ever want toast() directly
export { sonnerToast as toast };
