/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  appointmentStatusLabel,
  paymentStatusLabel,
  type ServiceAppointmentRecord,
} from "@/lib/experiences/appointment-catalog";
import { APPOINTMENT_TIME_OPTIONS } from "@/lib/experiences/appointment-times";
import { formatTicketPrice } from "@/lib/experiences/catalog";
import { requestErrorMessage, requestJson } from "@/lib/http";

export function ManageAppointmentForm({ initialCode = "" }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode);
  const [appointment, setAppointment] = useState<ServiceAppointmentRecord | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function lookup(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const payload = await requestJson<{ appointment: ServiceAppointmentRecord }>(
        `/api/experiences/appointments/lookup?code=${encodeURIComponent(code.trim())}`,
        { method: "GET" },
        "We couldn’t find that appointment. Check the confirmation code and try again.",
      );
      setAppointment(payload.appointment);
    } catch (err) {
      setAppointment(null);
      setError(requestErrorMessage(err, "We couldn’t find that appointment. Check the confirmation code and try again."));
    } finally {
      setPending(false);
    }
  }

  async function reschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!appointment) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const payload = await requestJson<{ appointment: ServiceAppointmentRecord }>(
        `/api/experiences/appointments/${appointment.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "reschedule",
            confirmationCode: appointment.confirmationCode,
            appointmentOn: form.get("appointmentOn"),
            startsAtLabel: form.get("startsAtLabel"),
          }),
        },
        "We couldn’t reschedule that appointment. Please try again.",
      );
      setAppointment(payload.appointment);
      setMessage("Your appointment was rescheduled.");
    } catch (err) {
      setError(requestErrorMessage(err, "We couldn’t reschedule that appointment. Please try again."));
    } finally {
      setPending(false);
    }
  }

  async function cancel() {
    if (!appointment) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const payload = await requestJson<{ appointment: ServiceAppointmentRecord }>(
        `/api/experiences/appointments/${appointment.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cancel", confirmationCode: appointment.confirmationCode }),
        },
        "We couldn’t cancel that appointment. Please try again.",
      );
      setAppointment(payload.appointment);
      setMessage("Your appointment was cancelled.");
    } catch (err) {
      setError(requestErrorMessage(err, "We couldn’t cancel that appointment. Please try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={lookup} className="space-y-3 rounded-[1.5rem] border border-slate-900/10 bg-white p-5">
        <div>
          <Label htmlFor="confirm-code">Confirmation code</Label>
          <Input
            id="confirm-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="SA-2026-0001"
            required
            className="mt-1 font-mono uppercase"
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Looking up…" : "Find appointment"}
        </Button>
      </form>

      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}

      {appointment ? (
        <section className="space-y-4 rounded-[1.5rem] border border-slate-900/10 bg-white p-5">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-slate-500">
              {appointment.confirmationCode} · {appointmentStatusLabel(appointment.status)} ·{" "}
              {paymentStatusLabel(appointment.paymentStatus)}
            </p>
            <h2 className="mt-2 font-display text-2xl text-slate-950">{appointment.serviceTitle}</h2>
            <p className="mt-2 text-sm text-slate-700">
              {appointment.appointmentOn} · {appointment.startsAtLabel} · {formatTicketPrice(appointment.priceCents)}
            </p>
          </div>

          {appointment.status !== "cancelled" && appointment.status !== "completed" ? (
            <>
              <form onSubmit={reschedule} className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="manage-date">New date</Label>
                  <Input
                    id="manage-date"
                    name="appointmentOn"
                    type="date"
                    required
                    defaultValue={appointment.appointmentOn}
                  />
                </div>
                <div>
                  <Label htmlFor="manage-time">New time</Label>
                  <select
                    id="manage-time"
                    name="startsAtLabel"
                    defaultValue={appointment.startsAtLabel}
                    className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"
                  >
                    {APPOINTMENT_TIME_OPTIONS.map((time) => (
                      <option key={time} value={time}>
                        {time}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <Button type="submit" disabled={pending}>
                    Reschedule
                  </Button>
                  <Button type="button" variant="outline" disabled={pending} onClick={cancel}>
                    Cancel appointment
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <p className="text-sm text-slate-600">This appointment can no longer be changed online.</p>
          )}
        </section>
      ) : null}
    </div>
  );
}
