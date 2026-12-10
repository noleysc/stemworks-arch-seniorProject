import { z } from "zod";

import { PublicError } from "@/lib/experiences/errors";

export const extraTicketsSchema = z.array(z.object({
  tierKey: z.string().trim().min(1).max(80),
  quantity: z.number().int().min(1).max(8),
})).max(7).default([]);

export type TicketLine = { tierId: string; label: string; quantity: number; unitCents: number };
type TicketStock = { id: string; key: string; label: string; priceCents: number; isActive: boolean; unlockCode: string | null };

export function ticketOrder<T extends TicketStock>(tiers: T[], tierKey: string, ticketQuantity: number, extra: z.output<typeof extraTicketsSchema>, unlockCode: string) {
  const selections = [{ tierKey, quantity: ticketQuantity }, ...extra];
  if (new Set(selections.map((item) => item.tierKey)).size !== selections.length) {
    throw new PublicError("Select each ticket type once.");
  }
  const quantity = selections.reduce((count, item) => count + item.quantity, 0);
  if (quantity > 8) throw new PublicError("Choose up to eight tickets per registration.");
  const lines = selections.map((item) => {
    const tier = tiers.find((option) => option.key === item.tierKey && option.isActive);
    if (!tier || (tier.unlockCode && tier.unlockCode !== unlockCode)) {
      throw new PublicError("That ticket type is no longer available. Choose another ticket type.", 409);
    }
    return { tier, quantity: item.quantity };
  });
  return { lines, quantity, subtotalCents: lines.reduce((sum, item) => sum + item.quantity * item.tier.priceCents, 0) };
}

export function storedTicketLines(row: { ticketMix?: string | null; tierId: string | null; ticketQuantity: number }): Pick<TicketLine, "tierId" | "quantity">[] {
  if (row.ticketMix) return JSON.parse(row.ticketMix);
  return row.tierId ? [{ tierId: row.tierId, quantity: row.ticketQuantity }] : [];
}

export function ticketLabels(row: { ticketMix?: string | null }, fallback: string | null) {
  if (!row.ticketMix) return fallback;
  return (JSON.parse(row.ticketMix) as TicketLine[]).map(({ label, quantity }) => `${quantity} × ${label}`).join(", ");
}

export function soldTicketsByTier(rows: Parameters<typeof storedTicketLines>[0][]) {
  const result = new Map<string, number>();
  for (const row of rows) {
    for (const { tierId, quantity } of storedTicketLines(row)) result.set(tierId, (result.get(tierId) ?? 0) + quantity);
  }
  return result;
}

export function ticketRevenueByTier(row: { ticketMix: string | null; tierId: string | null; amountPaidCents: number; refundedCents: number }) {
  const amount = row.amountPaidCents - row.refundedCents;
  if (!row.ticketMix) return row.tierId ? [{ tierId: row.tierId, amount }] : [];
  const lines = JSON.parse(row.ticketMix) as TicketLine[];
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0);
  let cumulative = 0;
  let allocated = 0;
  return lines.map((line) => {
    cumulative += line.quantity * line.unitCents;
    const share = subtotal ? Math.round(amount * cumulative / subtotal) : 0;
    const value = share - allocated;
    allocated = share;
    return { tierId: line.tierId, amount: value };
  });
}
