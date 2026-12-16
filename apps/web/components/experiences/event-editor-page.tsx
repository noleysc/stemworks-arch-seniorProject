/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";
import { notFound } from "next/navigation";

import { EventEditor } from "@/components/experiences/event-editor";
import { AssignVendor } from "@/components/experiences/assign-vendor";
import { EventMailForm } from "@/components/experiences/event-mail-form";
import { ShareInviteLink } from "@/components/experiences/share-invite-link";
import { getDemoSession } from "@/lib/auth/session";
import { listVendorProfiles } from "@/lib/auth/vendor-profiles";
import { prisma } from "@/lib/db";
import { readPromos } from "@/lib/experiences/event-promo";
import { formatEventWhen } from "@/lib/dates";
import { getEventBySlug } from "@/lib/experiences/events";
import { canUseEventDesk } from "@/lib/experiences/event-scope";
import { EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { emailConfig } from "@/lib/experiences/messaging-config";

export async function ExperienceEditorPage({ desk, slug }: { desk: EventDesk; slug: string }) {
  const session = getDemoSession();
  if (!canUseEventDesk(session, desk)) notFound();
  const event = await getEventBySlug(slug, desk);
  if (!event) notFound();
  const owner = canUseEventDesk(session, desk, true);
  const profiles = owner ? await listVendorProfiles(desk === "jade" ? "diaz_ventures" : "pampered_soul") : [];
  const options = profiles.filter((profile) => !event.vendors.some((vendor) => vendor.businessKey === profile.businessKey));
  const settings = owner ? await prisma.experienceEvent.findUniqueOrThrow({
    where: { id: event.id }, select: { promoCodes: true, tiers: { select: { id: true, unlockCode: true } } },
  }) : null;
  const published = event.status === "open" || event.status === "full";
  const canEmail = owner && (published || event.status === "completed");
  const recentMail = canEmail ? await prisma.eventMail.findMany({
    where: { eventId: event.id }, orderBy: { createdAt: "desc" }, take: 6,
    select: { id: true, subject: true, sendAt: true, messages: { select: { status: true } } },
  }) : [];

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <p className="text-sm text-slate-600">
          <Link href={EVENT_DESKS[desk].events} className="underline">
            Events
          </Link>{" "}
          · {event.statusLabel}
        </p>
        <h1 className="mt-2 font-display text-4xl leading-tight text-slate-950">{event.title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          {formatEventWhen(event.startsOn, event.startsAtLabel)} · {event.location} · {event.tiers.length} ticket{" "}
          {event.tiers.length === 1 ? "type" : "types"} · {event.ticketCount} sold
        </p>
      </div>
      <ShareInviteLink slug={event.publicSlug ?? event.slug} published={published} />
      {owner ? <EventEditor
        key={`${event.slug}-${event.status}-${event.title}-${event.tiers.map((t) => `${t.id}:${t.quantityAvailable}:${t.priceCents}`).join("|")}`}
        event={event}
        canClone={owner}
        promos={readPromos(settings?.promoCodes ?? null)}
        unlockCodes={Object.fromEntries(settings?.tiers.map(({ id, unlockCode }) => [id, unlockCode ?? ""]) ?? [])}
      /> : <Link className="underline" href={`${EVENT_DESKS[desk].base}/guests?event=${event.slug}`}>Open guest list</Link>}
      {owner && <AssignVendor desk={desk} slug={event.slug} options={options} assigned={event.vendors} />}
      {canEmail ? (
        <section className="grid gap-5 rounded-3xl border border-slate-900/10 bg-white/80 p-5 lg:grid-cols-2">
          <div className="space-y-3">
            <h2 className="font-display text-2xl">Event email</h2>
            <EventMailForm desk={desk} slug={event.slug} tiers={event.tiers} enabled={Boolean(emailConfig(desk))} />
          </div>
          <div className="space-y-2">
            <h3 className="font-display text-xl">Recent messages</h3>
            {recentMail.length ? <ul className="divide-y">
              {recentMail.map((mail) => (
                <li key={mail.id} className="py-2 text-sm">
                  <p className="break-words font-medium">{mail.subject}</p>
                  <p>{mail.messages.filter(({ status }) => status === "accepted").length} accepted of {mail.messages.length} · {mail.sendAt.toISOString().slice(0, 16).replace("T", " ")} UTC</p>
                </li>
              ))}
            </ul> : <p className="text-sm text-slate-600">No messages queued yet.</p>}
          </div>
        </section>
      ) : null}
    </div>
  );
}
