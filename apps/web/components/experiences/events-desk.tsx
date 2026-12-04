/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { ShareInviteLink } from "@/components/experiences/share-invite-link";
import { getDemoSession } from "@/lib/auth/session";
import { formatEventWhen } from "@/lib/dates";
import { formatTicketPrice } from "@/lib/experiences/catalog";
import { formatMoney } from "@/lib/money";
import { listExperienceEvents } from "@/lib/experiences/events";
import { eventScorecard } from "@/lib/experiences/scorecard";
import { canUseEventDesk, eventVenture } from "@/lib/experiences/event-scope";
import { EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { liveMessagingAuthRequired, messagingIdentity } from "@/lib/experiences/messaging-auth";

export async function EventsDesk({ desk }: { desk: EventDesk }) {
  const config = EVENT_DESKS[desk];
  const venture = await eventVenture(desk);
  const canCreate = canUseEventDesk(getDemoSession(), desk, true);
  const needsSignIn = canCreate && liveMessagingAuthRequired(desk) && !(await messagingIdentity(desk))?.operator;
  const events = await listExperienceEvents(desk);
  const scorecard = events[0] && canCreate ? await eventScorecard(events[0].slug, desk) : null;
  const latest = events[0] ?? null;
  const latestPublished = latest ? latest.status === "open" || latest.status === "full" : false;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-sm text-slate-600">
            <Link href={config.base} className="underline underline-offset-4">
              {venture.name}
            </Link>{" "}
            · Events · prefix {venture.prefixCode}
          </p>
          <h1 className="mt-2 font-display text-4xl leading-tight text-slate-950">Events</h1>
          <Link href={`/e/calendar/${desk}`} className="mt-2 inline-block text-sm underline underline-offset-4">View public event calendar</Link>
        </div>
        {canCreate ? (
          <Link
            href={`${config.base}/new`}
            className="rounded-full bg-slate-950 px-4 py-2 text-sm font-medium text-[#eef2f6]"
          >
            Create event
          </Link>
        ) : null}
      </div>
      {needsSignIn && <p className="text-sm text-slate-700"><Link href={config.spa ? "/vendor/marketing" : "/vendor/marketing?desk=jade"} className="underline">Sign in with your staff account</Link> before creating or changing events.</p>}

      {latest ? (
        <ShareInviteLink slug={latest.publicSlug ?? latest.slug} published={latestPublished} />
      ) : (
        <section className="rounded-3xl border border-dashed border-slate-900/15 bg-white/70 p-8">
          <h2 className="font-display text-2xl">No events yet</h2>
          {canCreate ? (
            <Link
              href={`${config.base}/new`}
              className="mt-5 inline-flex rounded-full bg-slate-950 px-4 py-2 text-sm font-medium text-[#eef2f6]"
            >
              Create your first event
            </Link>
          ) : (
            <p className="mt-3 text-sm text-slate-600">Ask an owner to create the first event.</p>
          )}
        </section>
      )}

      {events.map((event) => {
        const published = event.status === "open" || event.status === "full";
        return (
          <section
            key={event.id}
            className="overflow-hidden rounded-3xl border border-slate-900/10 bg-white/90"
          >
            <div className="p-6 sm:p-8">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{event.statusLabel}</p>
              <h2 className="mt-3 font-display text-3xl text-slate-950">{event.title}</h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">{event.summary}</p>
              <div className="mt-6 flex flex-wrap gap-3 text-sm text-slate-700">
                <span className="rounded-full bg-slate-100 px-3 py-1">
                  {formatEventWhen(event.startsOn, event.startsAtLabel)}
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-1">{event.location}</span>
                <span className="rounded-full bg-slate-100 px-3 py-1">
                  {event.tiers.length} ticket {event.tiers.length === 1 ? "type" : "types"}
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-1">
                  {event.ticketCount}/{event.capacity} sold
                </span>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href={`${config.base}/${event.slug}`}
                  className="rounded-full bg-slate-950 px-4 py-2 text-sm font-medium text-[#eef2f6]"
                >
                  Edit event
                </Link>
                {published ? (
                  <Link
                    href={`/e/${event.publicSlug ?? event.slug}`}
                    className="rounded-full border border-slate-900/15 px-4 py-2 text-sm text-slate-900"
                    target="_blank"
                  >
                    Guest checkout
                  </Link>
                ) : null}
                <Link
                  href={`${config.base}/guests?event=${event.slug}`}
                  className="rounded-full border border-slate-900/15 px-4 py-2 text-sm text-slate-900"
                >
                  Guest list
                </Link>
              </div>
            </div>
          </section>
        );
      })}

      {canCreate ? <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Tickets sold" value={String(scorecard?.ticketsSold ?? 0)} />
        <Stat
          label="Revenue"
          value={formatMoney(scorecard?.ticketRevenueCents ?? 0)}
        />
        <Stat label="Checked in" value={String(scorecard?.attendance ?? 0)} />
        <Stat
          label="Marketing opt-ins"
          value={String(scorecard?.optInsByVendor.reduce((sum, row) => sum + row.optIns, 0) ?? 0)}
        />
      </div> : null}

      {latest && config.spa ? (
        <section className="rounded-3xl border border-slate-900/10 bg-white/80 p-5">
          <h2 className="font-display text-2xl">At the latest event</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {latest.itinerary
              .filter((item) => item.serviceKey)
              .map((item) => (
                <li key={item.id} className="rounded-2xl border border-slate-900/10 bg-[#eef2f6] p-4">
                  <p className="font-medium">
                    {item.emoji ? `${item.emoji} ` : ""}
                    {item.title}
                  </p>
                  <p className="text-sm text-slate-600">
                    {item.startsAtLabel}
                    {item.menuPriceCents != null ? ` · ${formatTicketPrice(item.menuPriceCents)}` : ""}
                  </p>
                </li>
              ))}
            {latest.itinerary.every((item) => !item.serviceKey) ? (
              <li className="text-sm text-slate-600">No spa menu items at this event yet.</li>
            ) : null}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-900/10 bg-white/80 p-5">
      <p className="text-xs uppercase tracking-[0.16em] text-slate-500">{label}</p>
      <p className="mt-2 font-display text-4xl">{value}</p>
    </div>
  );
}
