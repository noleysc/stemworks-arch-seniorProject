/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";
import { redirect } from "next/navigation";

import { CheckInBoard } from "@/components/experiences/check-in-board";
import { EventSwitcher } from "@/components/experiences/event-switcher";
import { getDemoSession } from "@/lib/auth/session";
import { formatEventWhen } from "@/lib/dates";
import { getPrimaryEvent, listExperienceEvents, listRegistrations } from "@/lib/experiences/events";
import { liveMessagingAuthRequired, messagingIdentity } from "@/lib/experiences/messaging-auth";

export const dynamic = "force-dynamic";

export default async function GuestsPage({ searchParams }: { searchParams?: { event?: string } }) {
  if (liveMessagingAuthRequired() && !(await messagingIdentity())?.operator) redirect("/vendor/marketing");
  const { definition } = getDemoSession();
  const events = await listExperienceEvents();
  const event = events.find((item) => item.slug === searchParams?.event) ?? (await getPrimaryEvent());
  if (!event) {
    return (
      <p className="text-sm text-slate-600">
        {definition.canEditInvites ? (
          <>
            No event yet.{" "}
            <Link className="underline" href="/thepamperedsoul/new">
              Plan one
            </Link>{" "}
            and publish it first.
          </>
        ) : (
          <>No event yet. Ask an owner to plan and publish one first.</>
        )}
      </p>
    );
  }
  const registrations = await listRegistrations(event.id);

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <p className="text-sm text-slate-600">
          {event.title} · {formatEventWhen(event.startsOn, event.startsAtLabel)}
        </p>
        <h1 className="mt-2 font-display text-4xl text-slate-950">Guest list & check-in</h1>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Tickets and check-in are operational. Marketing consent only comes from the event registration checkboxes —
          never from buying a ticket or scanning in.
        </p>
        {(event.status === "open" || event.status === "full") && (
          <p className="mt-2 text-sm">
            Event page:{" "}
            <Link className="underline underline-offset-4" href={`/e/${event.slug}`}>
              /e/{event.slug}
            </Link>
          </p>
        )}
      </div>
      <EventSwitcher events={events} activeSlug={event.slug} basePath="/thepamperedsoul/guests" />
      <CheckInBoard
        key={event.id}
        eventSlug={event.slug}
        registrations={registrations}
        tiers={event.tiers}
        canExport={definition.canEditInvites}
      />
    </div>
  );
}
