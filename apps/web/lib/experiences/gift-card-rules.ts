/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** Client-safe gift card and voucher rules. No database or secrets here. */

export const GIFT_KINDS = ["card", "voucher"] as const;
export type GiftKind = (typeof GIFT_KINDS)[number];

export const GIFT_SOURCES = ["online", "desk", "complimentary"] as const;
export type GiftSource = (typeof GIFT_SOURCES)[number];

export const GIFT_CARD_MIN_CENTS = 1_000;
export const GIFT_CARD_MAX_CENTS = 100_000;
export const GIFT_CARD_PRESET_CENTS = [5_000, 10_000, 15_000, 20_000] as const;

/** No 0, 1, I, L or O, so a code read aloud or typed from a printout is unambiguous. */
export const GIFT_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const GIFT_CODE_LENGTH = 16;
const CODE_PREFIX = "GIFT";
const CODE_BODY = new RegExp(`^[${GIFT_CODE_ALPHABET}]{${GIFT_CODE_LENGTH}}$`);

export type GiftState = "pending" | "active" | "redeemed" | "expired" | "void";

export type GiftSnapshot = {
  kind: GiftKind | string;
  status: string;
  balanceCents: number;
  serviceKey: string | null;
  serviceTitle?: string | null;
  expiresOn: string | null;
};

export type GiftEntryRecord = {
  id: string;
  kind: string;
  amountCents: number;
  balanceAfterCents: number;
  appointmentId: string | null;
  /** A redemption with no appointment behind it that staff may return to the balance. */
  returnable: boolean;
  note: string | null;
  actor: string | null;
  createdAt: string;
};

export type GiftRecord = {
  id: string;
  kind: GiftKind | string;
  state: GiftState;
  source: GiftSource | string;
  maskedCode: string;
  initialCents: number;
  balanceCents: number;
  serviceKey: string | null;
  serviceTitle: string | null;
  purchaserName: string;
  purchaserEmail: string | null;
  recipientName: string;
  recipientEmail: string | null;
  message: string | null;
  amountPaidCents: number;
  refundedCents: number;
  paymentBrand: string | null;
  paymentLast4: string | null;
  expiresOn: string | null;
  issuedBy: string | null;
  issuedAt: string | null;
  emailedAt: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  entries: GiftEntryRecord[];
};

/** What a guest may learn from a code alone. Never includes names, emails, or payment details. */
export type GiftBalance = GiftSnapshot & { state: GiftState; codeLast4: string | null };

export type GiftSummary = {
  activeCount: number;
  outstandingCents: number;
  soldCents: number;
  complimentaryCents: number;
  redeemedCents: number;
};

export function giftEntryLabel(kind: string): string {
  return {
    issue: "Issued",
    redeem: "Redeemed",
    restore: "Returned to balance",
    void: "Voided",
    refund: "Purchase refunded",
    convert: "Converted to gift card",
    code_replaced: "Code replaced",
  }[kind] ?? kind;
}

/** Returns the 16-character code body, or null when the text cannot be a gift code. */
export function normalizeGiftCode(raw: string | null | undefined): string | null {
  const compact = (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = compact.length === CODE_PREFIX.length + GIFT_CODE_LENGTH && compact.startsWith(CODE_PREFIX)
    ? compact.slice(CODE_PREFIX.length)
    : compact;
  return CODE_BODY.test(body) ? body : null;
}

export function formatGiftCode(body: string): string {
  return `${CODE_PREFIX}-${body.match(/.{1,4}/g)?.join("-") ?? body}`;
}

export function maskedGiftCode(last4: string | null | undefined): string {
  return last4 ? `${CODE_PREFIX}-····-····-····-${last4}` : "Code not issued";
}

export function giftState(gift: Pick<GiftSnapshot, "status" | "balanceCents" | "expiresOn">, today: string): GiftState {
  if (gift.status === "void") return "void";
  if (gift.status === "payment_processing" || gift.status === "payment_failed") return "pending";
  if (gift.status === "redeemed" || gift.balanceCents <= 0) return "redeemed";
  if (gift.expiresOn && gift.expiresOn < today) return "expired";
  return "active";
}

export function giftStateLabel(state: GiftState): string {
  return { pending: "Payment pending", active: "Active", redeemed: "Fully used", expired: "Expired", void: "Voided" }[state];
}

export function giftKindLabel(kind: string): string {
  return kind === "voucher" ? "Gift voucher" : "Gift card";
}

export type GiftCoverage =
  | { ok: true; appliedCents: number; debitCents: number; remainingDueCents: number; balanceAfterCents: number }
  | { ok: false; reason: string };

/**
 * What a gift pays toward one service.
 * A card pays down the amount due from its balance. A voucher is used whole and covers
 * everything due on its named service, even if the menu price changed after it was sold.
 */
export function giftCoverage(
  gift: GiftSnapshot,
  target: { serviceKey: string; amountDueCents: number },
  today: string,
): GiftCoverage {
  const state = giftState(gift, today);
  if (state === "void") return { ok: false, reason: "That gift code has been cancelled. Contact the spa for help." };
  if (state === "pending") return { ok: false, reason: "That gift is not active yet. Contact the spa for help." };
  if (state === "expired") return { ok: false, reason: `That gift expired on ${gift.expiresOn}.` };
  if (state === "redeemed") {
    return { ok: false, reason: gift.kind === "voucher" ? "That gift voucher has already been used." : "That gift card has no balance left." };
  }
  if (target.amountDueCents <= 0) return { ok: false, reason: "There is nothing left to pay on this service." };
  if (gift.kind === "voucher") {
    if (gift.serviceKey !== target.serviceKey) {
      return {
        ok: false,
        reason: `That voucher is for ${gift.serviceTitle ?? "a different service"}. Choose that service or ask the spa to convert it to a gift card.`,
      };
    }
    return {
      ok: true,
      appliedCents: target.amountDueCents,
      debitCents: gift.balanceCents,
      remainingDueCents: 0,
      balanceAfterCents: 0,
    };
  }
  const appliedCents = Math.min(gift.balanceCents, target.amountDueCents);
  return {
    ok: true,
    appliedCents,
    debitCents: appliedCents,
    remainingDueCents: target.amountDueCents - appliedCents,
    balanceAfterCents: gift.balanceCents - appliedCents,
  };
}

/** Parses a typed dollar amount ("75", "$75.50") into cents, or null when it is not a valid amount. */
export function giftAmountToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function giftAmountError(cents: number | null): string | null {
  if (cents == null) return "Enter a gift amount in dollars, such as 75 or 75.50.";
  if (cents < GIFT_CARD_MIN_CENTS) return `Gift cards start at $${GIFT_CARD_MIN_CENTS / 100}.`;
  if (cents > GIFT_CARD_MAX_CENTS) return `Gift cards can hold up to $${(GIFT_CARD_MAX_CENTS / 100).toLocaleString("en-US")}.`;
  return null;
}
