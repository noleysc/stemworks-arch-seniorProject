/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";
import { redirect } from "next/navigation";

import { CheckInBoard } from "@/components/experiences/check-in-board";
import { AddEventGuest } from "@/components/experiences/add-event-guest";
import { EventSwitcher } from "@/components/experiences/event-switcher";
import { getDemoSession } from "@/lib/auth/session";
import { formatEventWhen } from "@/lib/dates";
import { getPrimaryEvent, listExperienceEvents, listRegistrations } from "@/lib/experiences/events";
import { liveMessagingAuthRequired, messagingIdentity } from "@/lib/experiences/messaging-auth";
import { EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { canUseEventDesk } from "@/lib/experiences/event-scope";

export async function EventGuestsDesk({ desk, slug }: { desk: EventDesk; slug?: string }) {
  const config = EVENT_DESKS[desk];
  const session = getDemoSession();
  if (!canUseEventDesk(session, desk)) redirect("/login");
  if (liveMessagingAuthRequired(desk) && !(await messagingIdentity(desk))?.operator) {
    redirect(config.spa ? "/vendor/marketing" : "/vendor/marketing?desk=jade");
  }
  const owner = canUseEventDesk(session, desk, true);
  const events = await listExperienceEvents(desk);
  const event = events.find((item) => item.slug === slug) ?? (await getPrimaryEvent(desk));
  if (!event) {
    return (
      <p className="text-sm text-slate-600">
        {owner ? (
          <>
            No event yet.{" "}
            <Link className="underline" href={`${config.base}/new`}>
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
            <Link className="underline underline-offset-4" href={`/e/${event.publicSlug ?? event.slug}`}>
              /e/{event.publicSlug ?? event.slug}
            </Link>
          </p>
        )}
      </div>
      <EventSwitcher events={events} activeSlug={event.slug} basePath={`${config.base}/guests`} />
      {owner && ["open", "full"].includes(event.status) ? <AddEventGuest key={event.id} slug={event.slug} desk={desk} tiers={event.tiers.filter((tier) => tier.isActive)} /> : null}
      <CheckInBoard
        key={event.id}
        eventSlug={event.slug}
        registrations={registrations}
        tiers={event.tiers}
        canExport={owner}
        checkInEnabled={["open", "full", "completed"].includes(event.status)}
        desk={desk}
      />
    </div>
  );
}
