import { z } from "zod";

import { PublicError } from "@/lib/experiences/errors";

const codeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,32}$/, "Use letters, numbers, hyphens, or underscores in promo codes.");

export const eventPromosSchema = z.array(z.object({
  code: codeSchema,
  percent: z.coerce.number().int().min(1).max(100),
})).max(20).refine((rows) => new Set(rows.map(({ code }) => code)).size === rows.length, "Promo codes must be unique.");

export const checkoutPromoSchema = codeSchema.or(z.literal("")).default("");
export type EventPromo = z.infer<typeof eventPromosSchema>[number];

export function readPromos(value: string | null): EventPromo[] {
  return value ? eventPromosSchema.parse(JSON.parse(value)) : [];
}

export function ticketTotal(subtotalCents: number, promos: string | null, code: string) {
  if (!code) return subtotalCents;
  const promo = readPromos(promos).find((item) => item.code === code);
  if (!promo) throw new PublicError("That promo code isn’t valid for this event.");
  return subtotalCents - Math.round(subtotalCents * promo.percent / 100);
}
