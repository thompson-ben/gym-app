import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import { IconCheck } from "@/components/icons";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Email confirmed" };

/**
 * Where a confirmation link opened in Safari lands when the account was made in the iPhone app.
 * The app's "Check your email" screen signs itself in once the email is confirmed, so this page
 * sends people back there instead of leaving them on the website.
 */
export default async function ConfirmedPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const next = safeNext((await searchParams).next);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-safe pb-safe">
      <div className="pt-10 pb-8">
        <Wordmark />
      </div>
      <div className="space-y-4">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink">
          <IconCheck size={28} />
        </span>
        <h1 className="text-2xl font-semibold">You’re confirmed</h1>
        <p className="text-lg">
          Now go back to the <span className="font-semibold">Setmodo app</span>. You’ll be signed in there automatically.
        </p>
        <p className="text-sm text-muted">
          Swipe up from the bottom of the screen (or double-click the side button) and pick Setmodo. You can close this page.
        </p>
        <p className="pt-4 text-sm text-muted">
          Not using the app?{" "}
          <Link href={next} className="font-medium text-accent-text underline-offset-4 hover:underline">
            Continue on the website
          </Link>
        </p>
      </div>
    </main>
  );
}
