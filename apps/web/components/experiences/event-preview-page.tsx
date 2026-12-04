/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";
import { notFound } from "next/navigation";

import { GuestInviteView } from "@/components/experiences/guest-invite-view";
import { getSpaAppearance } from "@/lib/experiences/appearance";
import { getEventBySlug, listGuestWall } from "@/lib/experiences/events";
import { EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { canUseEventDesk } from "@/lib/experiences/event-scope";
import { getDemoSession } from "@/lib/auth/session";

/** Owner-only preview of the guest invite, including drafts. Checkout stays locked. */
export async function InvitePreviewPage({ desk, slug }: { desk: EventDesk; slug: string }) {
  if (!canUseEventDesk(getDemoSession(), desk, true)) notFound();
  const event = await getEventBySlug(slug, desk);
  if (!event) notFound();
  const [wall, appearance] = await Promise.all([listGuestWall(event.id), getSpaAppearance(desk)]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-900/10 bg-white/90 px-4 py-3">
        <p className="text-sm text-slate-700">
          Previewing event page ·{" "}
          <Link href={`${EVENT_DESKS[desk].base}/${event.slug}`} className="underline">
            Back to editor
          </Link>
        </p>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs uppercase tracking-[0.16em] text-slate-600">
          {event.statusLabel}
        </span>
      </div>
      <GuestInviteView event={event} wall={wall} appearance={appearance} preview />
    </div>
  );
}
