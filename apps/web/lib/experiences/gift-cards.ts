/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { createHash, randomInt } from "node:crypto";

import type { GiftCard, GiftCardEntry, Prisma } from "@prisma/client";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { businessToday } from "@/lib/dates";
import { PublicError } from "@/lib/experiences/errors";
import { eventStripeKey } from "@/lib/experiences/event-scope";
import { sendGiftEmail } from "@/lib/experiences/gift-card-mail";
import {
  GIFT_CARD_MAX_CENTS,
  GIFT_CARD_MIN_CENTS,
  GIFT_CODE_ALPHABET,
  GIFT_CODE_LENGTH,
  GIFT_KINDS,
  formatGiftCode,
  giftCoverage,
  giftState,
  maskedGiftCode,
  normalizeGiftCode,
  type GiftBalance,
  type GiftEntryRecord,
  type GiftRecord,
  type GiftSummary,
} from "@/lib/experiences/gift-card-rules";
import { cardPaymentSchema, chargeTicketPayment, refundPayment } from "@/lib/experiences/payments";
import { giftableSpaServices, requireSpaService } from "@/lib/experiences/spa-menu";
import { ensurePamperedEvents } from "@/lib/tenancy";

type Db = Prisma.TransactionClient;
type GiftWithEntries = GiftCard & { entries?: GiftCardEntry[] };

const STAFF_MIN_CENTS = 100;
/** A purchaser who never saw their code may fetch a fresh one this long after buying. */
const CODE_RECOVERY_MS = 30 * 60 * 1000;

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
const optionalEmail = z.string().trim().email().max(200).optional().or(z.literal(""));

export const purchaseGiftSchema = z.object({
  kind: z.enum(GIFT_KINDS),
  amountCents: z.number().int().min(GIFT_CARD_MIN_CENTS).max(GIFT_CARD_MAX_CENTS).optional(),
  serviceKey: z.string().trim().min(1).max(80).optional(),
  purchaserName: z.string().trim().min(1).max(160),
  purchaserEmail: z.string().trim().email().max(200),
  recipientName: z.string().trim().min(1).max(160),
  recipientEmail: optionalEmail,
  message: optionalText(500),
  paymentRequestId: z.string().uuid(),
  payment: cardPaymentSchema,
});

export const issueGiftSchema = z.object({
  kind: z.enum(GIFT_KINDS),
  amountCents: z.number().int().min(STAFF_MIN_CENTS).max(GIFT_CARD_MAX_CENTS).optional(),
  serviceKey: z.string().trim().min(1).max(80).optional(),
  /** desk = paid at the front desk by cash or terminal; complimentary = no money taken. */
  source: z.enum(["desk", "complimentary"]),
  purchaserName: optionalText(160),
  purchaserEmail: optionalEmail,
  recipientName: z.string().trim().min(1).max(160),
  recipientEmail: optionalEmail,
  message: optionalText(500),
  expiresOn: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  sendEmail: z.boolean().optional(),
});

export const voidGiftSchema = z.object({
  reason: z.string().trim().min(3).max(300),
  refund: z.boolean().optional(),
});

export type IssuedGift = { gift: GiftRecord; code: string | null; emailedTo: string | null };

export function hashGiftCode(body: string) {
  return createHash("sha256").update(`stemworks-gift:${body}`).digest("hex");
}

export function newGiftCode() {
  const body = Array.from({ length: GIFT_CODE_LENGTH }, () => GIFT_CODE_ALPHABET[randomInt(GIFT_CODE_ALPHABET.length)]).join("");
  return { body, code: formatGiftCode(body), codeHash: hashGiftCode(body), codeLast4: body.slice(-4) };
}

function emptyToNull(value: string | undefined | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function giftOffer(input: { kind: string; amountCents?: number; serviceKey?: string }) {
  if (input.kind === "voucher") {
    if (!input.serviceKey) throw new PublicError("Choose the service this voucher is for.");
    const service = requireSpaService(input.serviceKey);
    if (!service.menuPriceCents) {
      throw new PublicError("That service needs a quoted price, so it can’t be sold as a voucher. Choose a gift card instead.");
    }
    if (!giftableSpaServices().some((item) => item.key === service.key)) {
      throw new PublicError("That special is only offered on certain days, so it can’t be sold as a voucher. Choose a gift card instead.");
    }
    return { kind: "voucher", valueCents: service.menuPriceCents, serviceKey: service.key, serviceTitle: service.title };
  }
  if (!input.amountCents) throw new PublicError("Choose a gift card amount.");
  return { kind: "card", valueCents: input.amountCents, serviceKey: null, serviceTitle: null };
}

function toEntry(entry: GiftCardEntry, reversed: Set<string>): GiftEntryRecord {
  return {
    id: entry.id,
    kind: entry.kind,
    amountCents: entry.amountCents,
    balanceAfterCents: entry.balanceAfterCents,
    appointmentId: entry.appointmentId,
    returnable: entry.kind === "redeem" && !entry.appointmentId && !reversed.has(entry.id),
    note: entry.note,
    actor: entry.actor,
    createdAt: entry.createdAt.toISOString(),
  };
}

function toRecord(gift: GiftWithEntries, today = businessToday()): GiftRecord {
  const entries = gift.entries ?? [];
  const reversed = new Set(entries.flatMap((entry) => (entry.reversesEntryId ? [entry.reversesEntryId] : [])));
  return {
    id: gift.id,
    kind: gift.kind,
    state: giftState(gift, today),
    source: gift.source,
    maskedCode: maskedGiftCode(gift.codeLast4),
    initialCents: gift.initialCents,
    balanceCents: gift.balanceCents,
    serviceKey: gift.serviceKey,
    serviceTitle: gift.serviceTitle,
    purchaserName: gift.purchaserName,
    purchaserEmail: gift.purchaserEmail,
    recipientName: gift.recipientName,
    recipientEmail: gift.recipientEmail,
    message: gift.message,
    amountPaidCents: gift.amountPaidCents,
    refundedCents: gift.refundedCents,
    paymentBrand: gift.paymentBrand,
    paymentLast4: gift.paymentLast4,
    expiresOn: gift.expiresOn,
    issuedBy: gift.issuedBy,
    issuedAt: gift.issuedAt?.toISOString() ?? null,
    emailedAt: gift.emailedAt?.toISOString() ?? null,
    voidedAt: gift.voidedAt?.toISOString() ?? null,
    voidReason: gift.voidReason,
    entries: entries.map((entry) => toEntry(entry, reversed)),
  };
}

async function lockGift(tx: Db, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "GiftCard" WHERE "id" = ${id} FOR UPDATE`;
  return tx.giftCard.findUnique({ where: { id } });
}

async function findGiftByCode(db: Db, ventureId: string, rawCode: string) {
  const body = normalizeGiftCode(rawCode);
  if (!body) {
    throw new PublicError("Check the gift code and try again. It looks like GIFT-XXXX-XXXX-XXXX-XXXX.");
  }
  const gift = await db.giftCard.findUnique({ where: { codeHash: hashGiftCode(body) } });
  if (!gift || gift.ventureId !== ventureId) {
    throw new PublicError("We couldn’t find a gift with that code. Check it and try again.", 404);
  }
  return gift;
}

async function emailCode(gift: GiftCard, code: string, replaced = false) {
  const to = gift.recipientEmail ?? gift.purchaserEmail;
  if (!to) return null;
  const sent = await sendGiftEmail({
    to,
    code,
    kind: gift.kind,
    valueCents: gift.initialCents,
    serviceTitle: gift.serviceTitle,
    recipientName: gift.recipientEmail ? gift.recipientName : gift.purchaserName,
    purchaserName: gift.purchaserName,
    message: gift.message,
    expiresOn: gift.expiresOn,
    replaced,
  });
  if (!sent) return null;
  await prisma.giftCard.update({ where: { id: gift.id }, data: { emailedAt: new Date() } });
  return to;
}

async function issuedResult(id: string, code: string | null, emailedTo: string | null): Promise<IssuedGift> {
  const gift = await prisma.giftCard.findUniqueOrThrow({ where: { id } });
  return { gift: toRecord(gift), code, emailedTo };
}

/**
 * Public purchase. The gift row is reserved first, the card is charged outside any transaction
 * under a retry-safe key, and the code is minted only once the charge succeeds.
 */
export async function purchaseGift(raw: z.input<typeof purchaseGiftSchema>): Promise<IssuedGift> {
  const input = purchaseGiftSchema.parse(raw);
  const offer = giftOffer(input);
  const venture = await ensurePamperedEvents();
  const stripeKey = eventStripeKey("pampered_soul");
  const paymentMethodId = "paymentMethodId" in input.payment ? input.payment.paymentMethodId : null;

  let gift = await prisma.giftCard.findUnique({ where: { paymentRequestId: input.paymentRequestId } });
  if (!gift) {
    try {
      gift = await prisma.giftCard.create({
        data: {
          ventureId: venture.id,
          kind: offer.kind,
          initialCents: offer.valueCents,
          balanceCents: 0,
          serviceKey: offer.serviceKey,
          serviceTitle: offer.serviceTitle,
          status: "payment_processing",
          source: "online",
          purchaserName: input.purchaserName,
          purchaserEmail: input.purchaserEmail.toLowerCase(),
          recipientName: input.recipientName,
          recipientEmail: emptyToNull(input.recipientEmail)?.toLowerCase() ?? null,
          message: emptyToNull(input.message),
          paymentRef: paymentMethodId,
          paymentRequestId: input.paymentRequestId,
        },
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code !== "P2002") throw error;
      gift = await prisma.giftCard.findUnique({ where: { paymentRequestId: input.paymentRequestId } });
    }
  }
  if (!gift) throw new PublicError("We couldn’t start that gift purchase. Refresh the page and try again.", 409);
  if (gift.ventureId !== venture.id || gift.kind !== offer.kind || gift.initialCents !== offer.valueCents ||
      gift.serviceKey !== offer.serviceKey || gift.purchaserEmail !== input.purchaserEmail.toLowerCase()) {
    throw new PublicError("That payment was started for a different gift. Refresh the page and start again.", 409);
  }
  if (gift.status === "payment_failed") {
    throw new PublicError("That payment did not go through. Refresh the page and try again.", 409);
  }
  if (gift.status !== "payment_processing") return recoverPurchasedCode(gift.id);

  let charge: Awaited<ReturnType<typeof chargeTicketPayment>>;
  try {
    charge = await chargeTicketPayment({
      amountCents: offer.valueCents,
      email: gift.purchaserEmail ?? input.purchaserEmail,
      phone: "",
      fullName: gift.purchaserName,
      description: offer.serviceTitle ? `Gift voucher: ${offer.serviceTitle}` : "Spa gift card",
      // A retry must present the payment method the first attempt used, or the provider rejects the reused key.
      card: gift.paymentRef?.startsWith("pm_") ? { paymentMethodId: gift.paymentRef } : input.payment,
      stripeKey,
      idempotencyKey: `gift-purchase-${input.paymentRequestId}`,
      securePaymentMethodOnly: Boolean(stripeKey),
    });
  } catch (error) {
    if (error instanceof PublicError) {
      await prisma.giftCard.updateMany({
        where: { id: gift.id, status: "payment_processing" },
        data: { status: "payment_failed" },
      });
    }
    throw error;
  }

  const minted = newGiftCode();
  const giftId = gift.id;
  const claimed = await prisma.$transaction(async (tx) => {
    const claim = await tx.giftCard.updateMany({
      where: { id: giftId, status: "payment_processing" },
      data: {
        status: "active",
        codeHash: minted.codeHash,
        codeLast4: minted.codeLast4,
        balanceCents: offer.valueCents,
        amountPaidCents: charge.amountCents,
        paymentRef: charge.paymentRef,
        paymentBrand: charge.brand,
        paymentLast4: charge.last4 || null,
        issuedAt: charge.paidAt,
      },
    });
    if (!claim.count) return false;
    await tx.giftCardEntry.create({
      data: {
        giftCardId: giftId,
        kind: "issue",
        amountCents: offer.valueCents,
        balanceAfterCents: offer.valueCents,
        note: "Purchased online",
      },
    });
    return true;
  });
  if (!claimed) {
    throw new PublicError("This gift purchase is already being completed. Check your email for the code or contact the spa.", 409);
  }

  const emailedTo = await emailCode({ ...gift, initialCents: offer.valueCents }, minted.code);
  return issuedResult(gift.id, minted.code, emailedTo);
}

/** The payment already succeeded but the buyer's browser never received the code. */
async function recoverPurchasedCode(id: string): Promise<IssuedGift> {
  const minted = newGiftCode();
  const outcome = await prisma.$transaction(async (tx) => {
    const gift = await lockGift(tx, id);
    if (!gift || gift.status !== "active") return "contact" as const;
    if (gift.emailedAt) return "emailed" as const;
    const used = await tx.giftCardEntry.count({ where: { giftCardId: id, kind: "redeem" } });
    if (used || !gift.issuedAt || Date.now() - gift.issuedAt.getTime() > CODE_RECOVERY_MS) return "contact" as const;
    await tx.giftCard.update({ where: { id }, data: { codeHash: minted.codeHash, codeLast4: minted.codeLast4 } });
    await tx.giftCardEntry.create({
      data: {
        giftCardId: id,
        kind: "code_replaced",
        amountCents: 0,
        balanceAfterCents: gift.balanceCents,
        note: "Checkout retried before the code was shown",
      },
    });
    return "reissued" as const;
  });
  if (outcome === "contact") {
    throw new PublicError("This gift was already purchased. Check your email for the code or contact the spa for a replacement.", 409);
  }
  const gift = await prisma.giftCard.findUniqueOrThrow({ where: { id } });
  return outcome === "emailed"
    ? { gift: toRecord(gift), code: null, emailedTo: gift.recipientEmail ?? gift.purchaserEmail }
    : { gift: toRecord(gift), code: minted.code, emailedTo: null };
}

/** Staff issue a gift sold at the desk (cash or terminal) or given away as a complimentary gift. */
export async function issueGift(raw: z.input<typeof issueGiftSchema>, actor?: string | null): Promise<IssuedGift> {
  const input = issueGiftSchema.parse(raw);
  const offer = giftOffer(input);
  const venture = await ensurePamperedEvents();
  const complimentary = input.source === "complimentary";
  const expiresOn = emptyToNull(input.expiresOn);
  if (expiresOn && !complimentary) {
    throw new PublicError("Paid gift cards and vouchers can’t expire. Remove the expiry date, or issue it as complimentary.");
  }
  if (expiresOn && expiresOn < businessToday()) throw new PublicError("Choose an expiry date that is today or later.");

  const minted = newGiftCode();
  const now = new Date();
  const spaName = "The Pampered Soul";
  const gift = await prisma.giftCard.create({
    data: {
      ventureId: venture.id,
      kind: offer.kind,
      codeHash: minted.codeHash,
      codeLast4: minted.codeLast4,
      initialCents: offer.valueCents,
      balanceCents: offer.valueCents,
      serviceKey: offer.serviceKey,
      serviceTitle: offer.serviceTitle,
      status: "active",
      source: input.source,
      purchaserName: emptyToNull(input.purchaserName) ?? (complimentary ? spaName : input.recipientName),
      purchaserEmail: emptyToNull(input.purchaserEmail)?.toLowerCase() ?? null,
      recipientName: input.recipientName,
      recipientEmail: emptyToNull(input.recipientEmail)?.toLowerCase() ?? null,
      message: emptyToNull(input.message),
      amountPaidCents: complimentary ? 0 : offer.valueCents,
      paymentRef: complimentary ? null : `manual_${now.getTime().toString(36)}`,
      paymentBrand: complimentary ? "complimentary" : "manual",
      expiresOn,
      issuedBy: emptyToNull(actor),
      issuedAt: now,
      entries: {
        create: {
          kind: "issue",
          amountCents: offer.valueCents,
          balanceAfterCents: offer.valueCents,
          note: complimentary ? "Complimentary gift" : "Sold at the desk",
          actor: emptyToNull(actor),
        },
      },
    },
  });
  const emailedTo = input.sendEmail ? await emailCode(gift, minted.code) : null;
  return issuedResult(gift.id, minted.code, emailedTo);
}

/** Balance check from the code alone. Returns no names, emails, or payment details. */
export async function giftBalance(rawCode: string): Promise<GiftBalance> {
  const venture = await ensurePamperedEvents();
  const gift = await findGiftByCode(prisma, venture.id, rawCode);
  return {
    kind: gift.kind,
    status: gift.status,
    state: giftState(gift, businessToday()),
    balanceCents: gift.balanceCents,
    serviceKey: gift.serviceKey,
    serviceTitle: gift.serviceTitle,
    expiresOn: gift.expiresOn,
    codeLast4: gift.codeLast4,
  };
}

export type GiftRedemption = {
  entryId: string;
  giftCardId: string;
  kind: string;
  appliedCents: number;
  balanceAfterCents: number;
  codeLast4: string | null;
};

/** Checks what a code would cover without spending it. Throws the guest-facing reason when it cannot be used. */
export async function quoteGift(
  rawCode: string,
  target: { ventureId: string; serviceKey: string; amountDueCents: number },
) {
  const gift = await findGiftByCode(prisma, target.ventureId, rawCode);
  const coverage = giftCoverage(gift, target, businessToday());
  if (!coverage.ok) throw new PublicError(coverage.reason, 409);
  return coverage;
}

/** Spends a gift toward one service. Call inside a transaction; the gift row is locked until it commits. */
export async function redeemGift(
  tx: Db,
  input: {
    ventureId: string;
    code: string;
    serviceKey: string;
    amountDueCents: number;
    appointmentId?: string | null;
    note?: string | null;
    actor?: string | null;
  },
): Promise<GiftRedemption> {
  const found = await findGiftByCode(tx, input.ventureId, input.code);
  const gift = await lockGift(tx, found.id);
  if (!gift || gift.codeHash !== found.codeHash) {
    throw new PublicError("We couldn’t find a gift with that code. Check it and try again.", 404);
  }
  const coverage = giftCoverage(gift, input, businessToday());
  if (!coverage.ok) throw new PublicError(coverage.reason, 409);
  await tx.giftCard.update({
    where: { id: gift.id },
    data: { balanceCents: coverage.balanceAfterCents, status: coverage.balanceAfterCents === 0 ? "redeemed" : "active" },
  });
  const entry = await tx.giftCardEntry.create({
    data: {
      giftCardId: gift.id,
      kind: "redeem",
      amountCents: -coverage.debitCents,
      balanceAfterCents: coverage.balanceAfterCents,
      appliedCents: coverage.appliedCents,
      appointmentId: input.appointmentId ?? null,
      note: emptyToNull(input.note),
      actor: emptyToNull(input.actor),
    },
  });
  return {
    entryId: entry.id,
    giftCardId: gift.id,
    kind: gift.kind,
    appliedCents: coverage.appliedCents,
    balanceAfterCents: coverage.balanceAfterCents,
    codeLast4: gift.codeLast4,
  };
}

/** Returns one redemption to its gift. Safe to call twice: a redemption is only ever returned once. */
export async function restoreGiftRedemption(tx: Db, entryId: string, note: string, actor?: string | null) {
  const entry = await tx.giftCardEntry.findUnique({ where: { id: entryId } });
  if (!entry || entry.kind !== "redeem") return 0;
  const gift = await lockGift(tx, entry.giftCardId);
  if (!gift) return 0;
  if (await tx.giftCardEntry.findUnique({ where: { reversesEntryId: entryId } })) return 0;
  const balanceCents = gift.balanceCents - entry.amountCents;
  await tx.giftCard.update({
    where: { id: gift.id },
    data: { balanceCents, status: gift.status === "redeemed" ? "active" : gift.status },
  });
  await tx.giftCardEntry.create({
    data: {
      giftCardId: gift.id,
      kind: "restore",
      amountCents: -entry.amountCents,
      balanceAfterCents: balanceCents,
      appointmentId: entry.appointmentId,
      reversesEntryId: entry.id,
      note,
      actor: emptyToNull(actor),
    },
  });
  return entry.appliedCents;
}

/** Returns every gift redemption on an appointment. Resolves to the cents taken back off the appointment. */
export async function restoreAppointmentGifts(tx: Db, appointmentId: string, note: string, actor?: string | null) {
  const entries = await tx.giftCardEntry.findMany({
    where: { appointmentId, kind: "redeem" },
    orderBy: { createdAt: "asc" },
  });
  let restoredCents = 0;
  for (const entry of entries) restoredCents += await restoreGiftRedemption(tx, entry.id, note, actor);
  return restoredCents;
}

export async function listGifts(options?: { query?: string | null; includePending?: boolean }): Promise<GiftRecord[]> {
  const venture = await ensurePamperedEvents();
  const query = options?.query?.trim() ?? "";
  const codeBody = normalizeGiftCode(query);
  const text = { contains: query, mode: "insensitive" as const };
  const rows = await prisma.giftCard.findMany({
    where: {
      ventureId: venture.id,
      ...(options?.includePending ? {} : { status: { in: ["active", "redeemed", "void"] } }),
      ...(codeBody
        ? { codeHash: hashGiftCode(codeBody) }
        : query
          ? {
              OR: [
                { recipientName: text }, { recipientEmail: text }, { purchaserName: text }, { purchaserEmail: text },
                { serviceTitle: text }, { codeLast4: query.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-4) || "-" },
              ],
            }
          : {}),
    },
    include: { entries: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const today = businessToday();
  return rows.map((row) => toRecord(row, today));
}

export async function giftSummary(): Promise<GiftSummary> {
  const venture = await ensurePamperedEvents();
  const today = businessToday();
  const rows = await prisma.giftCard.findMany({
    where: { ventureId: venture.id, status: { in: ["active", "redeemed", "void"] } },
    select: {
      status: true, balanceCents: true, expiresOn: true, source: true, initialCents: true,
      amountPaidCents: true, refundedCents: true,
    },
  });
  const redeemed = await prisma.giftCardEntry.aggregate({
    where: { giftCard: { ventureId: venture.id }, kind: { in: ["redeem", "restore"] } },
    _sum: { amountCents: true },
  });
  const summary: GiftSummary = {
    activeCount: 0, outstandingCents: 0, soldCents: 0, complimentaryCents: 0,
    redeemedCents: -(redeemed._sum.amountCents ?? 0),
  };
  for (const row of rows) {
    summary.soldCents += row.amountPaidCents - row.refundedCents;
    if (row.source === "complimentary" && row.status !== "void") summary.complimentaryCents += row.initialCents;
    if (giftState(row, today) === "active") {
      summary.activeCount += 1;
      summary.outstandingCents += row.balanceCents;
    }
  }
  return summary;
}

async function requireGift(tx: Db, id: string) {
  const venture = await ensurePamperedEvents();
  const gift = await lockGift(tx, id);
  if (!gift || gift.ventureId !== venture.id) throw new PublicError("That gift was not found.", 404);
  return gift;
}

async function loadRecord(id: string) {
  const gift = await prisma.giftCard.findUniqueOrThrow({
    where: { id },
    include: { entries: { orderBy: { createdAt: "asc" } } },
  });
  return toRecord(gift);
}

/** Cancels a gift and writes off its balance. With `refund`, an unused paid gift is also refunded to the buyer. */
export async function voidGift(id: string, raw: z.input<typeof voidGiftSchema>, actor?: string | null) {
  const input = voidGiftSchema.parse(raw);
  const voided = await prisma.$transaction(async (tx) => {
    const gift = await requireGift(tx, id);
    if (gift.status === "void") {
      if (!input.refund) return { gift, refundCents: 0 };
      // Lets staff finish a refund that failed after the gift was already voided.
      const voidEntry = await tx.giftCardEntry.findFirst({ where: { giftCardId: gift.id, kind: "void" } });
      if (!voidEntry || -voidEntry.amountCents !== gift.initialCents) {
        throw new PublicError("Part of this gift was used before it was voided, so the purchase can’t be refunded in full.", 409);
      }
      return { gift, refundCents: Math.max(0, gift.amountPaidCents - gift.refundedCents) };
    }
    if (gift.status !== "active" && gift.status !== "redeemed") {
      throw new PublicError("That gift was never issued, so there is nothing to void.", 409);
    }
    const unused = gift.balanceCents === gift.initialCents;
    if (input.refund && !unused) {
      throw new PublicError("Part of this gift has been used, so the purchase can’t be refunded in full. Void it without a refund, or return the redemptions first.", 409);
    }
    if (input.refund && gift.amountPaidCents <= 0) {
      throw new PublicError("No money was taken for this gift, so there is nothing to refund.", 409);
    }
    await tx.giftCardEntry.create({
      data: {
        giftCardId: gift.id,
        kind: "void",
        amountCents: -gift.balanceCents,
        balanceAfterCents: 0,
        note: input.reason,
        actor: emptyToNull(actor),
      },
    });
    const updated = await tx.giftCard.update({
      where: { id: gift.id },
      data: { status: "void", balanceCents: 0, voidedAt: new Date(), voidReason: input.reason },
    });
    return { gift: updated, refundCents: input.refund ? gift.amountPaidCents : 0 };
  });

  if (voided.refundCents > 0) {
    let mode: "stripe" | "local";
    try {
      ({ mode } = await refundPayment(voided.gift.paymentRef, {
        amountCents: voided.refundCents,
        idempotencyKey: `gift-refund-${voided.gift.id}`,
        stripeKey: eventStripeKey("pampered_soul"),
      }));
    } catch {
      throw new PublicError("The gift is voided, but the card refund did not go through. Try the refund again or refund it in Stripe.", 502);
    }
    await prisma.$transaction(async (tx) => {
      const gift = await lockGift(tx, id);
      if (!gift || gift.refundedCents >= gift.amountPaidCents) return;
      await tx.giftCard.update({ where: { id }, data: { refundedCents: gift.amountPaidCents } });
      await tx.giftCardEntry.create({
        data: {
          giftCardId: id,
          kind: "refund",
          amountCents: 0,
          balanceAfterCents: 0,
          note: mode === "stripe" ? "Refunded to the buyer’s card" : "Refund recorded; return the payment by hand",
          actor: emptyToNull(actor),
        },
      });
    });
  }
  return loadRecord(id);
}

/** Returns a redemption that is not tied to an appointment, such as one left behind by a failed booking. */
export async function returnUnlinkedRedemption(id: string, entryId: string, actor?: string | null) {
  await prisma.$transaction(async (tx) => {
    const gift = await requireGift(tx, id);
    const entry = await tx.giftCardEntry.findUnique({ where: { id: entryId } });
    if (!entry || entry.giftCardId !== gift.id || entry.kind !== "redeem") {
      throw new PublicError("That redemption was not found on this gift.", 404);
    }
    if (entry.appointmentId) {
      throw new PublicError("That redemption paid for an appointment. Refund the appointment to return it.", 409);
    }
    await restoreGiftRedemption(tx, entry.id, "Returned by staff", actor);
  });
  return loadRecord(id);
}

/** Issues a new code for a lost or exposed one. The old code stops working immediately. */
export async function replaceGiftCode(id: string, options?: { sendEmail?: boolean }, actor?: string | null): Promise<IssuedGift> {
  const minted = newGiftCode();
  const gift = await prisma.$transaction(async (tx) => {
    const current = await requireGift(tx, id);
    if (giftState(current, businessToday()) !== "active") {
      throw new PublicError("Only an active gift can get a new code.", 409);
    }
    await tx.giftCardEntry.create({
      data: {
        giftCardId: id,
        kind: "code_replaced",
        amountCents: 0,
        balanceAfterCents: current.balanceCents,
        note: "New code issued; the old code no longer works",
        actor: emptyToNull(actor),
      },
    });
    return tx.giftCard.update({ where: { id }, data: { codeHash: minted.codeHash, codeLast4: minted.codeLast4 } });
  });
  const emailedTo = options?.sendEmail ? await emailCode(gift, minted.code, true) : null;
  return { gift: await loadRecord(id), code: minted.code, emailedTo };
}

/** Turns a service voucher into a gift card holding the voucher's value, usable on any service. */
export async function convertVoucherToCard(id: string, actor?: string | null) {
  await prisma.$transaction(async (tx) => {
    const gift = await requireGift(tx, id);
    if (gift.kind !== "voucher") throw new PublicError("That gift is already a gift card.", 409);
    if (giftState(gift, businessToday()) !== "active") {
      throw new PublicError("Only an unused, active voucher can be converted.", 409);
    }
    await tx.giftCardEntry.create({
      data: {
        giftCardId: id,
        kind: "convert",
        amountCents: 0,
        balanceAfterCents: gift.balanceCents,
        note: `Was a voucher for ${gift.serviceTitle ?? "a service"}`,
        actor: emptyToNull(actor),
      },
    });
    await tx.giftCard.update({ where: { id }, data: { kind: "card", serviceKey: null, serviceTitle: null } });
  });
  return loadRecord(id);
}
