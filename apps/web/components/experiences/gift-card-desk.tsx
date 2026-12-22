/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";

import { GiftCertificate, type GiftCertificateDetails } from "@/components/experiences/gift-certificate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requestErrorMessage, requestJson } from "@/lib/http";
import { formatMoney } from "@/lib/money";
import {
  giftAmountToCents,
  giftEntryLabel,
  giftKindLabel,
  giftStateLabel,
  type GiftKind,
  type GiftRecord,
  type GiftSummary,
} from "@/lib/experiences/gift-card-rules";
import { formatDuration, giftableSpaServices } from "@/lib/experiences/spa-menu";

type Issued = { gift: GiftRecord; code: string | null; emailedTo: string | null };
type Shown = { title: string; gift: GiftCertificateDetails; code: string; emailedTo: string | null; emailWanted: boolean };

const ISSUE_FALLBACK = "We couldn’t issue that gift. Check the gift list before trying again.";
const UPDATE_FALLBACK = "We couldn’t update that gift. Check the gift list before trying again.";

const selectClass = "h-10 w-full rounded-md border border-input bg-white px-3 text-sm";

function day(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric",
  });
}

function certificate(gift: GiftRecord): GiftCertificateDetails {
  return {
    kind: gift.kind,
    valueCents: gift.kind === "voucher" ? gift.initialCents : gift.balanceCents,
    serviceTitle: gift.serviceTitle,
    recipientName: gift.recipientName,
    purchaserName: gift.purchaserName,
    message: gift.message,
    expiresOn: gift.expiresOn,
  };
}

function sourceLabel(gift: GiftRecord) {
  if (gift.source === "complimentary") return "Complimentary";
  if (gift.source === "desk") return `Sold at the desk · ${formatMoney(gift.amountPaidCents)}`;
  const card = gift.paymentLast4 ? ` · ${gift.paymentBrand ?? "card"} ···· ${gift.paymentLast4}` : "";
  return `Bought online · ${formatMoney(gift.amountPaidCents)}${card}`;
}

function stateTone(state: GiftRecord["state"]) {
  if (state === "active") return "bg-emerald-100 text-emerald-900";
  if (state === "void" || state === "expired") return "bg-red-100 text-red-900";
  return "bg-slate-200 text-slate-800";
}

export function GiftCardDesk({
  brandName,
  gifts,
  summary,
  canManageMoney,
  query,
}: {
  brandName: string;
  gifts: GiftRecord[];
  summary: GiftSummary | null;
  canManageMoney: boolean;
  query: string;
}) {
  const router = useRouter();
  const services = useMemo(() => giftableSpaServices(), []);
  const [kind, setKind] = useState<GiftKind>("card");
  const [source, setSource] = useState<"desk" | "complimentary">("desk");
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [voidId, setVoidId] = useState<string | null>(null);

  function show(title: string, issued: Issued, emailWanted: boolean) {
    if (!issued.code) return;
    setShown({ title, gift: certificate(issued.gift), code: issued.code, emailedTo: issued.emailedTo, emailWanted });
  }

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amountCents = giftAmountToCents(String(form.get("amount") ?? ""));
    if (kind === "card" && amountCents == null) {
      setIssueError("Enter a gift amount in dollars, such as 75 or 75.50.");
      return;
    }
    const sendEmail = form.get("sendEmail") === "on" && Boolean(String(form.get("recipientEmail") ?? "").trim());
    setIssuing(true);
    setIssueError(null);
    try {
      const issued = await requestJson<Issued>("/api/experiences/gift-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          source,
          ...(kind === "card" ? { amountCents } : { serviceKey: form.get("serviceKey") }),
          recipientName: form.get("recipientName"),
          recipientEmail: form.get("recipientEmail") ?? "",
          purchaserName: form.get("purchaserName") ?? "",
          purchaserEmail: form.get("purchaserEmail") ?? "",
          message: form.get("message") ?? "",
          expiresOn: source === "complimentary" ? form.get("expiresOn") ?? "" : "",
          sendEmail,
        }),
      }, ISSUE_FALLBACK);
      show("Gift issued", issued, sendEmail);
      formElement.reset();
      router.refresh();
    } catch (failure) {
      setIssueError(requestErrorMessage(failure, ISSUE_FALLBACK));
    } finally {
      setIssuing(false);
    }
  }

  async function act(gift: GiftRecord, body: Record<string, unknown>) {
    setBusyId(gift.id);
    setRowError(null);
    try {
      const result = await requestJson<Issued | { gift: GiftRecord }>(`/api/experiences/gift-cards/${gift.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }, UPDATE_FALLBACK);
      if ("code" in result) show("New gift code", result, body.sendEmail === true);
      setVoidId(null);
      router.refresh();
      return true;
    } catch (failure) {
      setRowError({ id: gift.id, message: requestErrorMessage(failure, UPDATE_FALLBACK) });
      // A failed refund can still have voided the gift, so show what was saved.
      router.refresh();
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function submitVoid(event: FormEvent<HTMLFormElement>, gift: GiftRecord) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await act(gift, { action: "void", reason: form.get("reason"), refund: form.get("refund") === "on" });
  }

  return (
    <div className="space-y-8">
      {summary ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Active gifts" value={String(summary.activeCount)} />
          <Metric label="Unredeemed balance" value={formatMoney(summary.outstandingCents)} />
          <Metric label="Sold" value={formatMoney(summary.soldCents)} />
          <Metric label="Redeemed" value={formatMoney(summary.redeemedCents)} />
        </div>
      ) : null}

      {shown ? (
        <section className="space-y-3 rounded-[1.75rem] border border-emerald-900/20 bg-emerald-50 p-5 text-slate-950">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl">{shown.title}</h2>
              <p className="mt-1 text-sm text-slate-700">
                This is the only time the full code is shown. Print it or copy it now.{" "}
                {shown.emailedTo
                  ? `It was also emailed to ${shown.emailedTo}.`
                  : shown.emailWanted
                    ? "The email could not be sent, so hand over the printed certificate."
                    : ""}
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setShown(null)}>Done</Button>
          </div>
          <GiftCertificate brandName={brandName} gift={shown.gift} code={shown.code} />
        </section>
      ) : null}

      <form onSubmit={issue} className="space-y-4 rounded-[1.75rem] border border-slate-900/10 bg-white p-5 text-slate-950">
        <h2 className="font-display text-2xl">Issue a gift</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Type</legend>
            <div className="flex flex-wrap gap-2">
              <Choice active={kind === "card"} onClick={() => setKind("card")}>Gift card (dollar amount)</Choice>
              <Choice active={kind === "voucher"} onClick={() => setKind("voucher")}>Voucher (one service)</Choice>
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Payment</legend>
            <div className="flex flex-wrap gap-2">
              <Choice active={source === "desk"} onClick={() => setSource("desk")}>Paid at the desk</Choice>
              {canManageMoney ? (
                <Choice active={source === "complimentary"} onClick={() => setSource("complimentary")}>
                  Complimentary
                </Choice>
              ) : null}
            </div>
            <p className="text-sm text-slate-600">
              {source === "desk"
                ? "Take the cash or terminal payment first. This records the sale; it does not charge a card."
                : "No money is taken. Complimentary gifts are reported separately from sales."}
            </p>
          </fieldset>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {kind === "card" ? (
            <div className="space-y-1.5">
              <Label htmlFor="gift-amount">Amount (USD)</Label>
              <Input id="gift-amount" name="amount" required inputMode="decimal" placeholder="100" />
              <p className="text-sm text-slate-600">Staff can issue any amount from $1 to $1,000.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="gift-service">Service</Label>
              <select id="gift-service" name="serviceKey" required className={selectClass}>
                {services.map((service) => (
                  <option key={service.key} value={service.key}>
                    {service.title} · {formatDuration(service.durationMinutes)} · {formatMoney(service.menuPriceCents)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {source === "complimentary" ? (
            <div className="space-y-1.5">
              <Label htmlFor="gift-expires">Valid through (optional)</Label>
              <Input id="gift-expires" name="expiresOn" type="date" />
              <p className="text-sm text-slate-600">Only complimentary gifts can expire. Paid gifts never do.</p>
            </div>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="gift-recipient">Recipient name</Label>
            <Input id="gift-recipient" name="recipientName" required maxLength={160} autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gift-recipient-email">Recipient email (optional)</Label>
            <Input id="gift-recipient-email" name="recipientEmail" type="email" autoComplete="off" />
          </div>
          {source === "desk" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="gift-buyer">Buyer name (optional)</Label>
                <Input id="gift-buyer" name="purchaserName" maxLength={160} autoComplete="off" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gift-buyer-email">Buyer email (optional)</Label>
                <Input id="gift-buyer-email" name="purchaserEmail" type="email" autoComplete="off" />
              </div>
            </>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gift-message">Message (optional)</Label>
          <Textarea id="gift-message" name="message" maxLength={500} rows={2} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="sendEmail" className="size-4" />
          Email the code to the recipient
        </label>
        {issueError ? <p role="alert" className="text-sm font-medium text-red-800">{issueError}</p> : null}
        <Button type="submit" disabled={issuing}>{issuing ? "Issuing…" : "Issue gift"}</Button>
      </form>

      <section className="space-y-4">
        <form method="get" className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="gift-search">Find a gift</Label>
            <Input
              id="gift-search"
              name="q"
              defaultValue={query}
              autoComplete="off"
              placeholder="Full gift code, last 4, name, or email"
              className="bg-white"
            />
          </div>
          <Button type="submit" variant="outline">Search</Button>
          {query ? <Button asChild variant="ghost"><a href="/thepamperedsoul/gift-cards">Clear</a></Button> : null}
        </form>

        {gifts.length === 0 ? (
          <p className="rounded-2xl border border-slate-900/10 bg-white p-5 text-sm text-slate-700">
            {query ? "No gift matches that search." : "No gifts have been issued yet."}
          </p>
        ) : (
          <ul className="space-y-3">
            {gifts.map((gift) => {
              const busy = busyId === gift.id;
              const unused = gift.balanceCents === gift.initialCents;
              const refundDue = gift.amountPaidCents - gift.refundedCents;
              const paidAtDesk = gift.source === "desk";
              return (
                <li key={gift.id} className="rounded-2xl border border-slate-900/10 bg-white p-5 text-slate-950">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-sm">{gift.maskedCode}</p>
                      <p className="mt-1 break-words font-display text-2xl">
                        {gift.kind === "voucher"
                          ? gift.serviceTitle ?? "Service voucher"
                          : `${formatMoney(gift.balanceCents)} of ${formatMoney(gift.initialCents)}`}
                      </p>
                      <p className="mt-1 break-words text-sm text-slate-700">
                        {giftKindLabel(gift.kind)} for {gift.recipientName}
                        {gift.recipientEmail ? ` (${gift.recipientEmail})` : ""}
                        {gift.purchaserName !== gift.recipientName ? ` · from ${gift.purchaserName}` : ""}
                        {gift.purchaserEmail ? ` (${gift.purchaserEmail})` : ""}
                      </p>
                      <p className="mt-1 break-words text-sm text-slate-600">
                        {sourceLabel(gift)} · issued {day(gift.issuedAt)}
                        {gift.issuedBy ? ` by ${gift.issuedBy}` : ""}
                        {gift.expiresOn ? ` · valid through ${gift.expiresOn}` : ""}
                        {gift.refundedCents > 0 ? ` · ${formatMoney(gift.refundedCents)} refunded` : ""}
                      </p>
                      {gift.voidReason ? (
                        <p className="mt-1 break-words text-sm text-slate-600">
                          Voided {day(gift.voidedAt)}: {gift.voidReason}
                        </p>
                      ) : null}
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${stateTone(gift.state)}`}>
                      {giftStateLabel(gift.state)}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {gift.state === "active" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm("Issue a new code? The old code stops working right away.")) return;
                          void act(gift, { action: "replace_code", sendEmail: false });
                        }}
                      >
                        New code
                      </Button>
                    ) : null}
                    {canManageMoney && gift.state === "active" && gift.kind === "voucher" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Convert this voucher to a ${formatMoney(gift.balanceCents)} gift card? This can’t be undone.`)) return;
                          void act(gift, { action: "convert" });
                        }}
                      >
                        Convert to {formatMoney(gift.balanceCents)} gift card
                      </Button>
                    ) : null}
                    {canManageMoney && (gift.state === "active" || gift.state === "expired") ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => { setRowError(null); setVoidId(voidId === gift.id ? null : gift.id); }}
                      >
                        Void
                      </Button>
                    ) : null}
                    {canManageMoney && gift.state === "void" && gift.source === "online" && refundDue > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Refund ${formatMoney(refundDue)} to the buyer’s card?`)) return;
                          void act(gift, { action: "void", reason: gift.voidReason ?? "Refund after void", refund: true });
                        }}
                      >
                        Refund {formatMoney(refundDue)} to the card
                      </Button>
                    ) : null}
                  </div>

                  {voidId === gift.id ? (
                    <form onSubmit={(event) => void submitVoid(event, gift)} className="mt-4 space-y-3 rounded-2xl bg-slate-50 p-4">
                      <div className="space-y-1.5">
                        <Label htmlFor={`void-reason-${gift.id}`}>Why is this gift being voided?</Label>
                        <Input id={`void-reason-${gift.id}`} name="reason" required minLength={3} maxLength={300} />
                      </div>
                      {unused && refundDue > 0 ? (
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" name="refund" className="mt-0.5 size-4" />
                          <span>
                            {paidAtDesk
                              ? `Record a ${formatMoney(refundDue)} refund. It was paid at the desk, so hand the money back yourself.`
                              : `Refund ${formatMoney(refundDue)} to the buyer’s card.`}
                          </span>
                        </label>
                      ) : null}
                      <p className="text-sm text-slate-600">
                        Voiding removes the remaining {formatMoney(gift.balanceCents)} for good. The code stops working.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" size="sm" variant="destructive" disabled={busy}>
                          {busy ? "Voiding…" : "Void gift"}
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => setVoidId(null)}>Keep gift</Button>
                      </div>
                    </form>
                  ) : null}

                  {rowError?.id === gift.id ? (
                    <p role="alert" className="mt-3 text-sm font-medium text-red-800">{rowError.message}</p>
                  ) : null}

                  <details className="mt-4">
                    <summary className="cursor-pointer text-sm font-medium">History ({gift.entries.length})</summary>
                    <ul className="mt-3 space-y-2 text-sm">
                      {gift.entries.map((entry) => (
                        <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-slate-900/10 pt-2">
                          <span className="min-w-0 break-words">
                            <span className="font-medium">{giftEntryLabel(entry.kind)}</span>
                            {entry.amountCents !== 0 ? ` ${entry.amountCents > 0 ? "+" : "−"}${formatMoney(Math.abs(entry.amountCents))}` : ""}
                            {" · "}balance {formatMoney(entry.balanceAfterCents)}
                            {entry.note ? ` · ${entry.note}` : ""}
                            {entry.actor ? ` · ${entry.actor}` : ""}
                          </span>
                          <span className="flex items-center gap-3 text-slate-600">
                            {day(entry.createdAt)}
                            {canManageMoney && entry.returnable ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void act(gift, { action: "return_redemption", entryId: entry.id })}
                              >
                                Return to balance
                              </Button>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-900/10 bg-white p-5 text-slate-950">
      <p className="text-xs uppercase tracking-[0.16em] text-slate-600">{label}</p>
      <p className="mt-2 font-display text-3xl">{value}</p>
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-sm ${
        active ? "bg-slate-950 text-[#eef2f6]" : "border border-slate-900/15 text-slate-700"
      }`}
    >
      {children}
    </button>
  );
}
