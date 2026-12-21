/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** Largest single amount the finance API accepts (see `amountCents` in finance-input.ts): $1,000,000.00. */
export const maxAmountCents = 100_000_000;

const tooLarge = "Enter an amount no greater than $1,000,000.00.";

export type CentsResult = { ok: true; cents: number } | { ok: false; error: string };

// Optional "$", whole dollars (plain or with correct thousands commas), optional 1–2 decimal places.
const dollarPattern = /^\$?(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{1,2}))?$/;

/**
 * Converts a user-entered dollar string ("125.50", "$1,250", ".5") into integer cents.
 * Parsing is done on the digits as text, never through floating point, so "0.29" is exactly 29.
 * Only positive amounts up to `maxAmountCents` are accepted, matching the existing API contract.
 */
export function parseDollarsToCents(raw: string): CentsResult {
  const value = raw.trim();
  if (!value) return { ok: false, error: "Enter an amount." };
  if (value.startsWith("-")) return { ok: false, error: "Enter an amount greater than $0.00." };
  if (/\.\d{3,}$/.test(value)) return { ok: false, error: "Use at most two decimal places." };
  const match = dollarPattern.exec(value);
  if (!match || (!match[1] && !match[2])) return { ok: false, error: "Enter a dollar amount such as 125.50." };
  const whole = match[1].replaceAll(",", "").replace(/^0+(?=\d)/, "");
  if (whole.length > String(maxAmountCents / 100).length) return { ok: false, error: tooLarge };
  const cents = Number(whole || "0") * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (cents <= 0) return { ok: false, error: "Enter an amount greater than $0.00." };
  if (cents > maxAmountCents) return { ok: false, error: tooLarge };
  return { ok: true, cents };
}
