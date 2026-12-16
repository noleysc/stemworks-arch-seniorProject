import { Suspense } from "react";
import { CalendarBoard } from "@/components/experiences/calendar-board";
import { PageHeader } from "@/components/ui/page-header";

export const dynamic = "force-dynamic";

export default function JadeCalendarPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Event calendar" titleClassName="text-emerald-950" />
      <Suspense fallback={<p className="text-sm text-slate-600">Loading calendar…</p>}>
        <CalendarBoard desk="jade" />
      </Suspense>
    </div>
  );
}
