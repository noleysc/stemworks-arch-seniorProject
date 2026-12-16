/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";
import { PublicError } from "@/lib/experiences/errors";
import {
  getStripeSecretKey,
  requireStripeForHostedCharges,
} from "@/lib/runtime-env";

export const demoCardPaymentSchema = z.object({
  cardholderName: z.string().trim().min(2, "Cardholder name is required.").max(120),
  cardNumber: z.string().trim().min(12).max(23),
  expMonth: z.coerce.number().int().min(1).max(12),
  expYear: z.coerce.number().int().min(2026).max(2100),
  cvc: z.string().trim().regex(/^\d{3,4}$/, "Enter a valid CVC."),
});

export const stripePaymentMethodSchema = z.object({
  paymentMethodId: z.string().regex(/^pm_[A-Za-z0-9_]+$/, "Create a valid card payment method."),
});

export const cardPaymentSchema = z.preprocess((value, ctx) => {
  const parsed = value && typeof value === "object" && "paymentMethodId" in value
    ? stripePaymentMethodSchema.safeParse(value)
    : demoCardPaymentSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  for (const issue of parsed.error.issues) {
    ctx.addIssue(issue as Parameters<typeof ctx.addIssue>[0]);
  }
  return z.NEVER;
}, z.union([stripePaymentMethodSchema, demoCardPaymentSchema]));

export type CardPaymentInput = z.infer<typeof cardPaymentSchema>;

export type ChargeResult = {
  paymentRef: string;
  brand: string;
  last4: string;
  amountCents: number;
  mode: "stripe" | "demo";
  paidAt: Date;
};

export function paymentMode(stripeKey = getStripeSecretKey()): "stripe" | "demo" {
  return stripeKey ? "stripe" : "demo";
}

/** Charge for tickets or spa services. Never persists the full card number. $0 needs no card. */
export async function chargeTicketPayment(input: {
  amountCents: number;
  email: string;
  phone: string;
  fullName: string;
  description: string;
  card?: CardPaymentInput | null;
  authorizeOnly?: boolean;
  stripeKey?: string;
  idempotencyKey?: string;
  /** Event checkout has migrated to browser tokenization; legacy spa callers have not. */
  securePaymentMethodOnly?: boolean;
}): Promise<ChargeResult> {
  if (input.amountCents < 0) {
    throw new PublicError("The amount is invalid. Contact the spa for help.");
  }
  if (input.amountCents === 0) {
    return {
      paymentRef: `comp_free_${createHash("sha256")
        .update(`${input.email}:${input.description}:${randomBytes(6).toString("hex")}`)
        .digest("hex")
        .slice(0, 20)}`,
      brand: "complimentary",
      last4: "",
      amountCents: 0,
      mode: paymentMode(input.stripeKey),
      paidAt: new Date(),
    };
  }

  if (!input.card) {
    throw new PublicError("Payment is required. Enter your card details.");
  }

  const payment = cardPaymentSchema.parse(input.card);
  const stripeKey = input.stripeKey ?? getStripeSecretKey();
  if ("paymentMethodId" in payment) {
    if (!stripeKey) throw new PublicError("Card payments are not configured for this checkout. Contact the organizer for help.");
    if (!input.idempotencyKey) throw new PublicError("This payment request is missing its retry key. Refresh and try again.");
    return chargeWithStripe({
      amountCents: input.amountCents,
      email: input.email,
      phone: input.phone,
      fullName: input.fullName,
      description: input.description,
      paymentMethodId: payment.paymentMethodId,
      authorizeOnly: input.authorizeOnly,
      stripeKey,
      idempotencyKey: input.idempotencyKey,
    });
  }

  if (input.securePaymentMethodOnly || (requireStripeForHostedCharges() && !stripeKey)) {
    throw new PublicError("Secure card entry is required for this checkout. Refresh the page and try again.");
  }

  const card = demoCardPaymentSchema.parse(payment);
  const number = digitsOnly(card.cardNumber);
  if (!luhnValid(number)) throw new PublicError("Enter a valid card number.");
  assertNotExpired(card.expMonth, card.expYear);

  const brand = detectBrand(number);
  const last4 = number.slice(-4);
  if (stripeKey) {
    const Stripe = (await import("stripe")).default;
    const stripe = new Stripe(stripeKey, { timeout: 8_000, maxNetworkRetries: 0 });
    const method = await stripe.paymentMethods.create({
      type: "card",
      card: { number, exp_month: card.expMonth, exp_year: card.expYear, cvc: card.cvc },
      billing_details: {
        name: card.cardholderName || input.fullName,
        email: input.email,
        phone: input.phone,
      },
    });
    return chargeWithStripe({
      amountCents: input.amountCents,
      email: input.email,
      phone: input.phone,
      fullName: input.fullName,
      description: input.description,
      paymentMethodId: method.id,
      authorizeOnly: input.authorizeOnly,
      stripeKey,
      idempotencyKey: input.idempotencyKey,
    });
  }

  return chargeDemo({
    amountCents: input.amountCents,
    number,
    brand,
    last4,
    cvc: card.cvc,
  });
}

async function chargeWithStripe(input: {
  amountCents: number;
  email: string;
  phone: string;
  fullName: string;
  description: string;
  paymentMethodId: string;
  authorizeOnly?: boolean;
  stripeKey: string;
  idempotencyKey?: string;
}): Promise<ChargeResult> {
  const Stripe = (await import("stripe")).default;
  const stripe = new Stripe(input.stripeKey, { timeout: 8_000, maxNetworkRetries: 0 });

  let intent;
  try {
    intent = await stripe.paymentIntents.create({
      amount: input.amountCents,
      currency: "usd",
      confirm: true,
      description: input.description,
      receipt_email: input.email,
      payment_method: input.paymentMethodId,
      capture_method: input.authorizeOnly ? "manual" : "automatic",
      automatic_payment_methods: {
        enabled: true,
        allow_redirects: "never",
      },
    }, input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeCardError ||
        error instanceof Stripe.errors.StripeInvalidRequestError) {
      throw new PublicError(error.message || "Your card could not be authorized. Try another card.");
    }
    throw error;
  }

  if (intent.status !== (input.authorizeOnly ? "requires_capture" : "succeeded")) {
    throw new PublicError("Your payment could not be completed. Check your payment status or contact the organizer before trying again.");
  }
  const method = await stripe.paymentMethods.retrieve(input.paymentMethodId);
  const card = method.card;

  return {
    paymentRef: intent.id,
    brand: card?.brand ?? "card",
    last4: card?.last4 ?? "",
    amountCents: input.amountCents,
    mode: "stripe",
    paidAt: new Date(),
  };
}

export async function settleTicketAuthorization(ref: string, action: "capture" | "cancel", stripeKey = getStripeSecretKey()) {
  if (ref.startsWith("pay_demo_")) return action === "capture" ? "succeeded" : "canceled";
  if (!ref.startsWith("pi_") || !stripeKey) throw new PublicError("Configure the original payment account before reviewing this ticket.", 409);
  const Stripe = (await import("stripe")).default;
  const stripe = new Stripe(stripeKey);
  const options = { idempotencyKey: `event-authorization-${action}-${ref}` };
  try {
    let intent = await stripe.paymentIntents.retrieve(ref);
    if (action === "capture" && intent.status === "requires_capture") {
      intent = await stripe.paymentIntents.capture(ref, {}, options);
    }
    if (action === "cancel" && intent.status === "requires_capture") {
      intent = await stripe.paymentIntents.cancel(ref, {}, options);
    }
    if (action === "capture" && intent.status !== "succeeded") {
      throw new Error(`Payment intent is ${intent.status}`);
    }
    if (action === "cancel" && intent.status !== "canceled") {
      throw new Error(`Payment intent is ${intent.status}`);
    }
    return intent.status;
  } catch {
    throw new PublicError("The payment authorization could not be updated. Check the payment provider before retrying.", 409);
  }
}

function chargeDemo(input: {
  amountCents: number;
  number: string;
  brand: string;
  last4: string;
  cvc: string;
}): ChargeResult {
  // Decline classic Stripe test decline cards in demo so failures are exercisable.
  if (input.number === "4000000000000002") {
    throw new PublicError("Your card was declined. Try another card or contact your bank.");
  }
  if (!/^4\d{12,18}$/.test(input.number) && !/^5[1-5]\d{14}$/.test(input.number)) {
    throw new PublicError("Demo checkout accepts Visa or Mastercard test numbers (e.g. 4242 4242 4242 4242).");
  }
  if (input.cvc === "000") throw new PublicError("Your card was declined. Try another card or contact your bank.");

  const paymentRef = `pay_demo_${createHash("sha256")
    .update(`${input.last4}:${input.amountCents}:${randomBytes(8).toString("hex")}`)
    .digest("hex")
    .slice(0, 24)}`;

  return {
    paymentRef,
    brand: input.brand,
    last4: input.last4,
    amountCents: input.amountCents,
    mode: "demo",
    paidAt: new Date(),
  };
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function luhnValid(number: string) {
  if (!/^\d{12,19}$/.test(number)) return false;
  let sum = 0;
  let alt = false;
  for (let i = number.length - 1; i >= 0; i -= 1) {
    let n = Number(number[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function assertNotExpired(month: number, year: number) {
  const now = new Date();
  const exp = new Date(Date.UTC(year, month, 0, 23, 59, 59));
  if (exp < now) throw new PublicError("Your card has expired. Use another card.");
}

function detectBrand(number: string) {
  if (/^4/.test(number)) return "visa";
  if (/^5[1-5]/.test(number)) return "mastercard";
  if (/^3[47]/.test(number)) return "amex";
  return "card";
}

/**
 * Refund a prior charge when possible.
 * Stripe PaymentIntents (`pi_…`) are refunded via the API.
 * Demo / manual refs are recorded as refunded locally only.
 */
export async function refundPayment(paymentRef: string | null | undefined, options?: {
  amountCents: number; idempotencyKey: string; stripeKey?: string;
}): Promise<{ mode: "stripe" | "local" }> {
  const ref = paymentRef?.trim() ?? "";
  if (!ref) return { mode: "local" };
  const key = options?.stripeKey ?? getStripeSecretKey();
  if (options && ref.startsWith("pi_") && !key) throw new PublicError("Configure the original payment account before refunding this ticket.", 409);
  if (!ref.startsWith("pi_") || !key) {
    return { mode: "local" };
  }

  const Stripe = (await import("stripe")).default;
  const stripe = new Stripe(key);
  try {
    const refund = await stripe.refunds.create({ payment_intent: ref, amount: options?.amountCents }, {
      idempotencyKey: options?.idempotencyKey,
    });
    if (options && !["succeeded", "pending"].includes(refund.status ?? "")) {
      throw new Error("Refund was not accepted");
    }
  } catch {
    throw new PublicError(
      "We couldn’t refund that card charge. Check Stripe or record the refund manually after it clears.",
    );
  }
  return { mode: "stripe" };
}
