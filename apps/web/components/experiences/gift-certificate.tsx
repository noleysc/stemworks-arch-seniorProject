/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { giftKindLabel } from "@/lib/experiences/gift-card-rules";

export type GiftCertificateDetails = {
  kind: string;
  valueCents: number;
  serviceTitle: string | null;
  recipientName: string;
  purchaserName: string;
  message: string | null;
  expiresOn?: string | null;
};

/** The one place a gift code is shown in full. Printing the page prints only this certificate. */
export function GiftCertificate({
  brandName,
  gift,
  code,
}: {
  brandName: string;
  gift: GiftCertificateDetails;
  code: string;
}) {
  const [copied, setCopied] = useState(false);
  // A desk sale with no buyer named is recorded as bought by the recipient, so "From" would only repeat "For".
  const showFrom = gift.purchaserName.trim().toLowerCase() !== gift.recipientName.trim().toLowerCase();

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <div
        data-gift-certificate
        className="rounded-[1.5rem] border border-slate-900/15 bg-white p-6 text-slate-950"
      >
        <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-slate-600">
          {brandName} · {giftKindLabel(gift.kind)}
        </p>
        <p className="mt-3 font-display text-4xl leading-tight">
          {gift.kind === "voucher" && gift.serviceTitle ? gift.serviceTitle : formatMoney(gift.valueCents)}
        </p>
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-600">For</dt>
            <dd className="break-words font-medium">{gift.recipientName}</dd>
          </div>
          {showFrom ? (
            <div>
              <dt className="text-slate-600">From</dt>
              <dd className="break-words font-medium">{gift.purchaserName}</dd>
            </div>
          ) : null}
        </dl>
        {gift.message ? (
          <p className="mt-4 whitespace-pre-line break-words border-l-2 border-slate-300 pl-3 text-sm italic text-slate-700">
            {gift.message}
          </p>
        ) : null}
        <p className="mt-5 text-xs font-medium uppercase tracking-[0.18em] text-slate-600">Gift code</p>
        <p className="mt-1 break-all rounded-2xl bg-slate-100 px-4 py-3 font-mono text-sm font-semibold tracking-wide sm:text-lg">
          {code}
        </p>
        <p className="mt-4 text-xs leading-5 text-slate-600">
          Enter this code when you book online, or give it to the front desk.{" "}
          {gift.kind === "voucher"
            ? "Covers the named service in full, in one visit."
            : "Any unused balance stays on the card."}{" "}
          {gift.expiresOn ? `Complimentary gift, valid through ${gift.expiresOn}.` : "Never expires. No fees."}{" "}
          Treat this code like cash.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? "Code copied" : "Copy code"}
        </Button>
        <Button type="button" variant="outline" onClick={() => window.print()}>
          Print certificate
        </Button>
      </div>
    </div>
  );
}
