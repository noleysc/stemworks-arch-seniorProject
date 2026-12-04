/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { GuestInviteView } from "@/components/experiences/guest-invite-view";
import { getSpaAppearance } from "@/lib/experiences/appearance";
import { getEventBySlug, listGuestWall } from "@/lib/experiences/events";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const event = await getEventBySlug(params.slug);
  return event && event.eventVisibility === "public" && ["open", "full"].includes(event.status)
    ? { title: event.title, description: event.summary, openGraph: { images: event.coverImageUrl ? [event.coverImageUrl] : [] } }
    : { robots: { index: false, follow: false } };
}

/** Guest-facing invite. No planner chrome, no CRM, no edit controls. */
export default async function PublicEventPage({ params }: { params: { slug: string } }) {
  const event = await getEventBySlug(params.slug);
  if (!event || (event.status !== "open" && event.status !== "full")) notFound();
  const [wall, appearance] = await Promise.all([listGuestWall(event.id), getSpaAppearance(event.desk)]);

  return <GuestInviteView event={event} wall={wall} appearance={appearance} />;
}
