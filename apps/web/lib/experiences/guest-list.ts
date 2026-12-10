/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { csvEscape } from "@/lib/csv";
import type { listRegistrations } from "@/lib/experiences/events";

export type GuestRegistration = Awaited<ReturnType<typeof listRegistrations>>[number];

export function guestListToCsv(registrations: GuestRegistration[]) {
  const header = "name,email,ticket_type,ticket_quantity,status,confirmation_code,registered_at,checked_in_at,registration_answers";
  const rows = registrations.map((row) =>
    [
      row.guest.fullName,
      row.guest.email,
      row.tierLabel,
      row.ticketQuantity,
      row.status,
      row.confirmationCode,
      row.createdAt,
      row.checkedInAt,
      row.answers.map(({ label, answer }) => `${label}: ${answer}`).join("\n"),
    ].map((value) => {
      // Spreadsheet apps can otherwise interpret guest-supplied text as a formula.
      const unsafe = typeof value === "string" && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(value);
      return csvEscape(unsafe ? `'${value}` : value);
    }).join(","),
  );
  return `${[header, ...rows].join("\r\n")}\r\n`;
}
