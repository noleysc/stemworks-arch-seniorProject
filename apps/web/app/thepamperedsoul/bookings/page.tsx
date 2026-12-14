/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { AppointmentBoard } from "@/components/experiences/appointment-board";
import { MassageBookImportPanel } from "@/components/experiences/massagebook-import-panel";
import { StaffBookForm } from "@/components/experiences/staff-book-form";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { listAppointments } from "@/lib/experiences/appointments";
import { listProviders } from "@/lib/experiences/providers";

export const dynamic = "force-dynamic";

export default async function ServiceBookingsPage() {
  const [appointments, providers] = await Promise.all([
    listAppointments({ includeCancelled: true }),
    listProviders(),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Service bookings"
        titleClassName="text-slate-950"
        description="Reschedule, cancel, checkout, payments, and MassageBook import for spa appointments."
        actions={(
          <>
            <Button asChild variant="outline"><Link href="/thepamperedsoul/daysheet">Day sheet</Link></Button>
            <Button asChild variant="outline"><Link href="/thepamperedsoul/providers">Therapists</Link></Button>
            <Button asChild variant="outline"><Link href="/thepamperedsoul/clients">Clients</Link></Button>
            <Button asChild variant="outline"><Link href="/book" target="_blank">Open client booking</Link></Button>
            <Button asChild variant="outline"><Link href="/thepamperedsoul/calendar">Calendar</Link></Button>
          </>
        )}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <StaffBookForm providerNames={providers.map((provider) => provider.name)} />
        <MassageBookImportPanel />
      </div>

      <AppointmentBoard appointments={appointments} />
    </div>
  );
}
