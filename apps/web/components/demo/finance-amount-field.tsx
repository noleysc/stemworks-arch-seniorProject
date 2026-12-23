/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useId, useState, type FormEvent } from "react";
import { parseDollarsToCents } from "@/lib/demo/currency";
import { cn } from "@/lib/utils";
import { Field, input } from "./demo-ui";

/** Dollar amount input. Users type dollars ("125.50"); the form reads integer cents via `readCents`. */
export function DollarField({ label = "Amount (USD)", name = "amount" }: { label?: string; name?: string }) {
  const [error, setError] = useState("");
  const id = useId();
  return <Field label={label}>
    <span className="relative block">
      <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-stone-500">$</span>
      <input className={cn(input, "pl-7 tabular-nums")} name={name} inputMode="decimal" autoComplete="off" placeholder="0.00" required
        aria-invalid={Boolean(error)} aria-describedby={error ? id : undefined}
        onChange={(event) => {
          const value = event.currentTarget.value;
          const result = parseDollarsToCents(value);
          const message = !value.trim() || result.ok ? "" : result.error;
          event.currentTarget.setCustomValidity(message);
          setError(message);
        }} />
    </span>
    {error && <span id={id} className="block text-xs font-normal text-red-700">{error}</span>}
  </Field>;
}

/**
 * Reads the dollar field from a submitted form as integer cents. Returns null and shows the
 * browser's validation message when the value is invalid, so no request is sent.
 */
export function readCents(event: FormEvent<HTMLFormElement>, name = "amount") {
  const field = event.currentTarget.elements.namedItem(name);
  if (!(field instanceof HTMLInputElement)) return null;
  const result = parseDollarsToCents(field.value);
  field.setCustomValidity(result.ok ? "" : result.error);
  if (result.ok) return result.cents;
  field.reportValidity();
  return null;
}

/** Controlled "$" text input for amounts held as strings in component state (journal lines, balances). */
export function MoneyInput({ value, onChange, invalid = false, describedBy, placeholder = "0.00", required = false, ariaLabel }: {
  value: string; onChange: (value: string) => void; invalid?: boolean; describedBy?: string; placeholder?: string; required?: boolean; ariaLabel?: string;
}) {
  return <span className="relative block">
    <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-stone-500">$</span>
    <input className={cn(input, "pl-7 tabular-nums")} inputMode="decimal" autoComplete="off" placeholder={placeholder} value={value}
      required={required} aria-label={ariaLabel} aria-invalid={invalid} aria-describedby={describedBy} onChange={(event) => onChange(event.target.value)} />
  </span>;
}
