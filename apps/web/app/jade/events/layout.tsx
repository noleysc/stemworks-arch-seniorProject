import Link from "next/link";
import { notFound } from "next/navigation";

import { getDemoSession } from "@/lib/auth/session";
import { canUseEventDesk } from "@/lib/experiences/event-scope";

export default function JadeEventsLayout({ children }: { children: React.ReactNode }) {
  const session = getDemoSession();
  if (!canUseEventDesk(session, "jade")) notFound();
  const owner = canUseEventDesk(session, "jade", true);
  return (
    <div className="space-y-6">
      <nav aria-label="Jade event tools" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-emerald-900/15 pb-3 text-sm text-emerald-950">
        <Link className="hover:underline" href="/jade/events">All events</Link>
        <Link className="hover:underline" href="/jade/events/calendar">Calendar</Link>
        <Link className="hover:underline" href="/jade/events/guests">Guests & check-in</Link>
        {owner ? <>
          <Link className="hover:underline" href="/jade/events/crm">Event CRM</Link>
          <Link className="hover:underline" href="/jade/events/scorecard">Scorecard</Link>
          <Link className="hover:underline" href="/jade/events/appearance">Appearance</Link>
        </> : null}
      </nav>
      {children}
    </div>
  );
}
