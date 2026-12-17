import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/Wordmark";
import { inAppBrowser, parseProviders } from "@/lib/auth-providers";
import { isNativeAppUserAgent } from "@/lib/native";
import { getOptionalUser } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { AuthForm } from "./AuthForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const { userId, supabase } = await getOptionalUser();
  if (userId) redirect(next);
  // Trial after launch, free during early access: the reassurance line on the form says which.
  const { data: paidPlans } = await supabase.rpc("paid_plans_live");
  const ua = (await headers()).get("user-agent") ?? "";
  // In the iOS app, web sign-in redirects can't come back (Google refuses embedded browsers, and
  // leaving setmodo.com opens Safari): Apple uses its native sheet there, and Google is left out.
  const listed = parseProviders(process.env.AUTH_PROVIDERS);
  const providers = isNativeAppUserAgent(ua) ? listed.filter((p) => p === "apple") : listed;
  const inApp = inAppBrowser(ua);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-safe pb-safe">
      <div className="pt-10 pb-8">
        <Wordmark />
        <p className="mt-1 text-sm text-muted">Workout Planner &amp; Tracker</p>
      </div>
      {params.deleted === "1" ? (
        <p role="status" className="mb-6 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">
          Your account and all its data have been deleted.
        </p>
      ) : null}
      <AuthForm
        initialMode={params.mode === "sign-up" ? "sign-up" : "sign-in"} next={next} error={params.error ?? null} initialEmail={params.email && params.email.length <= 254 && params.email.includes("@") ? params.email : ""}
        providers={providers}
        inApp={inApp}
        paidPlans={paidPlans === true}
        native={isNativeAppUserAgent(ua)}
      />
    </main>
  );
}
