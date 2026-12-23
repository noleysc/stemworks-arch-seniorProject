/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { Metadata } from "next";
import Link from "next/link";

import { GiftBalanceCheck } from "@/components/experiences/gift-balance-check";
import { GiftPurchaseForm } from "@/components/experiences/gift-purchase-form";
import { SpaBrandMark, SpaGuestTheme } from "@/components/experiences/spa-guest-theme";
import { getSpaAppearance } from "@/lib/experiences/appearance";
import { DEFAULT_EVENT_LOCATION } from "@/lib/experiences/catalog";
import { eventStripeKey, eventStripePublishableKey } from "@/lib/experiences/event-scope";
import { requireStripeForHostedCharges } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Gift cards" };

/** Public gift card and voucher shop for the spa. No owner chrome. */
export default async function GiftPage() {
  const appearance = await getSpaAppearance();
  const stripeSecretConfigured = Boolean(eventStripeKey("pampered_soul"));
  const stripePublishableKey = eventStripePublishableKey("pampered_soul");
  const paymentMode = stripeSecretConfigured && stripePublishableKey
    ? "stripe" : !stripeSecretConfigured && !requireStripeForHostedCharges() ? "demo" : "unavailable";

  return (
    <SpaGuestTheme appearance={appearance} surface="booking" className="relative min-h-screen overflow-clip">
      <div
        className="pointer-events-none absolute inset-0 print:hidden"
        style={{
          background:
            "radial-gradient(circle at 12% 0%, var(--ps-wash-a), transparent 42%), radial-gradient(circle at 88% 8%, var(--ps-wash-b), transparent 36%), linear-gradient(160deg, var(--ps-bg) 0%, var(--ps-bg-mid) 55%, var(--ps-bg-end) 100%)",
        }}
      />
      <main className="relative mx-auto grid max-w-6xl gap-10 px-4 py-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:py-14">
        <section className="min-w-0 space-y-5 lg:sticky lg:top-10">
          <SpaBrandMark appearance={appearance} showTagline />
          <h1 className="max-w-xl break-words font-display text-5xl leading-[0.95] sm:text-6xl">
            Give time to unwind
          </h1>
          <p className="max-w-md break-words text-base leading-7" style={{ color: "var(--ps-muted)" }}>
            Send a gift card for any amount, or a voucher for a favorite treatment. The code arrives right away and
            never expires.
          </p>
          <p className="text-sm font-medium" style={{ color: "var(--ps-muted)" }}>
            {DEFAULT_EVENT_LOCATION}
          </p>
          <Link href="/book" className="inline-block text-sm font-medium underline underline-offset-4">
            Book a service instead
          </Link>
        </section>
        <div className="min-w-0 space-y-6">
          <GiftPurchaseForm
            brandName={appearance.brandName}
            paymentMode={paymentMode}
            stripePublishableKey={stripePublishableKey}
          />
          <div className="print:hidden">
            <GiftBalanceCheck />
          </div>
        </div>
      </main>
    </SpaGuestTheme>
  );
}
