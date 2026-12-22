/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** Client-safe checkout copy. Uses only NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY. */
export function paymentCheckoutHint(
  waitsForApproval = false,
  mode?: "stripe" | "demo" | "unavailable",
  publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "",
): string {
  const timing = waitsForApproval
    ? "Your card is authorized now and charged only if the host approves your request."
    : "Your card is charged when you pay.";
  if (mode === "unavailable") return "Card payments are temporarily unavailable.";
  if (mode === "demo" || (!mode && !publishableKey)) return `${timing} Local demo mode accepts Visa 4242 4242 4242 4242.`;
  if (publishableKey.startsWith("pk_test_")) return `${timing} Stripe test mode accepts Visa 4242 4242 4242 4242.`;
  return `${timing} Payments are processed by Stripe.`;
}

export function isStripeTestCheckout(): boolean {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";
  return key.startsWith("pk_test_");
}
