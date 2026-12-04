/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { ManageAppointmentForm } from "@/components/experiences/manage-appointment-form";

export const dynamic = "force-dynamic";

export default function ManageAppointmentPage({
  searchParams,
}: {
  searchParams?: { code?: string };
}) {
  return (
    <main className="mx-auto min-h-screen max-w-xl px-4 py-10 sm:px-6">
      <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-500">The Pampered Soul</p>
      <h1 className="mt-2 font-display text-4xl text-slate-950">Manage your appointment</h1>
      <p className="mt-2 text-sm text-slate-600">
        Enter the confirmation code from your booking to reschedule or cancel. No email required.
      </p>
      <div className="mt-8">
        <ManageAppointmentForm initialCode={searchParams?.code ?? ""} />
      </div>
    </main>
  );
}
