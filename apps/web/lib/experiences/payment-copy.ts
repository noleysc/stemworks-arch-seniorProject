/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** Client-safe checkout copy. Uses only NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY. */
export function paymentCheckoutHint(): string {
  if (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim()) {
    return "Card is charged through Stripe. In test mode use Visa 4242 4242 4242 4242.";
  }
  return "Card is charged when you pay. Local demo mode accepts Visa 4242 4242 4242 4242.";
}

export function isStripeTestCheckout(): boolean {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";
  return key.startsWith("pk_test_");
}
