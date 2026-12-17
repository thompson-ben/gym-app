"use client";

import { useEffect } from "react";
import type { PaywallEvent } from "@/lib/billing/charge";
import { trackPaywall } from "@/lib/track";

/** Records that the paywall was seen (once per tab session). Renders nothing. */
export function PaywallView({ code }: { code: PaywallEvent }) {
  useEffect(() => trackPaywall(code), [code]);
  return null;
}
