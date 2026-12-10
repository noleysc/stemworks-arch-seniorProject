/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** Client-safe checkout copy. Uses only NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY. */
export function paymentCheckoutHint(waitsForApproval = false): string {
  const timing = waitsForApproval
    ? "Your card is authorized now and charged only if the host approves your request."
    : "Your card is charged when you pay.";
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim();
  if (!key) return `${timing} Local demo mode accepts Visa 4242 4242 4242 4242.`;
  if (isStripeTestCheckout()) return `${timing} Stripe test mode accepts Visa 4242 4242 4242 4242.`;
  return `${timing} Payments are processed by Stripe.`;
}

export function isStripeTestCheckout(): boolean {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";
  return key.startsWith("pk_test_");
}
