/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { DaySheetBoard } from "@/components/experiences/day-sheet-board";
import { daySheet } from "@/lib/experiences/appointments";
import { businessToday } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default async function DaySheetPage({
  searchParams,
}: {
  searchParams?: { on?: string };
}) {
  const on = searchParams?.on && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.on) ? searchParams.on : businessToday();
  const sheet = await daySheet(on);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl text-slate-950">Day sheet</h1>
          <p className="mt-2 text-sm text-slate-600">
            Active spa appointments for one business date, grouped by therapist.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/thepamperedsoul/bookings"
            className="rounded-full border border-slate-900/15 px-4 py-2 text-sm"
          >
            Bookings
          </Link>
          <Link
            href="/thepamperedsoul/calendar"
            className="rounded-full bg-slate-950 px-4 py-2 text-sm font-medium text-[#eef2f6]"
          >
            Calendar
          </Link>
        </div>
      </div>

      <DaySheetBoard initialOn={on} initialSheet={sheet} />
    </div>
  );
}
