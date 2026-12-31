"use client";

import { Home, Menu, Settings, Upload, Video, X } from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "/dashboard", label: "Dashboard", icon: Home },
  { href: "/posts", label: "Video Library", icon: Video },
  { href: "/upload", label: "Upload Video", icon: Upload },
  { href: "/settings", label: "Settings", icon: Settings },
];

function getPageTitle(pathname: string) {
  if (pathname.startsWith("/posts/") || pathname.startsWith("/videos/")) {
    return "Video Workspace";
  }
  return (
    navigation.find(
      ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
    )?.label ?? "Dashboard"
  );
}

function isMobileViewport() {
  return window.matchMedia("(max-width: 1023px)").matches;
}

export default function AppShell({
  children,
  sidebarFooter,
}: Readonly<{
  children: React.ReactNode;
  sidebarFooter?: React.ReactNode;
}>) {
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const pageTitle = getPageTitle(pathname);
  const showUploadAction = pathname !== "/dashboard" && pathname !== "/upload";

  const closeMenu = () => {
    setIsMenuOpen(false);
    if (isMobileViewport()) {
      menuButtonRef.current?.focus();
    }
  };

  useEffect(() => {
    const sidebar = document.getElementById("app-sidebar");
    const activeElement = document.activeElement;
    const shouldRestoreFocus =
      isMobileViewport() &&
      activeElement instanceof HTMLElement &&
      sidebar?.contains(activeElement);

    setIsMenuOpen(false);

    if (shouldRestoreFocus) {
      menuButtonRef.current?.focus();
    }
  }, [pathname]);

  useEffect(() => {
    if (!isMenuOpen || !isMobileViewport()) return;

    closeButtonRef.current?.focus();
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isMenuOpen) return;

    const desktopQuery = window.matchMedia("(min-width: 1024px)");

    if (desktopQuery.matches) {
      const activeElement = document.activeElement;
      if (
        activeElement instanceof HTMLElement &&
        document.getElementById("app-sidebar")?.contains(activeElement)
      ) {
        activeElement.blur();
      }
      setIsMenuOpen(false);
      return;
    }

    const handleDesktopChange = (event: MediaQueryListEvent) => {
      if (!event.matches) return;

      const activeElement = document.activeElement;
      if (
        activeElement instanceof HTMLElement &&
        document.getElementById("app-sidebar")?.contains(activeElement)
      ) {
        activeElement.blur();
      }
      setIsMenuOpen(false);
    };

    desktopQuery.addEventListener("change", handleDesktopChange);

    return () => {
      desktopQuery.removeEventListener("change", handleDesktopChange);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;

      setIsMenuOpen(false);
      if (isMobileViewport()) {
        menuButtonRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen]);

  return (
    <div className="flex min-h-dvh bg-canvas text-text">
      {isMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          tabIndex={-1}
          className="fixed inset-0 z-30 bg-surface-sunken/90 lg:hidden"
          onClick={closeMenu}
        />
      )}

      <aside
        id="app-sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-sidebar flex-col border-r border-border bg-canvas shadow-e3 transition-[transform,visibility] duration-panel ease-panel lg:sticky lg:top-0 lg:bottom-auto lg:left-auto lg:h-dvh lg:self-start lg:translate-x-0 lg:shadow-none",
          isMenuOpen
            ? "translate-x-0"
            : "-translate-x-full invisible lg:visible",
        )}
      >
        <div className="flex h-header shrink-0 items-center justify-between border-b border-border px-gutter-lg">
          <Link
            href="/dashboard"
            className="flex min-h-touch-target min-w-0 items-center gap-gutter-sm rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            onClick={closeMenu}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-border bg-accent-subtle">
              <img
                src="/breeze.svg"
                alt=""
                aria-hidden="true"
                className="h-5 w-5"
              />
            </span>
            <span className="truncate font-heading text-title-md text-text">
              InsightFlow
            </span>
          </Link>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close navigation menu"
            className="flex min-h-touch-target min-w-touch-target shrink-0 items-center justify-center rounded-control text-text-secondary transition-colors duration-state ease-state hover:bg-surface-2 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:hidden"
            onClick={closeMenu}
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <nav
          className="flex min-h-0 flex-1 flex-col gap-gutter-xs overflow-y-auto p-gutter-md"
          aria-label="Application navigation"
        >
          {navigation.map(({ href, label, icon: Icon }) => {
            const isActive =
              pathname === href ||
              (href !== "/dashboard" && pathname.startsWith(`${href}/`)) ||
              (href === "/posts" && pathname.startsWith("/videos/"));

            return (
              <Link
                key={href}
                href={href}
                onClick={closeMenu}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-touch-target items-center gap-gutter-sm rounded-control border px-gutter-md py-gutter-sm text-label-lg transition-colors duration-state ease-state focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  isActive
                    ? "border-accent-subtle bg-accent-subtle text-on-accent-subtle"
                    : "border-transparent text-text-secondary hover:bg-surface-2 hover:text-text",
                )}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>

        {sidebarFooter ? (
          <div className="max-h-[min(50dvh,20rem)] min-h-0 shrink-0 overflow-y-auto overscroll-contain border-t border-divider p-gutter-md">
            {sidebarFooter}
          </div>
        ) : null}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-header shrink-0 items-center justify-between gap-gutter-md border-b border-border bg-surface-1 px-page-margin">
          <div className="flex min-w-0 items-center gap-3">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label={
                isMenuOpen ? "Close navigation menu" : "Open navigation menu"
              }
              aria-expanded={isMenuOpen}
              aria-controls="app-sidebar"
              className="flex min-h-touch-target min-w-touch-target shrink-0 items-center justify-center rounded-control border border-border-strong bg-surface-1 text-text-secondary transition-colors duration-state ease-state hover:bg-surface-2 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:hidden"
              onClick={() => setIsMenuOpen((open) => !open)}
            >
              <Menu aria-hidden="true" className="h-5 w-5" />
            </button>
            <span className="truncate font-heading text-headline-md text-text">
              {pageTitle}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {showUploadAction && (
              <Button
                asChild
                size="icon"
                className="min-h-touch-target min-w-touch-target shrink-0"
              >
                <Link href="/upload" aria-label="Upload video">
                  <Upload aria-hidden="true" className="h-4 w-4" />
                </Link>
              </Button>
            )}
            <span aria-hidden="true" className="h-6 w-px shrink-0 bg-divider" />
            <UserButton
              appearance={{
                variables: {
                  colorPrimary: "var(--color-accent-solid)",
                  colorPrimaryForeground: "var(--color-on-accent)",
                  colorForeground: "var(--color-text)",
                  colorNeutral: "var(--color-text)",
                  colorMuted: "var(--color-surface-2)",
                  colorMutedForeground: "var(--color-text-secondary)",
                  colorBackground: "var(--color-surface-1)",
                  colorBorder: "var(--color-border)",
                  colorRing: "var(--color-focus)",
                },
                elements: {
                  userButtonTrigger:
                    "min-h-touch-target min-w-touch-target rounded-full border border-border-strong bg-surface-1 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  userButtonAvatarBox: "size-8",
                  userButtonPopoverCard:
                    "border border-border bg-surface-1 text-text shadow-e2",
                  userButtonPopoverActionButton:
                    "text-text-secondary hover:bg-surface-2 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  userButtonPopoverActionButtonIcon: "text-accent",
                },
              }}
            />
          </div>
        </header>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
