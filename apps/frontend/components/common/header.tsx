"use client";

import { SignedIn, SignedOut, UserButton } from "@clerk/nextjs";
import { ArrowUpRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

const landingChromeRoutes = new Set([
  "/",
  "/privacy",
  "/terms",
  "/contact",
  "/sign-in",
  "/sign-up",
]);

const navLinks = [
  { href: "/", label: "Home" },
  { href: "/#how-to-use", label: "How To Use" },
  { href: "/#Features", label: "Features" },
  { href: "/#pricing", label: "Pricing" },
];

const navLinkBase =
  "rounded-sm text-sm font-medium text-[#3c4043] transition-colors duration-200 hover:text-[#064e3b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2";

const navLinkClass = `${navLinkBase} whitespace-nowrap`;

const mobileNavLinkClass = `${navLinkBase} block py-2`;

const landingNavLinkBase =
  "rounded-sm text-label-lg font-medium transition-colors duration-state ease-state focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-bg";

const landingNavLinkClass = `${landingNavLinkBase} whitespace-nowrap`;

const landingMobileNavLinkClass = `${landingNavLinkBase} block py-2`;

const workspaceNavLinkBase =
  "rounded-control text-label-lg font-medium transition-colors duration-state ease-state focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-bg";

const workspaceNavLinkClass = `${workspaceNavLinkBase} inline-flex items-center whitespace-nowrap border border-accent/30 bg-accent/10 px-gutter-sm py-gutter-xs text-accent hover:border-accent/60 hover:bg-accent/20`;

const workspaceMobileNavLinkClass = `${workspaceNavLinkBase} flex min-h-touch-target w-full items-center border border-accent/30 bg-accent/10 px-gutter-sm text-accent hover:border-accent/60 hover:bg-accent/20`;

const landingLinkToneClass = (isActive: boolean) =>
  isActive
    ? "text-landing-text hover:text-accent"
    : "text-landing-text-secondary hover:text-landing-text";

const primaryActionBase =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#064e3b] px-4 font-heading text-sm font-medium text-white shadow-sm transition-[background-color,box-shadow,transform] duration-200 hover:bg-[#075a44] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0";

const primaryActionClass = `${primaryActionBase} whitespace-nowrap py-2`;

const mobilePrimaryActionClass = `${primaryActionBase} mt-2 w-full py-3`;

const landingMobileSecondaryActionClass =
  "inline-flex min-h-touch-target flex-1 items-center justify-center rounded-control border border-white/10 bg-landing-surface-high px-gutter-md py-gutter-sm text-center text-label-lg font-medium text-landing-text transition-colors duration-state ease-state hover:bg-landing-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-surface";

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const isLanding = landingChromeRoutes.has(pathname);
  const isDashboard = pathname === "/posts";

  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;

      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <nav
      aria-label="Primary"
      className={
        isLanding
          ? "sticky top-0 z-50 w-full border-b border-white/10 bg-landing-bg/95 backdrop-blur-sm"
          : "sticky top-0 z-50 w-full border-b border-[#dee1e6] bg-white/95 backdrop-blur-sm"
      }
    >
      <div
        className={`mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 ${
          isLanding ? "px-page-margin" : "px-6 lg:px-8"
        }`}
      >
        <Link
          href="/"
          aria-label="InsightFlow Home"
          onClick={closeMenu}
          className={`group flex shrink-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            isLanding
              ? "focus-visible:ring-focus focus-visible:ring-offset-landing-bg"
              : "focus-visible:ring-[#064e3b]"
          }`}
        >
          <span
            className={
              isLanding
                ? "flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-landing-surface-high"
                : "flex h-10 w-10 items-center justify-center rounded-xl border border-[#064e3b]/20 bg-[#064e3b]/5 transition-transform duration-200 "
            }
          >
            <img
              src={isLanding ? "/breezeWhite.svg" : "/breeze.svg"}
              alt=""
              aria-hidden="true"
              className="h-6 w-6"
            />
          </span>
          <span
            className={`font-heading text-xl font-bold tracking-tight ${
              isLanding ? "text-landing-text" : "text-[#064e3b]"
            }`}
          >
            InsightFlow
          </span>
        </Link>

        <div
          className={`hidden items-center lg:flex ${
            isLanding ? "gap-gutter-xl" : "gap-8"
          }`}
        >
          {navLinks.map((link) => {
            const isActive = link.href === "/" && pathname === "/";

            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={
                  isLanding
                    ? `${landingNavLinkClass} ${landingLinkToneClass(isActive)}`
                    : navLinkClass
                }
              >
                {link.label}
              </Link>
            );
          })}
          <SignedIn>
            <Link
              href="/posts"
              aria-current={isDashboard ? "page" : undefined}
              className={workspaceNavLinkClass}
            >
              Workspace
            </Link>
          </SignedIn>
        </div>

        <div
          className={
            isLanding
              ? "flex items-center gap-gutter-sm sm:gap-gutter-md"
              : "flex items-center gap-2 sm:gap-3"
          }
        >
          <SignedIn>
            {isLanding ? (
              <Button asChild className="hidden sm:inline-flex">
                <Link href="/upload">
                  Upload Video
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Link
                href="/upload"
                className={`hidden sm:inline-flex ${primaryActionClass}`}
              >
                Upload Video
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            <UserButton />
          </SignedIn>
          <SignedOut>
            {isLanding ? (
              <>
                <Link
                  href="/sign-in"
                  className="hidden items-center rounded-sm px-gutter-sm py-gutter-xs text-label-lg font-medium text-landing-text-secondary transition-colors duration-state ease-state hover:text-landing-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-bg sm:inline-flex"
                >
                  Sign In
                </Link>
                <Button asChild className="hidden sm:inline-flex">
                  <Link href="/sign-up">Get Started</Link>
                </Button>
              </>
            ) : (
              <Link
                href="/sign-in"
                className={`hidden sm:inline-flex ${primaryActionClass}`}
              >
                Sign In
              </Link>
            )}
          </SignedOut>
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={
              menuOpen ? "Close navigation menu" : "Open navigation menu"
            }
            className={
              isLanding
                ? "inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-landing-surface text-landing-text transition-colors duration-state ease-state hover:bg-landing-surface-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-landing-bg lg:hidden"
                : "inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#dee1e6] text-[#3c4043] transition-[background-color,color,box-shadow] duration-200 hover:bg-[#f8faf9] hover:text-[#202124] hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 lg:hidden"
            }
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div
          id="mobile-nav"
          className={
            isLanding
              ? "max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/10 bg-landing-surface lg:hidden"
              : "max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-[#dee1e6] bg-white lg:hidden"
          }
        >
          <div
            className={
              isLanding
                ? "mx-auto flex max-w-6xl flex-col gap-1 px-page-margin py-4"
                : "mx-auto flex max-w-6xl flex-col gap-1 px-6 py-4"
            }
          >
            {navLinks.map((link) => {
              const isActive = link.href === "/" && pathname === "/";

              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={closeMenu}
                  aria-current={isActive ? "page" : undefined}
                  className={
                    isLanding
                      ? `${landingMobileNavLinkClass} ${landingLinkToneClass(isActive)}`
                      : mobileNavLinkClass
                  }
                >
                  {link.label}
                </Link>
              );
            })}
            <SignedIn>
              {isLanding ? (
                <div className="mt-2 flex flex-col gap-gutter-sm border-t border-white/10 pt-gutter-md">
                  <Link
                    href="/posts"
                    onClick={closeMenu}
                    aria-current={isDashboard ? "page" : undefined}
                    className={workspaceMobileNavLinkClass}
                  >
                    Workspace
                  </Link>
                  <Button asChild className="min-h-touch-target w-full">
                    <Link href="/upload" onClick={closeMenu}>
                      Upload Video
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              ) : (
                <>
                  <Link
                    href="/posts"
                    onClick={closeMenu}
                    aria-current={isDashboard ? "page" : undefined}
                    className={workspaceMobileNavLinkClass}
                  >
                    Workspace
                  </Link>
                  <Link
                    href="/upload"
                    onClick={closeMenu}
                    className={mobilePrimaryActionClass}
                  >
                    Upload Video
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </>
              )}
            </SignedIn>
            <SignedOut>
              {isLanding ? (
                <div className="mt-2 flex items-center gap-gutter-sm border-t border-white/10 pt-gutter-md">
                  <Link
                    href="/sign-in"
                    onClick={closeMenu}
                    className={landingMobileSecondaryActionClass}
                  >
                    Sign In
                  </Link>
                  <Button asChild className="min-h-touch-target flex-1">
                    <Link href="/sign-up" onClick={closeMenu}>
                      Get Started
                    </Link>
                  </Button>
                </div>
              ) : (
                <Link
                  href="/sign-in"
                  onClick={closeMenu}
                  className={mobilePrimaryActionClass}
                >
                  Sign In
                </Link>
              )}
            </SignedOut>
          </div>
        </div>
      )}
    </nav>
  );
}
