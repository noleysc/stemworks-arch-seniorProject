/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { create as createQr } from "qrcode";
import { loadStripe, type Stripe, type StripeCardElement } from "@stripe/stripe-js";

import { formatTicketPrice } from "@/lib/experiences/catalog";
import { paymentCheckoutHint } from "@/lib/experiences/payment-copy";
import { RequestError, requestErrorMessage, requestJson } from "@/lib/http";
import { registrationDetailsSchema, SMS_REMINDER_DISCLOSURE, type RegistrationDetails } from "@/lib/experiences/checkout-input";
import { validationMessage } from "@/lib/experiences/errors";
import type { RegistrationQuestion } from "@/lib/experiences/registration-questions";

type Vendor = {
  businessKey: string;
  displayName: string;
  roleLabel: string;
};

type Tier = {
  key: string;
  label: string;
  description: string;
  priceCents: number;
  remaining: number;
  saleStatus?: string | null;
  waitlist?: boolean;
  requiresApproval?: boolean;
};

function ticketLimit(tier: Tier) {
  return tier.saleStatus ? 0 : tier.remaining || (tier.waitlist ? 1 : 0);
}

export function RsvpForm({
  contact,
  slug,
  vendors,
  disclosureText,
  tiers,
  questions = [],
  referralSource,
  unlockCode,
  eventRemaining,
  smsRemindersEnabled = false,
  stripePublishableKey = "",
  paymentMode = "demo",
}: {
  slug: string;
  vendors: Vendor[];
  disclosureText: string;
  tiers: Tier[];
  questions?: RegistrationQuestion[];
  referralSource?: string;
  unlockCode?: string;
  eventRemaining?: number;
  smsRemindersEnabled?: boolean;
  stripePublishableKey?: string;
  paymentMode?: "stripe" | "demo" | "unavailable" | "preview";
  contact?: import("@/lib/customer").CustomerContact;
}) {
  const [simulated, setSimulated] = useState(false);
  const router = useRouter();
  const fieldId = useId();
  const [ready, setReady] = useState(false);
  const available = tiers.filter(ticketLimit);
  const [step, setStep] = useState<"details" | "payment">("details");
  const [details, setDetails] = useState<RegistrationDetails | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const stripeRef = useRef<Stripe | null>(null);
  const cardElementRef = useRef<StripeCardElement | null>(null);
  const paymentRequestIdRef = useRef("");
  const [cardReady, setCardReady] = useState(paymentMode !== "stripe");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    confirmationCode: string | null;
    status: "confirmed" | "pending" | "waitlisted";
    managePath: string;
    amountPaidCents: number;
    ticketQuantity: number;
    tierLabel: string;
    ticketSummary: string;
    paymentLast4?: string;
    paymentBrand?: string;
  } | null>(null);
  const [tierKey, setTierKey] = useState(available[0]?.key ?? tiers[0]?.key ?? "general");
  const [quantity, setQuantity] = useState(1);
  const [extraQuantities, setExtraQuantities] = useState<Record<string, number>>({});
  const [quotedTotal, setQuotedTotal] = useState<number | null>(null);
  const [optIns, setOptIns] = useState<Record<string, boolean>>(
    Object.fromEntries(vendors.map((vendor) => [vendor.businessKey, false])),
  );

  const selected = useMemo(
    () => tiers.find((tier) => tier.key === tierKey) ?? tiers[0],
    [tierKey, tiers],
  );
  const extras = tiers.filter((tier) => tier.key !== tierKey && (extraQuantities[tier.key] ?? 0) > 0)
    .map((tier) => ({ tier, quantity: extraQuantities[tier.key] }));
  const totalQuantity = quantity + extras.reduce((sum, item) => sum + item.quantity, 0);
  const exceedsEventCapacity = eventRemaining !== undefined && totalQuantity > eventRemaining;
  const waitsForApproval = Boolean(selected?.requiresApproval || (selected?.remaining === 0 && selected.waitlist) ||
    (exceedsEventCapacity && selected?.waitlist) || extras.some(({ tier }) => tier.requiresApproval || (tier.remaining === 0 && tier.waitlist)));
  const joinsWaitlist = Boolean(selected?.waitlist && (exceedsEventCapacity || selected.remaining === 0 ||
    extras.some(({ tier }) => tier.remaining === 0)));
  const requestLabel = joinsWaitlist ? "Join waitlist" : "Request tickets";
  const subtotalCents = (selected?.priceCents ?? 0) * quantity
    + extras.reduce((sum, item) => sum + item.tier.priceCents * item.quantity, 0);
  const orderLabel = [`${quantity} × ${selected?.label ?? "Admission"}`, ...extras.map(({ tier, quantity }) => `${quantity} × ${tier.label}`)].join(", ");
  const totalCents = step === "payment" ? quotedTotal ?? subtotalCents : subtotalCents;

  useEffect(() => {
    setReady(true);
  }, []);

  useEffect(() => {
    if (previousStep.current !== step) {
      headingRef.current?.focus();
      previousStep.current = step;
    }
  }, [step]);

  useEffect(() => {
    if (step !== "payment" || paymentMode !== "stripe" || !stripePublishableKey) return;
    let active = true;
    let card: StripeCardElement | null = null;
    setCardReady(false);
    void loadStripe(stripePublishableKey).then((stripe) => {
      if (!active || !stripe) return;
      stripeRef.current = stripe;
      card = stripe.elements().create("card", {
        hidePostalCode: true,
        style: { base: { fontSize: "16px", color: "#0f172a", "::placeholder": { color: "#64748b" } } },
      });
      card.on("ready", () => setCardReady(true));
      card.mount(`#${fieldId}-stripe-card`);
      cardElementRef.current = card;
    });
    return () => {
      active = false;
      card?.destroy();
      cardElementRef.current = null;
      stripeRef.current = null;
    };
  }, [fieldId, paymentMode, step, stripePublishableKey]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    setError(null);
    if (!selected || ticketLimit(selected) < quantity || extras.some(({ tier, quantity }) => ticketLimit(tier) < quantity)) {
      setError("There aren’t enough tickets left for that quantity. Please review your tickets.");
      setStep("details");
      return;
    }
    if (totalQuantity > 8) {
      setError("Choose up to eight tickets per registration.");
      setStep("details");
      return;
    }
    if (exceedsEventCapacity && !selected.waitlist) {
      setError("There aren’t enough spots left for this order. Choose fewer tickets.");
      setStep("details");
      return;
    }

    let guestDetails = details;
    let checkoutTotal = totalCents;
    if (step === "details") {
      const parsed = registrationDetailsSchema.safeParse({
        fullName: String(formData.get("fullName") ?? ""),
        email: String(formData.get("email") ?? ""),
        phone: String(formData.get("phone") ?? ""),
        tierKey,
        ticketQuantity: quantity,
        additionalTickets: extras.map(({ tier, quantity }) => ({ tierKey: tier.key, quantity })),
        notes: String(formData.get("notes") ?? ""),
        guestNote: String(formData.get("guestNote") ?? ""),
        showOnGuestWall: formData.get("showOnGuestWall") === "on",
        networkOptIn: formData.get("networkOptIn") === "on",
        vendorOptIns: optIns,
        smsReminder: formData.get("smsReminder") === "on",
        answers: Object.fromEntries(questions.map(({ id }) => [id, String(formData.get(id) ?? "")])),
        promoCode: String(formData.get("promoCode") ?? "").trim(),
        referralSource,
        unlockCode,
      });
      if (!parsed.success) {
        setError(validationMessage(parsed.error));
        return;
      }
      guestDetails = parsed.data;
      setDetails(parsed.data);
      if (guestDetails.promoCode) {
        const fallback = "We couldn’t apply that promo code.";
        setPending(true);
        try {
          const quote = await requestJson<{ totalCents: number }>(`/api/experiences/events/${slug}/quote`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tierKey, ticketQuantity: quantity, promoCode: guestDetails.promoCode, unlockCode,
              additionalTickets: guestDetails.additionalTickets }),
          }, fallback);
          checkoutTotal = quote.totalCents;
        } catch (failure) {
          setError(requestErrorMessage(failure, fallback));
          return;
        } finally {
          setPending(false);
        }
      }
      if (checkoutTotal > 0) {
        setQuotedTotal(checkoutTotal);
        setStep("payment");
        return;
      }
    }
    if (!guestDetails) {
      setStep("details");
      return;
    }
    if (paymentMode === "preview") {
      setSimulated(true);
      return;
    }
    setPending(true);
    try {
      if (!paymentRequestIdRef.current) paymentRequestIdRef.current = crypto.randomUUID();
      let payment: Record<string, unknown> | undefined;
      if (checkoutTotal > 0 && paymentMode === "stripe") {
        const stripe = stripeRef.current;
        const card = cardElementRef.current;
        if (!stripe || !card || !cardReady) throw new Error("Secure card entry is still loading. Try again.");
        const method = await stripe.createPaymentMethod({
          type: "card",
          card,
          billing_details: {
            name: guestDetails.fullName,
            email: guestDetails.email,
            phone: guestDetails.phone,
          },
        });
        if (method.error || !method.paymentMethod) {
          throw new Error(method.error?.message ?? "Check your card details and try again.");
        }
        payment = { paymentMethodId: method.paymentMethod.id };
      } else if (checkoutTotal > 0 && paymentMode === "demo") {
        payment = {
          cardholderName: String(formData.get("cardholderName") ?? ""),
          cardNumber: String(formData.get("cardNumber") ?? ""),
          expMonth: Number(formData.get("expMonth") ?? 0),
          expYear: Number(formData.get("expYear") ?? 0),
          cvc: String(formData.get("cvc") ?? ""),
        };
      } else if (checkoutTotal > 0) throw new Error("Card payments are not configured for this checkout. Contact the organizer for help.");
      const payload = await requestJson<NonNullable<typeof receipt>>(`/api/experiences/events/${slug}/rsvp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...guestDetails,
          expectedTotalCents: checkoutTotal,
          paymentRequestId: checkoutTotal > 0 ? paymentRequestIdRef.current : undefined,
          payment,
        }),
      }, totalCents > 0
        ? "We couldn’t complete your ticket purchase. Check your payment status or contact the organizer before trying again."
        : "We couldn’t confirm your free tickets. Check your registration with the organizer before trying again.");
      setReceipt({
        status: payload.status,
        managePath: payload.managePath,
        confirmationCode: payload.confirmationCode,
        amountPaidCents: payload.amountPaidCents,
        ticketQuantity: payload.ticketQuantity,
        tierLabel: payload.tierLabel,
        ticketSummary: payload.ticketSummary,
        paymentLast4: payload.paymentLast4 || undefined,
        paymentBrand: payload.paymentBrand || undefined,
      });
      router.refresh();
    } catch (err) {
      const uncertainProviderResult = err instanceof TypeError ||
        (err instanceof RequestError && err.status >= 500);
      if (!uncertainProviderResult) paymentRequestIdRef.current = "";
      setError(requestErrorMessage(err, "We couldn’t confirm your tickets. Contact the organizer for help.", totalCents > 0));
    } finally {
      setPending(false);
    }
  }

  if (simulated) return <div role="status" className="rounded-2xl bg-white p-6 text-slate-900">
    <h2 className="text-xl font-medium">Preview registration complete</h2>
    <p>{orderLabel} · {formatTicketPrice(totalCents)}</p>
    <p>No tickets were reserved, messages sent, or payments taken.</p>
  </div>;
  if (receipt) {
    if (receipt.status !== "confirmed") return (
      <div className="rounded-3xl bg-white p-6 text-slate-950">
        <h2 className="font-display text-3xl">{receipt.status === "waitlisted" ? "You joined the waitlist" : "Registration pending approval"}</h2>
        <p className="mt-3 text-sm">Your tickets are not confirmed yet. We’ll email your ticket if the host approves your request.</p>
        <Link href={receipt.managePath} className="mt-3 inline-block text-sm underline">Manage your registration</Link>
      </div>
    );
    return (
      <div className="rounded-[1.75rem] border border-white/15 bg-white p-6 text-slate-950 shadow-[0_24px_80px_rgba(0,0,0,0.35)]">
        <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-slate-500">You are in</p>
        <h2 className="mt-2 font-display text-3xl">Tickets confirmed</h2>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          {receipt.ticketSummary} · {formatTicketPrice(receipt.amountPaidCents)}
          {receipt.amountPaidCents === 0
            ? " · no payment required"
            : receipt.paymentLast4
              ? ` · charged ${receipt.paymentBrand ?? "card"} ···· ${receipt.paymentLast4}`
              : ""}
        </p>
        <p className="mt-4 rounded-2xl bg-slate-100 px-4 py-3 font-mono text-sm tracking-wide">
          {receipt.confirmationCode}
        </p>
        {receipt.confirmationCode ? <TicketQr code={receipt.confirmationCode} /> : null}
        <Link href={receipt.managePath} className="mt-3 inline-block text-sm underline">View or manage your ticket</Link>
        <p className="mt-4 text-sm leading-6 text-slate-600">
          Only the businesses you checked can send you marketing emails.
        </p>
      </div>
    );
  }

  return (
    <form
      method="post"
      onSubmit={onSubmit}
      className="space-y-5 rounded-[1.75rem] border border-white/15 bg-white p-6 text-slate-950 shadow-[0_24px_80px_rgba(0,0,0,0.35)]"
    >
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-slate-500">
          Get tickets{totalCents > 0 ? ` · Step ${step === "details" ? "1" : "2"} of 2` : ""}
        </p>
        <h2 ref={headingRef} tabIndex={-1} className="mt-1 font-display text-3xl">
          {step === "details" ? "Join the night" : "Complete payment"}
        </h2>
      </div>

      <fieldset hidden={step !== "details"} disabled={!ready || step !== "details" || pending} className="min-w-0 space-y-5">
        <legend className="sr-only">Guest details and consent</legend>
      <div className="space-y-2">
        {tiers.map((tier) => {
          const soldOut = !ticketLimit(tier);
          const active = tier.key === tierKey;
          return (
            <button
              key={tier.key}
              type="button"
              disabled={soldOut}
                onClick={() => {
                  setTierKey(tier.key);
                  setQuantity((current) => Math.min(current, ticketLimit(tier)));
                  setExtraQuantities((current) => ({ ...current, [tier.key]: 0 }));
              }}
              className={`flex w-full items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${
                active
                  ? "border-[color:var(--ps-button,#0f172a)] bg-[color:var(--ps-button,#0f172a)] text-white"
                  : "border-slate-200 bg-slate-50"
              } ${soldOut ? "opacity-45" : ""}`}
            >
              <span>
                <span className="block font-medium">{tier.label}</span>
                <span className={`block text-sm ${active ? "" : "text-slate-600"}`}>
                  {tier.saleStatus ?? (soldOut ? "Sold out" : tier.remaining === 0 ? "Waitlist" : tier.requiresApproval ? "Approval required" : tier.description)}
                </span>
              </span>
              <span className="whitespace-nowrap font-medium">{formatTicketPrice(tier.priceCents)}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" name="fullName" defaultValue={contact?.fullName} required />
        <div className="text-sm">
          <label htmlFor={`${fieldId}-quantity`} className="mb-1 block text-slate-600">Tickets</label>
          <select
            id={`${fieldId}-quantity`}
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
            className="w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 outline-none focus:border-slate-500"
          >
            {Array.from({ length: Math.min(8, (selected && ticketLimit(selected)) || 1) }, (_, index) => index + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <Field label="Email" name="email" type="email" defaultValue={contact?.email} required autoComplete="email" />
        <Field label="Phone" name="phone" type="tel" defaultValue={contact?.phone} required autoComplete="tel" placeholder="239-555-0100" />
      </div>

      {available.filter((tier) => tier.key !== tierKey).length ? (
        <details className="space-y-2 rounded-xl border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-medium">Add other ticket types</summary>
          {available.filter((tier) => tier.key !== tierKey).map((tier) => (
            <label key={tier.key} className="flex items-center justify-between gap-3 text-sm">
              <span>{tier.label} · {formatTicketPrice(tier.priceCents)}</span>
              <select value={extraQuantities[tier.key] ?? 0} className="rounded-md border px-2 py-1"
                onChange={(event) => setExtraQuantities((current) => ({ ...current, [tier.key]: Number(event.target.value) }))}>
                {Array.from({ length: Math.min(8, ticketLimit(tier)) + 1 }, (_, count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
          ))}
        </details>
      ) : null}

      {questions.map(({ id, label, required, options }) => options.length ? (
        <div key={id} className="space-y-1 text-sm">
          <label htmlFor={`${fieldId}-${id}`}>{label}{required ? " (required)" : ""}</label>
          <select id={`${fieldId}-${id}`} name={id} required={required} defaultValue="" className="w-full rounded-2xl border border-slate-300 bg-white px-3 py-2">
            <option value="">Choose an option</option>
            {options.map((option) => <option key={option}>{option}</option>)}
          </select>
        </div>
      ) : <Field key={id} name={id} label={label} required={required} />)}

      <Field label="A note for the wall (optional)" name="guestNote" placeholder="Saving my spot" />
      {subtotalCents > 0 ? <Field label="Promo code (optional)" name="promoCode" /> : null}

      {smsRemindersEnabled ? (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="smsReminder" className="mt-1" />
          <span>{SMS_REMINDER_DISCLOSURE}</span>
        </label>
      ) : null}

      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="showOnGuestWall" defaultChecked className="mt-1" />
        <span>Show me on the guest wall (first name only)</span>
      </label>

      {totalCents === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950">
          These tickets are free — no payment information needed.
        </div>
      ) : null}

      <fieldset className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <legend className="px-1 text-sm font-medium text-slate-900">Marketing consent</legend>
        <p className="text-sm leading-6 text-slate-600">{disclosureText.replace(" (email and SMS)", " (email)")}</p>
        {vendors.map((vendor) => (
          <label key={vendor.businessKey} className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={optIns[vendor.businessKey] ?? false}
              onChange={(event) =>
                setOptIns((current) => ({ ...current, [vendor.businessKey]: event.target.checked }))
              }
            />
            <span>
              <span className="font-medium">Yes — {vendor.displayName} may send me marketing emails</span>
              <span className="text-slate-600"> · {vendor.roleLabel}</span>
            </span>
          </label>
        ))}
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="networkOptIn" className="mt-1" />
          <span>Keep my preferences in the Stemworks guest network for future events.</span>
        </label>
      </fieldset>
      </fieldset>

      {step === "payment" ? (
        <>
        <div className="rounded-2xl bg-slate-100 px-4 py-3 text-sm">
          <p className="font-medium">{orderLabel} · {formatTicketPrice(totalCents)}</p>
          <p className="mt-1 break-words text-slate-600">{details?.fullName} · {details?.email}</p>
        </div>
        <fieldset disabled={pending} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <legend className="px-1 text-sm font-medium text-slate-900">Payment</legend>
          <p className="text-sm text-slate-600">
            {paymentMode === "preview" ? "Simulated payment. No card required." : paymentCheckoutHint(waitsForApproval, paymentMode, stripePublishableKey)}
          </p>
          {paymentMode === "preview" ? null : paymentMode === "stripe" ? (
            <div>
              <span className="mb-1 block text-sm text-slate-600">Card details</span>
              <div id={`${fieldId}-stripe-card`} className="min-h-10 rounded-2xl border border-slate-300 bg-white px-3 py-3" />
              {!cardReady ? <p className="mt-2 text-xs text-slate-500">Loading secure card entry…</p> : null}
            </div>
          ) : paymentMode === "demo" ? (
            <>
              <Field label="Name on card" name="cardholderName" required autoComplete="cc-name" />
              <Field
                label="Card number"
                name="cardNumber"
                required
                autoComplete="cc-number"
                inputMode="numeric"
                placeholder="4242 4242 4242 4242"
              />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Exp month" name="expMonth" required inputMode="numeric" placeholder="12" />
                <Field label="Exp year" name="expYear" required inputMode="numeric" placeholder="2030" />
                <Field label="CVC" name="cvc" required inputMode="numeric" placeholder="123" autoComplete="cc-csc" />
              </div>
            </>
          ) : (
            <p role="alert" className="text-sm text-red-700">
              Card payments are temporarily unavailable. Contact the organizer for help.
            </p>
          )}
        </fieldset>
        <button type="button" disabled={pending} onClick={() => { setError(null); setStep("details"); }}
          className="w-full rounded-full border border-slate-300 px-5 py-3 text-sm font-medium disabled:opacity-60">
          Back to guest details
        </button>
        </>
      ) : null}

      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <button
        type="submit"
        disabled={!ready || pending || !selected || !ticketLimit(selected) ||
          (step === "payment" && totalCents > 0 && paymentMode === "unavailable")}
        className="w-full rounded-full bg-[color:var(--ps-button,#0f172a)] px-5 py-3 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-60"
      >
        {pending
          ? "Submitting…"
          : paymentMode === "preview" && (step === "payment" || !totalCents) ? "Simulate registration"
          : totalCents === 0
            ? waitsForApproval ? requestLabel : "Get free tickets"
            : step === "details" ? "Next: Payment"
              : waitsForApproval ? `Authorize ${formatTicketPrice(totalCents)} · ${requestLabel.toLowerCase()}`
                : `Pay ${formatTicketPrice(totalCents)} · get tickets`}
      </button>
    </form>
  );
}

export function TicketQr({ code }: { code: string }) {
  const { modules } = createQr(code);
  const path = Array.from(modules.data, (value, index) => value
    ? `M${index % modules.size} ${Math.floor(index / modules.size)}h1v1h-1z`
    : "").join("");
  return (
    <svg role="img" aria-label="Ticket check-in QR code" viewBox={`-4 -4 ${modules.size + 8} ${modules.size + 8}`} className="mt-3 h-36 w-36 bg-white" shapeRendering="crispEdges">
      <path d={path} fill="black" />
    </svg>
  );
}

function Field({
  label,
  name,
  type = "text",
  required,
  defaultValue,
  placeholder,
  autoComplete,
  inputMode,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: "numeric" | "text" | "tel" | "email";
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-slate-600">{label}</span>
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        className="w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 outline-none focus:border-slate-500"
      />
    </label>
  );
}
