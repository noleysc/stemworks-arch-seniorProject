/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import type { Stripe, StripeCardElement } from "@stripe/stripe-js";
// The pure entry loads Stripe.js only when loadStripe runs, so demo mode makes no third-party requests.
import { loadStripe } from "@stripe/stripe-js/pure";

import { GiftCertificate, type GiftCertificateDetails } from "@/components/experiences/gift-certificate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RequestError, requestErrorMessage, requestJson } from "@/lib/http";
import { formatMoney } from "@/lib/money";
import {
  GIFT_CARD_PRESET_CENTS,
  giftAmountError,
  giftAmountToCents,
  type GiftKind,
} from "@/lib/experiences/gift-card-rules";
import { paymentCheckoutHint } from "@/lib/experiences/payment-copy";
import { formatDuration, giftableSpaServices } from "@/lib/experiences/spa-menu";

type Receipt = { gift: GiftCertificateDetails; code: string | null; emailedTo: string | null; recipientEmail: string };

const FALLBACK = "We couldn’t confirm your gift purchase. Check your payment status or contact the spa before trying again.";

export function GiftPurchaseForm({
  brandName,
  stripePublishableKey = "",
  paymentMode = "demo",
}: {
  brandName: string;
  stripePublishableKey?: string;
  paymentMode?: "stripe" | "demo" | "unavailable";
}) {
  const fieldId = useId();
  const services = useMemo(() => giftableSpaServices(), []);
  const [kind, setKind] = useState<GiftKind>("card");
  const [presetCents, setPresetCents] = useState<number | null>(GIFT_CARD_PRESET_CENTS[1]);
  const [customAmount, setCustomAmount] = useState("");
  const [serviceKey, setServiceKey] = useState(services[0]?.key ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [cardReady, setCardReady] = useState(paymentMode !== "stripe");
  const stripeRef = useRef<Stripe | null>(null);
  const cardElementRef = useRef<StripeCardElement | null>(null);
  const cardMountRef = useRef<HTMLDivElement | null>(null);
  const paymentRequestIdRef = useRef("");

  const service = services.find((item) => item.key === serviceKey) ?? services[0];
  const amountCents = kind === "voucher"
    ? service?.menuPriceCents ?? null
    : presetCents ?? giftAmountToCents(customAmount);
  const amountProblem = kind === "card" ? giftAmountError(amountCents) : service ? null : "Choose a service.";
  const showForm = !receipt;

  useEffect(() => {
    if (!showForm || paymentMode !== "stripe" || !stripePublishableKey) return;
    let active = true;
    let card: StripeCardElement | null = null;
    setCardReady(false);
    void loadStripe(stripePublishableKey).then((stripe) => {
      if (!active || !stripe || !cardMountRef.current) return;
      stripeRef.current = stripe;
      card = stripe.elements().create("card", {
        hidePostalCode: true,
        style: { base: { fontSize: "16px", color: "#0f172a", "::placeholder": { color: "#64748b" } } },
      });
      card.on("ready", () => setCardReady(true));
      card.mount(cardMountRef.current);
      cardElementRef.current = card;
    });
    return () => {
      active = false;
      card?.destroy();
      cardElementRef.current = null;
      stripeRef.current = null;
    };
  }, [paymentMode, showForm, stripePublishableKey]);

  // Changing what is being bought starts a new payment, so an old request can never pay for a different gift.
  function changeOffer(change: () => void) {
    paymentRequestIdRef.current = "";
    setError(null);
    change();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    if (amountProblem || !amountCents) {
      if (customAmount && amountProblem) {
        // The reason is already shown under the amount field.
        setError(null);
        document.getElementById(`${fieldId}-amount`)?.focus();
      } else {
        setError(amountProblem ?? "Choose a gift amount.");
      }
      return;
    }
    const purchaserName = String(form.get("purchaserName") ?? "").trim();
    const purchaserEmail = String(form.get("purchaserEmail") ?? "").trim();
    const recipientEmail = String(form.get("recipientEmail") ?? "").trim();
    setPending(true);
    setError(null);
    try {
      let payment: Record<string, unknown>;
      if (paymentMode === "stripe") {
        const stripe = stripeRef.current;
        const card = cardElementRef.current;
        if (!stripe || !card || !cardReady) throw new Error("Secure card entry is still loading. Try again in a moment.");
        const method = await stripe.createPaymentMethod({
          type: "card",
          card,
          billing_details: { name: purchaserName, email: purchaserEmail },
        });
        if (method.error || !method.paymentMethod) {
          throw new Error(method.error?.message ?? "Check your card details and try again.");
        }
        payment = { paymentMethodId: method.paymentMethod.id };
      } else if (paymentMode === "demo") {
        payment = {
          cardholderName: String(form.get("cardholderName") ?? ""),
          cardNumber: String(form.get("cardNumber") ?? ""),
          expMonth: Number(form.get("expMonth") ?? 0),
          expYear: Number(form.get("expYear") ?? 0),
          cvc: String(form.get("cvc") ?? ""),
        };
      } else {
        throw new Error("Card payments are temporarily unavailable. Contact the spa to buy a gift card.");
      }
      if (!paymentRequestIdRef.current) paymentRequestIdRef.current = crypto.randomUUID();
      const payload = await requestJson<Omit<Receipt, "recipientEmail">>("/api/experiences/gift-cards/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          ...(kind === "voucher" ? { serviceKey } : { amountCents }),
          purchaserName,
          purchaserEmail,
          recipientName: String(form.get("recipientName") ?? "").trim(),
          recipientEmail,
          message: String(form.get("message") ?? ""),
          paymentRequestId: paymentRequestIdRef.current,
          payment,
        }),
      }, FALLBACK);
      paymentRequestIdRef.current = "";
      setReceipt({ ...payload, recipientEmail });
    } catch (failure) {
      // Keep the request id when the outcome is unknown, so trying again cannot charge twice.
      const uncertain = failure instanceof TypeError || (failure instanceof RequestError && failure.status >= 500);
      if (!uncertain) paymentRequestIdRef.current = "";
      setError(
        failure instanceof RequestError || failure instanceof TypeError
          ? requestErrorMessage(failure, FALLBACK, true).replace("the organizer", "the spa")
          : failure instanceof Error ? failure.message : FALLBACK,
      );
    } finally {
      setPending(false);
    }
  }

  if (receipt) {
    const { gift, code, emailedTo, recipientEmail } = receipt;
    return (
      <div className="space-y-5 rounded-[1.75rem] border border-slate-900/15 bg-white p-6 text-slate-950 shadow-sm">
        <div className="print:hidden">
          <p className="text-[11px] uppercase tracking-[0.2em] text-slate-700">Paid</p>
          <h2 className="mt-2 font-display text-3xl">Your gift is ready</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            {formatMoney(gift.valueCents)} charged
            {receipt.gift.kind === "voucher" && gift.serviceTitle ? ` for a ${gift.serviceTitle} voucher` : ""}.{" "}
            {emailedTo
              ? `We emailed the code to ${emailedTo}.`
              : recipientEmail
                ? "We couldn’t send the email from here, so please pass the code on yourself."
                : "Share the code however you like."}
          </p>
        </div>
        {code ? (
          <>
            <p role="status" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 print:hidden">
              Save this code now. For your security it is shown only this once.
            </p>
            <GiftCertificate brandName={brandName} gift={gift} code={code} />
          </>
        ) : (
          <p role="status" className="rounded-2xl bg-slate-100 px-4 py-3 text-sm">
            This gift was already confirmed and its code is in the email we sent. Contact the spa if it doesn’t arrive.
          </p>
        )}
        <div className="flex flex-wrap gap-3 print:hidden">
          <Button type="button" variant="outline" onClick={() => setReceipt(null)}>Buy another gift</Button>
          <Button asChild variant="outline"><Link href="/book">Book a service</Link></Button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-6 rounded-[1.75rem] border border-slate-900/10 bg-white p-5 text-slate-950 shadow-sm sm:p-6"
    >
      <section className="space-y-3">
        <h2 className="font-display text-2xl">Choose a gift</h2>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Gift type">
          {([
            ["card", "Gift card", "A dollar amount to spend on any service"],
            ["voucher", "Service voucher", "One treatment, paid in full"],
          ] as const).map(([key, title, detail]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={kind === key}
              onClick={() => changeOffer(() => setKind(key))}
              className={`rounded-2xl border px-4 py-3 text-left transition ${
                kind === key ? "border-slate-950 bg-slate-950 text-white" : "border-slate-900/15 bg-white hover:border-slate-900/40"
              }`}
            >
              <span className="block font-semibold">{title}</span>
              <span className={`mt-1 block text-sm ${kind === key ? "text-slate-200" : "text-slate-700"}`}>{detail}</span>
            </button>
          ))}
        </div>

        {kind === "card" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Gift card amount">
              {GIFT_CARD_PRESET_CENTS.map((cents) => (
                <button
                  key={cents}
                  type="button"
                  role="radio"
                  aria-checked={presetCents === cents}
                  onClick={() => changeOffer(() => { setPresetCents(cents); setCustomAmount(""); })}
                  className={`rounded-full px-4 py-2 text-sm font-medium ${
                    presetCents === cents ? "bg-slate-950 text-white" : "border border-slate-900/15 text-slate-800"
                  }`}
                >
                  {formatMoney(cents).replace(".00", "")}
                </button>
              ))}
            </div>
            <Field label="Or another amount" htmlFor={`${fieldId}-amount`}>
              <Input
                id={`${fieldId}-amount`}
                inputMode="decimal"
                placeholder="75"
                value={customAmount}
                onChange={(event) => changeOffer(() => { setCustomAmount(event.target.value); setPresetCents(null); })}
                aria-invalid={Boolean(customAmount && amountProblem)}
                aria-describedby={customAmount && amountProblem ? `${fieldId}-amount-error` : undefined}
                className="max-w-[12rem] bg-white"
              />
              {customAmount && amountProblem ? (
                <p id={`${fieldId}-amount-error`} className="text-sm text-red-800">{amountProblem}</p>
              ) : null}
            </Field>
          </div>
        ) : (
          <Field label="Service" htmlFor={`${fieldId}-service`}>
            <select
              id={`${fieldId}-service`}
              value={service?.key ?? ""}
              onChange={(event) => changeOffer(() => setServiceKey(event.target.value))}
              className="flex h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
            >
              {services.map((item) => (
                <option key={item.key} value={item.key}>
                  {[item.title, formatDuration(item.durationMinutes), formatMoney(item.menuPriceCents)].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
            <p className="text-sm text-slate-600">
              The voucher covers this service in full, even if the menu price changes later.
            </p>
          </Field>
        )}
      </section>

      <section className="grid gap-4 rounded-[1.5rem] border border-slate-900/10 bg-slate-50 p-5 sm:grid-cols-2">
        <Field label="Recipient’s name" htmlFor={`${fieldId}-recipientName`}>
          <Input id={`${fieldId}-recipientName`} name="recipientName" required maxLength={160} className="bg-white" />
        </Field>
        <Field label="Recipient’s email (optional)" htmlFor={`${fieldId}-recipientEmail`}>
          <Input
            id={`${fieldId}-recipientEmail`}
            name="recipientEmail"
            type="email"
            maxLength={200}
            aria-describedby={`${fieldId}-recipientEmail-hint`}
            className="bg-white"
          />
          <p id={`${fieldId}-recipientEmail-hint`} className="text-xs text-slate-600">
            Leave blank to print or share the code yourself.
          </p>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Message (optional)" htmlFor={`${fieldId}-message`}>
            <Textarea id={`${fieldId}-message`} name="message" maxLength={500} className="bg-white" placeholder="Happy birthday! Enjoy some time for yourself." />
          </Field>
        </div>
        <Field label="Your name" htmlFor={`${fieldId}-purchaserName`}>
          <Input id={`${fieldId}-purchaserName`} name="purchaserName" required maxLength={160} autoComplete="name" className="bg-white" />
        </Field>
        <Field label="Your email" htmlFor={`${fieldId}-purchaserEmail`}>
          <Input id={`${fieldId}-purchaserEmail`} name="purchaserEmail" type="email" required maxLength={200} autoComplete="email" className="bg-white" />
        </Field>
      </section>

      <section className="space-y-3 rounded-[1.5rem] border border-slate-900/10 bg-slate-50 p-5">
        <div>
          <h2 className="font-display text-xl">Payment</h2>
          <p className="mt-1 text-sm text-slate-600">{paymentCheckoutHint(false, paymentMode, stripePublishableKey)}</p>
        </div>
        {paymentMode === "stripe" ? (
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-800">Card details</span>
            <div ref={cardMountRef} className="min-h-10 rounded-md border border-input bg-white px-3 py-3" />
            {!cardReady ? <p className="mt-2 text-xs text-slate-600">Loading secure card entry…</p> : null}
          </div>
        ) : paymentMode === "demo" ? (
          <>
            <Field label="Name on card" htmlFor={`${fieldId}-cardholderName`}>
              <Input id={`${fieldId}-cardholderName`} name="cardholderName" required autoComplete="cc-name" className="bg-white" />
            </Field>
            <Field label="Card number" htmlFor={`${fieldId}-cardNumber`}>
              <Input id={`${fieldId}-cardNumber`} name="cardNumber" required autoComplete="cc-number" inputMode="numeric" placeholder="4242 4242 4242 4242" className="bg-white" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Exp month" htmlFor={`${fieldId}-expMonth`}>
                <Input id={`${fieldId}-expMonth`} name="expMonth" required inputMode="numeric" placeholder="12" className="bg-white" />
              </Field>
              <Field label="Exp year" htmlFor={`${fieldId}-expYear`}>
                <Input id={`${fieldId}-expYear`} name="expYear" required inputMode="numeric" placeholder="2030" className="bg-white" />
              </Field>
              <Field label="CVC" htmlFor={`${fieldId}-cvc`}>
                <Input id={`${fieldId}-cvc`} name="cvc" required inputMode="numeric" placeholder="123" autoComplete="cc-csc" className="bg-white" />
              </Field>
            </div>
          </>
        ) : (
          <p role="alert" className="text-sm text-red-800">
            Card payments are temporarily unavailable. Contact the spa to buy a gift card.
          </p>
        )}
      </section>

      <div className="space-y-3">
        <Button type="submit" disabled={pending || paymentMode === "unavailable" || (paymentMode === "stripe" && !cardReady)}>
          {pending
            ? "Charging card…"
            : amountCents && !amountProblem
              ? `Pay ${formatMoney(amountCents)} · send gift`
              : "Send gift"}
        </Button>
        {error ? <p role="alert" className="text-sm font-medium text-red-800">{error}</p> : null}
        <p className="text-xs leading-5 text-slate-600">
          Gift cards and vouchers never expire and have no fees. The code works like cash, so only share it with the
          person it is for.
        </p>
      </div>
    </form>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="font-medium text-slate-800">{label}</Label>
      {children}
    </div>
  );
}
