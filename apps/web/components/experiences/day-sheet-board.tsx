/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  appointmentStatusLabel,
  paymentStatusLabel,
  type ServiceAppointmentRecord,
} from "@/lib/experiences/appointment-catalog";
import { formatTicketPrice } from "@/lib/experiences/catalog";

type DaySheet = {
  appointmentOn: string;
  count: number;
  appointments: ServiceAppointmentRecord[];
  therapists: { therapistLabel: string; appointments: ServiceAppointmentRecord[] }[];
};

export function DaySheetBoard({
  initialOn,
  initialSheet,
}: {
  initialOn: string;
  initialSheet: DaySheet;
}) {
  const router = useRouter();
  const [on, setOn] = useState(initialOn);
  const sheet = initialSheet;

  function changeDay(event: FormEvent) {
    event.preventDefault();
    router.push(`/thepamperedsoul/daysheet?on=${encodeURIComponent(on)}`);
  }

  return (
    <div className="space-y-6">
      <form onSubmit={changeDay} className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="daysheet-on" className="text-sm text-slate-600">
            Business date
          </label>
          <Input
            id="daysheet-on"
            type="date"
            value={on}
            onChange={(event) => setOn(event.target.value)}
            className="mt-1"
          />
        </div>
        <Button type="submit">Show day</Button>
        <a
          href={`/api/experiences/appointments/export?from=${sheet.appointmentOn}&to=${sheet.appointmentOn}`}
          className="rounded-full border border-slate-900/15 px-3 py-2 text-sm"
        >
          Export this day
        </a>
      </form>

      <p className="text-sm text-slate-600">
        {sheet.count} active appointment{sheet.count === 1 ? "" : "s"} on {sheet.appointmentOn}
      </p>

      {sheet.therapists.length === 0 ? (
        <p className="text-sm text-slate-600">No active appointments on this date.</p>
      ) : (
        sheet.therapists.map((group) => (
          <section key={group.therapistLabel} className="rounded-3xl border border-slate-900/10 bg-white/90 p-5">
            <h2 className="font-display text-2xl text-slate-950">{group.therapistLabel}</h2>
            <ul className="mt-4 space-y-3">
              {group.appointments.map((row) => (
                <li key={row.id} className="border-t border-slate-900/10 pt-3 text-sm first:border-0 first:pt-0">
                  <p className="font-medium text-slate-950">
                    {row.startsAtLabel} · {row.serviceTitle}
                  </p>
                  <p className="mt-1 text-slate-700">
                    {row.clientName}
                    {row.clientPhone ? ` · ${row.clientPhone}` : ""}
                  </p>
                  <p className="mt-1 text-slate-500">
                    {appointmentStatusLabel(row.status)} · {paymentStatusLabel(row.paymentStatus)} ·{" "}
                    {formatTicketPrice(row.priceCents)}
                    {row.confirmationCode ? ` · ${row.confirmationCode}` : ""}
                  </p>
                  {row.preferences ? <p className="mt-1 text-slate-600">Prefs: {row.preferences}</p> : null}
                  {row.notes ? <p className="mt-1 text-slate-600">{row.notes}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
