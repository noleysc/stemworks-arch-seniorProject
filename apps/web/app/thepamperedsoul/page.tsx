/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { EditAppearanceLink } from "@/components/experiences/appearance-settings";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { getDemoSession } from "@/lib/auth/session";
import { formatEventWhen } from "@/lib/dates";
import { listAppointments } from "@/lib/experiences/appointments";
import { listExperienceEvents } from "@/lib/experiences/events";
import { formatMoney } from "@/lib/money";
import { eventScorecard } from "@/lib/experiences/scorecard";
import { ensurePamperedSoul } from "@/lib/tenancy";

export const dynamic = "force-dynamic";

/** Pampered Soul business hub — events are one area of the spa desk. */
export default async function PamperedSoulHomePage() {
  const venture = await ensurePamperedSoul();
  const { definition } = getDemoSession();
  const canCreate = definition.canEditInvites;
  const [events, appointments, scorecard] = await Promise.all([
    listExperienceEvents(),
    listAppointments(),
    definition.canSeeMoney ? eventScorecard() : null,
  ]);

  const openInvites = events.filter((event) => event.status === "open" || event.status === "full");
  const upcomingBookings = appointments.slice(0, 5);
  const nextEvent = openInvites[0] ?? events[0] ?? null;

  return (
    <div className="space-y-8">
      <PageHeader
        title={venture.name}
        titleClassName="text-slate-950"
        eyebrow={`${venture.statusLabel} · prefix ${venture.prefixCode}`}
        actions={canCreate && <EditAppearanceLink desk="pampered_soul" />}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <HubCard
          href="/thepamperedsoul/events"
          title="Events"
          meta={`${openInvites.length} open`}
        />
        <HubCard
          href="/thepamperedsoul/bookings"
          title="Spa bookings"
          meta={`${appointments.length} on file`}
        />
        <HubCard
          href="/thepamperedsoul/calendar"
          title="Schedule"
        />
        <HubCard
          href={canCreate ? "/thepamperedsoul/crm" : "/thepamperedsoul/guests"}
          title={canCreate ? "CRM & guests" : "Guests"}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Tickets sold" value={String(scorecard?.ticketsSold ?? nextEvent?.ticketCount ?? 0)} />
        {definition.canSeeMoney && <Stat
          label="Ticket revenue"
          value={formatMoney(scorecard?.ticketRevenueCents ?? 0)}
        />}
        <Stat
          label="Spa appointments"
          value={String(appointments.length)}
        />
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-3xl border border-slate-900/10 bg-white/90 p-6">
          <div className="flex items-end justify-between gap-3">
            <h2 className="font-display text-2xl">Next event</h2>
            <Link href="/thepamperedsoul/events" className="text-sm underline underline-offset-4">
              All events
            </Link>
          </div>
          {nextEvent ? (
            <div className="mt-4 space-y-2 text-sm text-slate-700">
              <p className="text-lg font-medium text-slate-950">{nextEvent.title}</p>
              <p>
                {formatEventWhen(nextEvent.startsOn, nextEvent.startsAtLabel)} · {nextEvent.ticketCount}/
                {nextEvent.capacity} tickets · {nextEvent.statusLabel}
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
              <Button asChild variant="outline">
                <Link href={`/thepamperedsoul/${nextEvent.slug}`}>Open event</Link>
              </Button>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-600">
              {canCreate ? "No events yet. Open Events to create one." : "No events yet. Ask an owner to create one."}
            </p>
          )}
        </div>

        <div className="rounded-3xl border border-slate-900/10 bg-white/90 p-6">
          <div className="flex items-end justify-between gap-3">
            <h2 className="font-display text-2xl">Upcoming services</h2>
            <Link href="/thepamperedsoul/bookings" className="text-sm underline underline-offset-4">
              All bookings
            </Link>
          </div>
          {upcomingBookings.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">
              No spa appointments yet. Clients book at{" "}
              <Link href="/book" className="underline underline-offset-4">
                /book
              </Link>
              .
            </p>
          ) : (
            <ul className="mt-4 space-y-3 text-sm">
              {upcomingBookings.map((row) => (
                <li key={row.id} className="flex justify-between gap-3 border-b border-slate-100 pb-2">
                  <span>
                    <span className="font-medium text-slate-950">{row.serviceTitle}</span>
                    <span className="text-slate-600">
                      {" "}
                      · {row.clientName} · {formatEventWhen(row.appointmentOn, row.startsAtLabel)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <p className="text-sm text-slate-600">
        Founder board for this tenant:{" "}
        <Link href="/dashboard?tenant=pampered_soul" className="underline underline-offset-4">
          Dashboard
        </Link>
        .
      </p>
    </div>
  );
}

function HubCard({
  href,
  title,
  meta,
}: {
  href: string;
  title: string;
  meta?: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-3xl border border-slate-900/10 bg-white/90 p-5 transition hover:border-slate-900/30"
    >
      <p className="font-display text-2xl text-slate-950">{title}</p>
      {meta ? <p className="mt-3 text-xs uppercase tracking-[0.16em] text-slate-500">{meta}</p> : null}
    </Link>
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
