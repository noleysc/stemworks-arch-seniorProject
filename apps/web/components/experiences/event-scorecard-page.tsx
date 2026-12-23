/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { EventSwitcher } from "@/components/experiences/event-switcher";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { spaAppointmentReport } from "@/lib/experiences/appointments";
import { appointmentStatusLabel, paymentStatusLabel } from "@/lib/experiences/appointment-catalog";
import { listExperienceEvents } from "@/lib/experiences/events";
import { giftSummary } from "@/lib/experiences/gift-cards";
import { eventScorecard } from "@/lib/experiences/scorecard";
import { EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { canUseEventDesk } from "@/lib/experiences/event-scope";
import { getDemoSession } from "@/lib/auth/session";
import { notFound } from "next/navigation";

export async function EventScorecardPage({ desk, slug }: { desk: EventDesk; slug?: string }) {
  if (!canUseEventDesk(getDemoSession(), desk, true)) notFound();
  const config = EVENT_DESKS[desk];
  const events = await listExperienceEvents(desk);
  const requested = events.find((item) => item.slug === slug)?.slug;
  const [scorecard, spaReport, gifts] = await Promise.all([
    eventScorecard(requested, desk),
    config.spa ? spaAppointmentReport() : null,
    config.spa ? giftSummary() : null,
  ]);
  const checkInPct =
    scorecard?.checkInRate == null ? "—" : `${Math.round(scorecard.checkInRate * 100)}%`;

  return (
    <div className="space-y-10">
      <div className="max-w-2xl">
        <h1 className="font-display text-4xl text-slate-950">Scorecard</h1>
        <p className="mt-2 text-sm text-slate-600">{config.spa ? "Spa appointment financials plus event ticket metrics." : "Jade event sales, attendance, and marketing consent."}</p>
      </div>

      {spaReport ? <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-3xl text-slate-950">Spa appointments</h2>
          <a
            href="/api/experiences/appointments/export?includeCancelled=1"
            className="text-sm underline underline-offset-4"
          >
            Export appointments CSV
          </a>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Metric label="Appointments" value={String(spaReport.totalAppointments)} />
          <Metric label="Booked revenue" value={formatMoney(spaReport.bookedRevenueCents)} />
          <Metric label="Collected" value={formatMoney(spaReport.collectedCents)} />
          <Metric label="Outstanding" value={formatMoney(spaReport.outstandingCents)} />
          <Metric label="Completed" value={String(spaReport.completedCount)} />
          <Metric label="No-shows" value={String(spaReport.noShowCount)} />
        </div>
        {gifts ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h3 className="font-display text-2xl text-slate-950">Gift cards and vouchers</h3>
              <Link href="/thepamperedsoul/gift-cards" className="text-sm underline underline-offset-4">
                Open gift cards
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="Gifts sold" value={formatMoney(gifts.soldCents)} />
              <Metric label="Unredeemed balance" value={formatMoney(gifts.outstandingCents)} />
              <Metric label="Paid with gifts" value={formatMoney(spaReport.giftRedeemedCents)} />
              <Metric label="Complimentary issued" value={formatMoney(gifts.complimentaryCents)} />
            </div>
            <p className="max-w-3xl text-sm text-slate-600">
              Collected includes the {formatMoney(spaReport.giftRedeemedCents)} paid with gifts. That money came in
              when each gift was sold, so don’t add gifts sold to collected. Unredeemed balance is still owed to
              guests as services.
            </p>
          </div>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-3xl border border-slate-900/10 bg-white/90 p-5">
            <h3 className="font-display text-2xl">By status</h3>
            <ul className="mt-4 space-y-2 text-sm">
              {Object.entries(spaReport.byStatus).map(([status, count]) => (
                <li key={status} className="flex justify-between gap-3">
                  <span>{appointmentStatusLabel(status)}</span>
                  <span>{count}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-3xl border border-slate-900/10 bg-white/90 p-5">
            <h3 className="font-display text-2xl">By payment</h3>
            <ul className="mt-4 space-y-2 text-sm">
              {Object.entries(spaReport.byPaymentStatus).map(([status, count]) => (
                <li key={status} className="flex justify-between gap-3">
                  <span>{paymentStatusLabel(status)}</span>
                  <span>{count}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </section> : null}

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-3xl text-slate-950">Events</h2>
        </div>
        {!scorecard ? (
          <p className="text-sm text-slate-600">
            No event to score yet.{" "}
            <Link className="underline" href={`${config.base}/new`}>
              Plan one
            </Link>
            .
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              {scorecard.title} · {formatDate(scorecard.startsOn)}
            </p>
            <EventSwitcher events={events} activeSlug={scorecard.slug} basePath={`${config.base}/scorecard`} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Metric label="Tickets sold" value={String(scorecard.ticketsSold)} />
              <Metric label="Ticket revenue" value={formatMoney(scorecard.ticketRevenueCents)} />
              <Metric label="Attendance" value={String(scorecard.attendance)} />
              <Metric label="Check-in completion" value={checkInPct} />
              <Metric label="Follow-ups queued" value={String(scorecard.followUpQueued)} />
              <Metric label="Consent audits" value={String(scorecard.consentAudits)} />
            </div>

            <section className="rounded-3xl border border-slate-900/10 bg-white/90 p-5">
              <h3 className="font-display text-2xl">Traffic and referrals</h3>
              <p className="my-2 text-sm text-slate-600">Add <code>?utm_source=newsletter</code> to a guest link to track where registrations come from.</p>
              {scorecard.sources.length ? <ul className="space-y-2 text-sm">
                {scorecard.sources.map(({ source, views, registrations }) => (
                  <li className="flex justify-between gap-3" key={source}>
                    <span className="break-all">{source}</span><span>{views} views · {registrations} registrations</span>
                  </li>
                ))}
              </ul> : <p className="text-sm text-slate-600">No visits recorded yet.</p>}
            </section>

            <section className="rounded-3xl border border-slate-900/10 bg-white/90 p-5">
              <h3 className="font-display text-2xl">Post-event feedback</h3>
              {scorecard.feedback.length ? <ul className="mt-3 space-y-2 text-sm">
                {scorecard.feedback.map(({ rating, text }, index) => (
                  <li key={index}><strong>{rating} / 5</strong>{text ? <p className="whitespace-pre-wrap break-words">{text}</p> : null}</li>
                ))}
              </ul> : <p className="mt-2 text-sm text-slate-600">No responses yet.</p>}
            </section>

            <section className="rounded-3xl border border-slate-900/10 bg-white/90 p-5">
              <h3 className="font-display text-2xl">Tier mix</h3>
              <ul className="mt-4 space-y-3">
                {scorecard.tiers.map((row) => (
                  <li key={row.key} className="flex items-baseline justify-between gap-3 text-sm">
                    <span>
                      <span className="font-medium">{row.label}</span>
                      <span className="text-slate-500">
                        {" "}
                        · {row.sold} sold · {row.remaining} left
                      </span>
                    </span>
                    <span>{formatMoney(row.revenueCents)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-3xl border border-slate-900/10 bg-white/90 p-5">
              <h3 className="font-display text-2xl">Marketing consents by vendor</h3>
              <ul className="mt-4 space-y-3">
                {scorecard.optInsByVendor.map((row) => (
                  <li key={row.businessKey} className="flex items-baseline justify-between gap-3 text-sm">
                    <span>
                      <span className="font-medium">{row.displayName}</span>
                      <span className="text-slate-500"> · {row.businessKey}</span>
                    </span>
                    <span>{row.optIns}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-900/10 bg-white/90 p-5">
      <p className="text-xs uppercase tracking-[0.16em] text-slate-500">{label}</p>
      <p className="mt-2 font-display text-4xl">{value}</p>
    </div>
  );
}
