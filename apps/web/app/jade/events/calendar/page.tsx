import { Suspense } from "react";
import { CalendarBoard } from "@/components/experiences/calendar-board";

export const dynamic = "force-dynamic";

export default function JadeCalendarPage() {
  return (
    <div className="space-y-6">
      <h1 className="font-display text-4xl text-emerald-950">Event calendar</h1>
      <Suspense fallback={<p className="text-sm text-slate-600">Loading calendar…</p>}>
        <CalendarBoard desk="jade" />
      </Suspense>
    </div>
  );
}
