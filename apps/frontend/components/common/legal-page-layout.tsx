import type { ReactNode } from "react";

type LegalPageLayoutProps = {
  eyebrow: string;
  title: string;
  description: string;
  updated: string;
  children: ReactNode;
};

export default function LegalPageLayout({
  eyebrow,
  title,
  description,
  updated,
  children,
}: LegalPageLayoutProps) {
  return (
    <main className="bg-landing-bg px-page-margin py-section-y text-landing-text">
      <div className="mx-auto max-w-3xl">
        <header className="border-b border-white/10 pb-gutter-2xl">
          <p className="mb-gutter-md text-label-md font-semibold uppercase tracking-wider text-accent">
            {eyebrow}
          </p>
          <h1 className="mb-gutter-md text-balance font-heading text-display-lg-mobile font-semibold text-landing-text md:text-display-lg">
            {title}
          </h1>
          <p className="max-w-2xl text-body-lg leading-7 text-landing-text-secondary">
            {description}
          </p>
          <p className="mt-gutter-md text-label-sm font-semibold uppercase tracking-wider text-landing-text-secondary">
            Last updated · {updated}
          </p>
        </header>
        <div className="mt-gutter-2xl max-w-3xl text-body-lg leading-7 text-landing-text-secondary [&_h2]:mb-gutter-sm [&_h2]:mt-gutter-xl [&_h2]:font-heading [&_h2]:text-headline-lg [&_h2]:font-semibold [&_h2]:text-landing-text [&_h2:first-child]:mt-0 [&_li]:pl-gutter-xs [&_li]:leading-7 [&_li]:marker:text-accent [&_ol]:my-gutter-md [&_ol]:list-decimal [&_ol]:space-y-gutter-xs [&_ol]:pl-gutter-lg [&_p_a]:font-semibold [&_p_a]:text-accent [&_p_a]:underline [&_p_a]:underline-offset-4 [&_p_a]:transition-colors [&_p_a]:duration-state [&_p_a]:ease-state [&_p_a:hover]:text-landing-text [&_p_a:focus-visible]:outline-2 [&_p_a:focus-visible]:outline-offset-2 [&_p_a:focus-visible]:outline-focus [&_ul]:my-gutter-md [&_ul]:list-disc [&_ul]:space-y-gutter-xs [&_ul]:pl-gutter-lg">
          {children}
        </div>
      </div>
    </main>
  );
}
