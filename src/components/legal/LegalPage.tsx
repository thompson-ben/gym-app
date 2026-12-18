import Link from "next/link";
import type { ReactNode } from "react";
import { COMPANY_LINE, CONTACT_EMAIL } from "@/lib/company";
import { Wordmark } from "../Wordmark";

export const LEGAL_UPDATED = "13 October 2026";
/** The terms changed when the website started taking the first payment at the end of the trial (PR #91). */
export const TERMS_UPDATED = "17 December 2026";

/** The contact address as a link. */
export function contactLine(): ReactNode {
  return <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent-text underline underline-offset-4">{CONTACT_EMAIL}</a>;
}

export function LegalPage({ title, updated = LEGAL_UPDATED, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-6 pt-safe pb-[calc(3rem+env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between pt-10 pb-8">
        <Link href="/"><Wordmark /></Link>
        <nav className="flex gap-4 text-sm text-muted">
          <Link href="/privacy" className="hover:text-fg">Privacy</Link>
          <Link href="/terms" className="hover:text-fg">Terms</Link>
        </nav>
      </div>
      <h1 className="text-[32px] leading-tight font-semibold tracking-[-0.03em]">{title}</h1>
      <p className="mt-2 text-sm text-faint">Last updated {updated}</p>
      <div className="legal mt-8 space-y-6 text-[15px] leading-relaxed text-muted [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-fg [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-fg [&_ul]:space-y-1">
        {children}
      </div>
      <p className="mt-12 border-t border-line pt-6 text-xs leading-relaxed text-faint">
        Contact: <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">{CONTACT_EMAIL}</a>. {COMPANY_LINE}
      </p>
    </main>
  );
}
