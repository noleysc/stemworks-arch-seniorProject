/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** Largest single amount the finance API accepts (see `amountCents` in finance-input.ts): $1,000,000.00. */
export const maxAmountCents = 100_000_000;

const tooLarge = "Enter an amount no greater than $1,000,000.00.";

export type CentsResult = { ok: true; cents: number } | { ok: false; error: string };

// Optional "$", whole dollars (plain or with correct thousands commas), optional 1–2 decimal places.
const dollarPattern = /^\$?(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{1,2}))?$/;

/** Parses an unsigned dollar string into cents, allowing zero. Shared by the public parsers below. */
function parseMagnitude(value: string): CentsResult {
  if (/\.\d{3,}$/.test(value)) return { ok: false, error: "Use at most two decimal places." };
  const match = dollarPattern.exec(value);
  if (!match || (!match[1] && !match[2])) return { ok: false, error: "Enter a dollar amount such as 125.50." };
  const whole = match[1].replaceAll(",", "").replace(/^0+(?=\d)/, "");
  if (whole.length > String(maxAmountCents / 100).length) return { ok: false, error: tooLarge };
  const cents = Number(whole || "0") * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (cents > maxAmountCents) return { ok: false, error: tooLarge };
  return { ok: true, cents };
}

/**
 * Converts a user-entered dollar string ("125.50", "$1,250", ".5") into integer cents.
 * Parsing is done on the digits as text, never through floating point, so "0.29" is exactly 29.
 * Only positive amounts up to `maxAmountCents` are accepted, matching the existing API contract.
 */
export function parseDollarsToCents(raw: string): CentsResult {
  const value = raw.trim();
  if (!value) return { ok: false, error: "Enter an amount." };
  if (value.startsWith("-")) return { ok: false, error: "Enter an amount greater than $0.00." };
  const result = parseMagnitude(value);
  if (result.ok && result.cents <= 0) return { ok: false, error: "Enter an amount greater than $0.00." };
  return result;
}

/**
 * For a journal debit or credit column, where an unused side is blank or zero: "" and "0.00"
 * become 0, otherwise a positive amount up to `maxAmountCents` (the API's per-line limit).
 */
export function parseOptionalDollarsToCents(raw: string): CentsResult {
  const value = raw.trim();
  if (!value) return { ok: true, cents: 0 };
  if (/^[-\u2212]/.test(value)) return { ok: false, error: "Enter a positive amount; use the other column for the opposite side." };
  return parseMagnitude(value);
}

/**
 * Signed dollars for balances such as a bank statement ending balance: a leading "-" (or "\u2212")
 * makes the amount negative, limited to \u00b1`maxAmountCents` like the API's signed amounts.
 * Zero is accepted only when `allowZero` is set.
 */
export function parseSignedDollarsToCents(raw: string, { allowZero = false } = {}): CentsResult {
  const value = raw.trim();
  if (!value) return { ok: false, error: "Enter an amount." };
  const negative = /^[-\u2212]/.test(value);
  const result = parseMagnitude(negative ? value.slice(1).trim() : value);
  if (!result.ok) return result;
  if (result.cents === 0) return allowZero ? { ok: true, cents: 0 } : { ok: false, error: "Enter an amount other than $0.00." };
  return { ok: true, cents: negative ? -result.cents : result.cents };
}
