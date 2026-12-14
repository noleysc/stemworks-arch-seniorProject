/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { calculateQuote, Interval } from "@/lib/demo/pricing";
import { button, money, panel } from "./demo-ui";

type Quote = ReturnType<typeof calculateQuote>;
type BreakdownProps = {
  quote: Quote;
  interval: Interval;
  version: number;
  historical: boolean;
  accountName?: string;
  billingNote?: string;
};

export function QuoteBreakdown({ onIntervalChange, ...details }: BreakdownProps & { onIntervalChange: (interval: Interval) => void }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  return (
    <section className={panel} aria-label="Itemized quote">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Billing interval" className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-1">
          {(["monthly", "annual"] as const).map((interval) => (
            <label key={interval} className="cursor-pointer">
              <input
                type="radio"
                name="quote-billing-interval"
                className="peer sr-only"
                checked={details.interval === interval}
                onChange={() => onIntervalChange(interval)}
              />
              <span className="block rounded-md px-3 py-1.5 text-sm font-medium peer-checked:bg-stone-900 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-stone-600 peer-focus-visible:ring-offset-1">
                {interval === "annual" ? "Annual" : "Monthly"}
              </span>
            </label>
          ))}
        </div>
        <button type="button" className={button} disabled={!mounted} onClick={() => window.print()}>Print breakdown</button>
      </div>
      <QuoteDetails {...details} />
      {mounted && createPortal(
        <div data-demo-print-quote className="hidden print:block">
          <style>{`
            @media print {
              body:has(> [data-demo-print-quote]) > :not([data-demo-print-quote]) { display: none !important; }
              body > [data-demo-print-quote] { padding: 1rem; color: black; }
              [data-demo-print-quote] li { break-inside: avoid; }
            }
          `}</style>
          <p className="mb-3 text-sm font-semibold">Stemworks · Demo estimate</p>
          {details.accountName && <p className="mb-3 text-sm">{details.accountName}</p>}
          <QuoteDetails {...details} />
        </div>,
        document.body,
      )}
    </section>
  );
}

function QuoteDetails({ quote, interval, version, historical, billingNote }: BreakdownProps) {
  const annual = interval === "annual";
  const periods = annual ? 12 : 1;
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Itemized quote · catalog v{version}{historical ? " preview" : ""}</h2>
      <div aria-live="polite" className="space-y-1">
        <p className="text-lg"><strong>{annual ? `${money(quote.annualCents)}/year` : `${money(quote.monthlyCents)}/month`}</strong>
          <span className="pl-2 text-sm text-stone-600">{annual ? "Paid upfront" : "Billed monthly"}</span>
        </p>
        {annual && <p className="text-sm">
          Equivalent to {money(quote.annualMonthlyEquivalentCents)} per month · saves {money(quote.annualSavingsCents)} versus monthly billing
        </p>}
        {billingNote && <p className="text-sm">{billingNote}</p>}
      </div>
      <ul className="divide-y text-sm">
        {quote.lines.map((line, index) => (
          <li key={index} className="flex justify-between gap-3 py-2">
            <span>{line.label}{line.discountCents ? ` · includes ${money(line.discountCents * periods)} venture discount` : ""}</span>
            <span>{money(line.monthlyCents * periods)}</span>
          </li>
        ))}
        {annual && <>
          <li className="flex justify-between gap-3 py-2"><span>Annual subtotal</span><span>{money(quote.monthlyCents * 12)}</span></li>
          <li className="flex justify-between gap-3 py-2"><span>Annual billing discount</span><span>{money(-quote.annualSavingsCents)}</span></li>
        </>}
      </ul>
      <p className="flex justify-between gap-3 border-t pt-2 text-sm font-semibold">
        <span>{annual ? "Total per year" : "Total per month"}</span>
        <span>{money(annual ? quote.annualCents : quote.monthlyCents)}</span>
      </p>
      {quote.manualQuote && <p className="text-sm text-amber-800">Estimate only. This configuration requires a manually negotiated quote.</p>}
    </div>
  );
}
