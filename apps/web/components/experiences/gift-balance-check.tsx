/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestErrorMessage, requestJson } from "@/lib/http";
import { formatMoney } from "@/lib/money";
import { giftKindLabel, giftStateLabel, maskedGiftCode, type GiftBalance } from "@/lib/experiences/gift-card-rules";

const FALLBACK = "We couldn’t check that gift code. Please try again.";

export function describeGiftBalance(gift: GiftBalance) {
  if (gift.state !== "active") {
    return gift.state === "expired" && gift.expiresOn ? `Expired on ${gift.expiresOn}` : giftStateLabel(gift.state);
  }
  const value = gift.kind === "voucher"
    ? `Good for one ${gift.serviceTitle ?? "service"}`
    : `${formatMoney(gift.balanceCents)} available`;
  return gift.expiresOn ? `${value} · valid through ${gift.expiresOn}` : `${value} · never expires`;
}

export function GiftBalanceCheck() {
  const fieldId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gift, setGift] = useState<GiftBalance | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "");
    setPending(true);
    setError(null);
    setGift(null);
    try {
      const payload = await requestJson<{ gift: GiftBalance }>("/api/experiences/gift-cards/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      }, FALLBACK);
      setGift(payload.gift);
    } catch (failure) {
      setError(requestErrorMessage(failure, FALLBACK));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-[1.75rem] border border-slate-900/10 bg-white p-5 text-slate-950 shadow-sm sm:p-6">
      <h2 className="font-display text-2xl">Have a gift already?</h2>
      <div className="space-y-1.5">
        <Label htmlFor={`${fieldId}-code`} className="font-medium text-slate-800">Gift code</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id={`${fieldId}-code`}
            name="code"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="GIFT-XXXX-XXXX-XXXX-XXXX"
            className="min-w-[15rem] flex-1 bg-white font-mono"
          />
          <Button type="submit" variant="outline" disabled={pending}>
            {pending ? "Checking…" : "Check balance"}
          </Button>
        </div>
      </div>
      {error ? <p role="alert" className="text-sm font-medium text-red-800">{error}</p> : null}
      {gift ? (
        <div role="status" className="rounded-2xl bg-slate-100 px-4 py-3 text-sm">
          <p className="font-medium">{giftKindLabel(gift.kind)} {maskedGiftCode(gift.codeLast4)}</p>
          <p className="mt-1 text-slate-700">{describeGiftBalance(gift)}</p>
          {gift.state === "active" ? (
            <Link href="/book" className="mt-2 inline-block underline underline-offset-4">Book a service with it</Link>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
