import Link from "next/link";
import { notFound } from "next/navigation";

import { businessToday, formatEventWhen } from "@/lib/dates";
import { EVENT_DESKS } from "@/lib/experiences/event-desks";
import { listExperienceEvents } from "@/lib/experiences/events";

export const dynamic = "force-dynamic";

export default async function PublicCalendar({ params }: { params: { desk: string } }) {
  const desk = params.desk;
  if (desk !== "jade" && desk !== "pampered_soul") notFound();
  const today = businessToday();
  const events = (await listExperienceEvents(desk)).filter((event) => event.eventVisibility === "public" &&
    (event.status === "open" || event.status === "full") && (event.endsOn ?? event.startsOn) >= today);
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-12">
      <h1 className="font-display text-4xl">{EVENT_DESKS[desk].name} events</h1>
      {events.length ? <ul className="divide-y border-y">
        {events.map((event) => (
          <li key={event.id} className="space-y-1 py-4">
            <p className="text-sm text-slate-600">{formatEventWhen(event.startsOn, event.startsAtLabel)}</p>
            <Link className="font-display text-2xl hover:underline" href={`/e/${event.publicSlug ?? event.slug}`}>{event.title}</Link>
            <p className="text-sm">{event.location}</p>
          </li>
        ))}
      </ul> : <p className="text-sm text-slate-600">No public events are scheduled.</p>}
    </main>
  );
}
