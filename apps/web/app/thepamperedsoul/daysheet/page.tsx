/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { DaySheetBoard } from "@/components/experiences/day-sheet-board";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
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
      <PageHeader
        title="Day sheet"
        titleClassName="text-slate-950"
        description="Active spa appointments for one business date, grouped by therapist."
        actions={(
          <>
            <Button asChild variant="outline"><Link href="/thepamperedsoul/bookings">Bookings</Link></Button>
            <Button asChild variant="outline"><Link href="/thepamperedsoul/calendar">Calendar</Link></Button>
          </>
        )}
      />

      <DaySheetBoard initialOn={on} initialSheet={sheet} />
    </div>
  );
}
