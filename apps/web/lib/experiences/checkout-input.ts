/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";
import { checkoutPromoSchema } from "@/lib/experiences/event-promo";
import { extraTicketsSchema } from "@/lib/experiences/ticket-mix";

export const SMS_REMINDER_DISCLOSURE = "Text me one reminder for this event. Message and data rates may apply. Reply STOP to opt out.";

export function reminderPhone(phone: string) {
  const number = phone.replace(/[().\-\s]/g, "");
  if (/^\d{10}$/.test(number)) return `+1${number}`;
  if (/^1\d{10}$/.test(number)) return `+${number}`;
  return /^\+[1-9]\d{7,14}$/.test(number) ? number : null;
}

/** Guest details shared by the checkout form and the server; safe to import in the browser. */
export const registrationDetailsSchema = z.object({
  fullName: z.string().trim().min(1, "Name is required.").max(160),
  email: z.string().trim().email("A valid email is required.").max(200),
  phone: z.string().trim().min(7, "Phone number is required.").max(40)
    .regex(/^[0-9+().\-\s]+$/, "Enter a valid phone number."),
  tierKey: z.string().trim().min(1, "Choose a ticket."),
  ticketQuantity: z.coerce.number().int().min(1).max(8).default(1),
  additionalTickets: extraTicketsSchema,
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
  guestNote: z.string().trim().max(120).optional().or(z.literal("")),
  showOnGuestWall: z.boolean().default(true),
  networkOptIn: z.boolean().default(false),
  vendorOptIns: z.record(z.string(), z.boolean()).default({}),
  smsReminder: z.boolean().default(false),
  answers: z.record(z.string().uuid(), z.string().trim().max(1200)).default({}),
  promoCode: checkoutPromoSchema,
  unlockCode: checkoutPromoSchema,
  referralSource: z.string().max(60).optional(),
}).refine((value) => !value.smsReminder || reminderPhone(value.phone) !== null, {
  path: ["phone"], message: "Enter a mobile number with its country code for text reminders.",
});

export type RegistrationDetails = z.infer<typeof registrationDetailsSchema>;
