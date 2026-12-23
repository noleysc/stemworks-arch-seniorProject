/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { businessToday } from "@/lib/dates";
import { requestErrorMessage, requestJson } from "@/lib/http";
import { formatMoney } from "@/lib/money";
import { APPOINTMENT_TIME_OPTIONS } from "@/lib/experiences/appointment-times";
import { giftCoverage, giftKindLabel, maskedGiftCode, type GiftBalance } from "@/lib/experiences/gift-card-rules";
import { paymentCheckoutHint } from "@/lib/experiences/payment-copy";
import {
  bookableSpaServicesForDate,
  formatDuration,
  formatMenuPrice,
  spaServicesByCategory,
  type SpaService,
} from "@/lib/experiences/spa-menu";

const TIME_OPTIONS = APPOINTMENT_TIME_OPTIONS;

const LOOP_ROTATE_MS = 7000;
const LOOP_RESET_MS = 12000;

export function ServiceBookForm({
  contact,
  simulate,
  loop = false,
  minDate: minDateProp,
  showIcons = true,
  showDetails = false,
}: {
  loop?: boolean;
  contact?: import("@/lib/customer").CustomerContact;
  simulate?: boolean;
  /** Earliest bookable day (business-local YYYY-MM-DD). */
  minDate?: string;
  showIcons?: boolean;
  showDetails?: boolean;
}) {
  const groups = useMemo(() => spaServicesByCategory(), []);
  const minDate = minDateProp ?? businessToday();
  const [appointmentOn, setAppointmentOn] = useState("");
  const bookable = useMemo(
    () => bookableSpaServicesForDate(appointmentOn || null),
    [appointmentOn],
  );
  const [serviceKey, setServiceKey] = useState(bookable[0]?.key ?? "");
  const [pending, setPending] = useState(false);
  const [simulated, setSimulated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pauseRotate, setPauseRotate] = useState(false);
  const [resetIn, setResetIn] = useState<number | null>(null);
  const [receipt, setReceipt] = useState<{
    confirmationCode: string | null;
    serviceTitle: string;
    appointmentOn: string;
    startsAtLabel: string;
    paymentStatus?: string;
    paymentLast4?: string | null;
    paymentBrand?: string | null;
    giftAppliedCents?: number;
    amountPaidCents?: number;
  } | null>(null);
  const [giftInput, setGiftInput] = useState("");
  const [gift, setGift] = useState<(GiftBalance & { code: string }) | null>(null);
  const [giftPending, setGiftPending] = useState(false);
  const [giftError, setGiftError] = useState<string | null>(null);

  const selected = bookable.find((service) => service.key === serviceKey) ?? bookable[0];
  const priceCents = selected?.menuPriceCents ?? 0;
  const coverage = gift && selected && priceCents > 0
    ? giftCoverage(gift, { serviceKey: selected.key, amountDueCents: priceCents }, businessToday())
    : null;
  const giftCents = coverage?.ok ? coverage.appliedCents : 0;
  const cardDueCents = priceCents - giftCents;

  async function checkGift(code: string) {
    const fallback = "We couldn’t check that gift code. Please try again.";
    setGiftPending(true);
    setGiftError(null);
    try {
      const payload = await requestJson<{ gift: GiftBalance }>(
        "/api/experiences/gift-cards/balance",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) },
        fallback,
      );
      setGift({ ...payload.gift, code });
      setGiftInput("");
    } catch (err) {
      setGift(null);
      setGiftError(requestErrorMessage(err, fallback));
    } finally {
      setGiftPending(false);
    }
  }

  useEffect(() => {
    if (!bookable.some((service) => service.key === serviceKey) && bookable[0]) {
      setServiceKey(bookable[0].key);
    }
  }, [bookable, serviceKey]);

  useEffect(() => {
    if (!loop || receipt || pauseRotate || bookable.length < 2) return;
    const timer = window.setInterval(() => {
      setServiceKey((current) => {
        const index = Math.max(0, bookable.findIndex((service) => service.key === current));
        return bookable[(index + 1) % bookable.length]?.key ?? current;
      });
    }, LOOP_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [loop, receipt, pauseRotate, bookable]);

  useEffect(() => {
    if (!loop || !receipt) {
      setResetIn(null);
      return;
    }
    const started = Date.now();
    setResetIn(Math.ceil(LOOP_RESET_MS / 1000));
    const tick = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((LOOP_RESET_MS - (Date.now() - started)) / 1000));
      setResetIn(left);
      if (left <= 0) {
        setReceipt(null);
        setError(null);
        setPauseRotate(false);
        setResetIn(null);
      }
    }, 250);
    return () => window.clearInterval(tick);
  }, [loop, receipt]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (simulate) {
      setSimulated(true);
      return;
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setPending(true);
    setError(null);
    setPauseRotate(true);
    try {
      const payload = await requestJson<{
        appointment: NonNullable<typeof receipt> & {
          paymentStatus?: string;
          paymentLast4?: string | null;
          paymentBrand?: string | null;
          giftAppliedCents?: number;
          amountPaidCents?: number;
        };
      }>(
        "/api/experiences/appointments",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            serviceKey,
            appointmentOn: form.get("appointmentOn"),
            startsAtLabel: form.get("startsAtLabel"),
            clientName: form.get("clientName"),
            clientEmail: form.get("clientEmail"),
            clientPhone: form.get("clientPhone"),
            notes: form.get("notes"),
            ...(gift && coverage?.ok ? { giftCode: gift.code } : {}),
            ...(cardDueCents > 0
              ? {
                  payment: {
                    cardholderName: form.get("cardholderName"),
                    cardNumber: form.get("cardNumber"),
                    expMonth: form.get("expMonth"),
                    expYear: form.get("expYear"),
                    cvc: form.get("cvc"),
                  },
                }
              : {}),
          }),
        },
        "We couldn’t confirm your appointment. Check your payment status or contact the spa before trying again.",
      );
      setReceipt({
        confirmationCode: payload.appointment.confirmationCode,
        serviceTitle: payload.appointment.serviceTitle,
        appointmentOn: payload.appointment.appointmentOn,
        startsAtLabel: payload.appointment.startsAtLabel,
        paymentStatus: payload.appointment.paymentStatus,
        paymentLast4: payload.appointment.paymentLast4,
        paymentBrand: payload.appointment.paymentBrand,
        giftAppliedCents: payload.appointment.giftAppliedCents,
        amountPaidCents: payload.appointment.amountPaidCents,
      });
      setGift(null);
      setGiftError(null);
      formElement.reset();
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "We lost the connection while booking. Check your payment status or contact the spa before trying again."
          : requestErrorMessage(
              err,
              "We couldn’t confirm your appointment. Check your payment status or contact the spa before trying again.",
              true,
            ),
      );
      setPauseRotate(false);
      // The gift may have been spent elsewhere since it was applied; show what it holds now.
      if (gift) void checkGift(gift.code);
    } finally {
      setPending(false);
    }
  }

  if (simulated) return <div role="status" className="rounded-2xl bg-white p-6 text-slate-950">
    Preview complete. No appointment was booked and no payment was taken.
  </div>;
  if (receipt) {
    return (
      <div className="rounded-[1.75rem] border border-slate-900/15 bg-white p-6 text-slate-950 shadow-sm">
        <p className="text-[11px] uppercase tracking-[0.2em] text-slate-700">Booked</p>
        <h2 className="mt-2 font-display text-3xl text-slate-950">You’re on the book</h2>
        <p className="mt-3 text-sm leading-6 text-slate-800">
          {receipt.serviceTitle} · {receipt.appointmentOn} · {receipt.startsAtLabel}
          {receipt.giftAppliedCents ? ` · ${formatMoney(receipt.giftAppliedCents)} paid by gift` : ""}
          {receipt.paymentStatus === "paid" && receipt.paymentLast4 && receipt.paymentBrand !== "gift"
            ? receipt.giftAppliedCents && receipt.amountPaidCents != null
              ? ` · ${formatMoney(receipt.amountPaidCents - receipt.giftAppliedCents)} charged to ${receipt.paymentBrand ?? "card"} ···· ${receipt.paymentLast4}`
              : ` · charged ${receipt.paymentBrand ?? "card"} ···· ${receipt.paymentLast4}`
            : ""}
        </p>
        {receipt.confirmationCode ? (
          <p className="mt-4 font-mono text-lg font-semibold text-slate-950">{receipt.confirmationCode}</p>
        ) : null}
        {receipt.confirmationCode ? (
          <p className="mt-3 text-sm text-slate-700">
            Reschedule or cancel anytime at{" "}
            <a
              className="underline underline-offset-4"
              href={`/book/manage?code=${encodeURIComponent(receipt.confirmationCode)}`}
            >
              /book/manage
            </a>{" "}
            with this code.
          </p>
        ) : null}
        {loop && resetIn != null ? (
          <p className="mt-4 text-sm font-medium text-slate-700">Next guest in {resetIn}s…</p>
        ) : (
          <Button type="button" className="mt-6" variant="outline" onClick={() => setReceipt(null)}>
            Book another service
          </Button>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      onFocusCapture={() => setPauseRotate(true)}
      className="space-y-6 rounded-[1.75rem] border border-slate-900/10 bg-white p-5 text-slate-950 shadow-sm sm:p-6"
    >
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="font-display text-2xl text-slate-950">Choose a service</h2>
          {loop ? (
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-slate-700">
              {pauseRotate ? "Paused" : "Rotating"}
            </p>
          ) : null}
        </div>
        <div className="grid gap-3">
          {groups.map((group) => {
            const services = group.services.filter((service) =>
              bookable.some((row) => row.key === service.key),
            );
            if (services.length === 0) return null;
            return (
              <div key={group.key} className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-700">{group.label}</p>
                <ul className="grid gap-2">
                  {services.map((service) => (
                    <ServiceOption
                      key={service.key}
                      service={service}
                      selected={service.key === selected?.key}
                      showIcon={showIcons}
                      showDetail={showDetails}
                      onSelect={() => {
                        setServiceKey(service.key);
                        setPauseRotate(true);
                      }}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        {appointmentOn && !bookable.some((service) => service.key === "throwback-thursday") ? (
          <p className="text-xs text-slate-600">
            Throwback Thursday only appears when you pick a Thursday.
          </p>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-[1.5rem] border border-slate-900/10 bg-slate-50 p-5 sm:grid-cols-2">
        <Field label="Date" htmlFor="appointmentOn">
          <Input
            id="appointmentOn"
            name="appointmentOn"
            type="date"
            min={minDate}
            required
            className="bg-white text-slate-950"
            value={appointmentOn}
            onChange={(event) => setAppointmentOn(event.target.value)}
          />
        </Field>
        <Field label="Time" htmlFor="startsAtLabel">
          <select
            id="startsAtLabel"
            name="startsAtLabel"
            required
            className="flex h-10 w-full rounded-md border border-input bg-white px-3 text-sm text-slate-950"
            defaultValue="10:00 AM"
          >
            {TIME_OPTIONS.map((time) => (
              <option key={time} value={time}>
                {time}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Your name" htmlFor="clientName">
          <Input id="clientName" name="clientName" defaultValue={contact?.fullName} required className="bg-white text-slate-950" />
        </Field>
        <Field label="Phone" htmlFor="clientPhone">
          <Input id="clientPhone" name="clientPhone" defaultValue={contact?.phone} required className="bg-white text-slate-950" />
        </Field>
        <Field label="Email" htmlFor="clientEmail">
          <Input id="clientEmail" name="clientEmail" type="email" defaultValue={contact?.email} required className="bg-white text-slate-950 sm:col-span-2" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Notes (optional)" htmlFor="notes">
            <Textarea
              id="notes"
              name="notes"
              className="bg-white text-slate-950"
              placeholder="Pressure preference, focus areas…"
            />
          </Field>
        </div>
      </section>

      {!simulate && selected && priceCents > 0 ? (
        <section className="space-y-3 rounded-[1.5rem] border border-slate-900/10 bg-slate-50 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl text-slate-950">Gift card or voucher</h2>
            <Link href="/gift" className="text-sm underline underline-offset-4">Buy a gift</Link>
          </div>
          {gift ? (
            <div role="status" className="rounded-2xl bg-white px-4 py-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-medium">{giftKindLabel(gift.kind)} {maskedGiftCode(gift.codeLast4)}</p>
                <button
                  type="button"
                  className="underline underline-offset-4"
                  onClick={() => { setGift(null); setGiftError(null); }}
                >
                  Remove
                </button>
              </div>
              {coverage?.ok ? (
                <p className="mt-1 text-slate-700">
                  {formatMoney(coverage.appliedCents)} applied.{" "}
                  {coverage.remainingDueCents > 0
                    ? `${formatMoney(coverage.remainingDueCents)} left to pay by card.`
                    : gift.kind === "voucher"
                      ? "This voucher covers the service. No card needed."
                      : `No card needed. ${formatMoney(coverage.balanceAfterCents)} stays on the gift card.`}
                </p>
              ) : (
                <p className="mt-1 font-medium text-red-800">Not applied. {coverage?.reason}</p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="giftCode" className="font-medium text-slate-800">Gift code (optional)</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="giftCode"
                  value={giftInput}
                  onChange={(event) => setGiftInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    if (giftInput.trim() && !giftPending) void checkGift(giftInput);
                  }}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="GIFT-XXXX-XXXX-XXXX-XXXX"
                  aria-describedby={giftError ? "giftCode-error" : undefined}
                  className="min-w-[15rem] flex-1 bg-white font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={giftPending || !giftInput.trim()}
                  onClick={() => void checkGift(giftInput)}
                >
                  {giftPending ? "Checking…" : "Apply"}
                </Button>
              </div>
              {giftError ? <p id="giftCode-error" role="alert" className="text-sm font-medium text-red-800">{giftError}</p> : null}
            </div>
          )}
        </section>
      ) : null}

      {!simulate && selected && cardDueCents > 0 ? (
        <section className="space-y-3 rounded-[1.5rem] border border-slate-900/10 bg-slate-50 p-5">
          <div>
            <h2 className="font-display text-xl text-slate-950">{giftCents > 0 ? "Pay the rest" : "Pay now"}</h2>
            <p className="mt-1 text-sm text-slate-600">{paymentCheckoutHint()}</p>
          </div>
          <Field label="Name on card" htmlFor="cardholderName">
            <Input id="cardholderName" name="cardholderName" required autoComplete="cc-name" className="bg-white" />
          </Field>
          <Field label="Card number" htmlFor="cardNumber">
            <Input
              id="cardNumber"
              name="cardNumber"
              required
              autoComplete="cc-number"
              inputMode="numeric"
              placeholder="4242 4242 4242 4242"
              className="bg-white"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Exp month" htmlFor="expMonth">
              <Input id="expMonth" name="expMonth" required inputMode="numeric" placeholder="12" className="bg-white" />
            </Field>
            <Field label="Exp year" htmlFor="expYear">
              <Input id="expYear" name="expYear" required inputMode="numeric" placeholder="2030" className="bg-white" />
            </Field>
            <Field label="CVC" htmlFor="cvc">
              <Input id="cvc" name="cvc" required inputMode="numeric" placeholder="123" autoComplete="cc-csc" className="bg-white" />
            </Field>
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !selected}>
          {simulate ? "Simulate booking" : pending
            ? cardDueCents > 0
              ? "Charging card…"
              : "Booking…"
            : selected
              ? cardDueCents > 0
                ? `Pay ${formatMoney(cardDueCents)} · book`
                : giftCents > 0
                  ? "Book with gift"
                  : "Book"
              : "Book"}
        </Button>
        {selected ? (
          <p className="text-sm font-medium text-slate-800">
            {[formatDuration(selected.durationMinutes), formatMenuPrice(selected.menuPriceCents)]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
        {error ? <p role="alert" className="w-full text-sm font-medium text-red-800">{error}</p> : null}
      </div>
    </form>
  );
}

function ServiceOption({
  service,
  selected,
  onSelect,
  showIcon = true,
  showDetail = false,
}: {
  service: SpaService;
  selected: boolean;
  onSelect: () => void;
  showIcon?: boolean;
  showDetail?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`rounded-2xl border px-4 py-3 text-left transition ${
        selected
          ? "border-slate-950 bg-slate-950 text-white"
          : "border-slate-900/15 bg-white text-slate-950 hover:border-slate-900/40"
      }`}
    >
      <p className={`font-semibold ${selected ? "text-white" : "text-slate-950"}`}>
        {service.emoji && showIcon ? `${service.emoji} ` : ""}
        {service.title}
      </p>
      <p className={`mt-1 text-sm ${selected ? "text-slate-200" : "text-slate-700"}`}>
        {[formatDuration(service.durationMinutes), formatMenuPrice(service.menuPriceCents)].filter(Boolean).join(" · ")}
      </p>
      {(selected || showDetail) && service.detail ? (
        <p className={`mt-2 text-sm leading-5 ${selected ? "text-slate-200" : "text-slate-700"}`}>{service.detail}</p>
      ) : null}
    </button>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="font-medium text-slate-800">
        {label}
      </Label>
      {children}
    </div>
  );
}
