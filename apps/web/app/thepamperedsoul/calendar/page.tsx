/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { Suspense } from "react";

import { CalendarBoard } from "@/components/experiences/calendar-board";
import { PageHeader } from "@/components/ui/page-header";

export const dynamic = "force-dynamic";

export default function ExperiencesCalendarPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Schedule" titleClassName="text-slate-950" />
      <Suspense fallback={<p className="text-sm text-slate-600">Loading calendar…</p>}>
        <CalendarBoard />
      </Suspense>
    </div>
  );
}
