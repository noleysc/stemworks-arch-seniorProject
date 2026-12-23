/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { notFound } from "next/navigation";
import Link from "next/link";
import { getDemoSession } from "@/lib/auth/session";
import { customerDetails, simulateCheckout } from "@/lib/customer";
import type { Metadata } from "next";

import { GuestInviteView } from "@/components/experiences/guest-invite-view";
import { getSpaAppearance } from "@/lib/experiences/appearance";
import { getPublicEvent, listGuestWall } from "@/lib/experiences/events";
import { recordEventView } from "@/lib/experiences/event-insights";
import { referralSource } from "@/lib/experiences/event-desks";
import { prisma } from "@/lib/db";
import { checkoutPromoSchema } from "@/lib/experiences/event-promo";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const event = await getPublicEvent(params.slug);
  return event && event.eventVisibility === "public" && ["open", "full"].includes(event.status)
    ? { title: event.title, description: event.summary, openGraph: { images: event.coverImageUrl ? [event.coverImageUrl] : [] } }
    : { robots: { index: false, follow: false } };
}

/** Guest-facing invite. No planner chrome, no CRM, no edit controls. */
export default async function PublicEventPage({ params, searchParams }: {
  params: { slug: string }; searchParams?: { utm_source?: string | string[]; unlock?: string };
}) {
  const event = await getPublicEvent(params.slug);
  if (!event || (event.status !== "open" && event.status !== "full")) notFound();
  const [wall, appearance] = await Promise.all([listGuestWall(event.id), getSpaAppearance(event.desk)]);
  const source = referralSource(typeof searchParams?.utm_source === "string" ? searchParams.utm_source : undefined);
  const access = checkoutPromoSchema.safeParse(searchParams?.unlock);
  const code = access.success ? access.data : "";
  const unlocked = code ? await prisma.ticketTier.findMany({
    where: { eventId: event.id, unlockCode: code }, select: { id: true },
  }) : [];
  const hasHidden = event.tiers.some((tier) => tier.hidden && tier.isActive);
  const visible = { ...event, tiers: event.tiers.filter((tier) => !tier.hidden || unlocked.some(({ id }) => id === tier.id)) };
  const session = getDemoSession();
  const contact = await customerDetails(session);
  const simulate = simulateCheckout(session);
  if (!simulate) await recordEventView(event.id, source).catch(() => console.warn("Could not record an event page view."));

  return <>
    {contact && <Link className="block bg-white px-6 py-3 text-sm underline" href="/portal">Back to businesses</Link>}
    <GuestInviteView event={visible} wall={wall} appearance={appearance} referralSource={source}
      contact={contact} simulate={simulate}
      unlockCode={unlocked.length ? code : ""} showUnlock={hasHidden} invalidUnlock={Boolean(searchParams?.unlock && !unlocked.length)} />
  </>;
}
