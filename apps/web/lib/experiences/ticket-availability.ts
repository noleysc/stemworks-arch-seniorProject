import { z } from "zod";

import { PublicError } from "@/lib/experiences/errors";

const localDateTime = z.string().refine((value) => {
  const parsed = new Date(`${value}:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) &&
    Number.isFinite(+parsed) && parsed.toISOString().startsWith(value);
}, "Enter a valid sale date and time.").or(z.literal(""));

export const ticketAvailabilitySchema = z.object({
  salesStart: localDateTime.optional(),
  salesEnd: localDateTime.optional(),
  requiresApproval: z.boolean().optional(),
  unlockCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{0,32}$/, "Use letters, numbers, hyphens, or underscores in access codes.").optional(),
});

export const occupiedStatuses = ["registered", "confirmed", "attended", "no_show"];
export const reservedStatuses = [...occupiedStatuses, "approving", "payment_processing"];

export function ticketAvailability(input: z.input<typeof ticketAvailabilitySchema>) {
  const salesStart = input.salesStart || null;
  const salesEnd = input.salesEnd || null;
  if (salesStart && salesEnd && salesStart >= salesEnd) {
    throw new PublicError("Ticket sales must end after they start.");
  }
  return { salesStart, salesEnd, requiresApproval: input.requiresApproval ?? false, unlockCode: input.unlockCode || null };
}

export function saleStatus(tier: { salesStart: string | null; salesEnd: string | null }, timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const local = `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
  if (tier.salesStart && tier.salesStart > local) return "Sales have not started";
  if (tier.salesEnd && tier.salesEnd <= local) return "Sales closed";
  return null;
}
