/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { getDemoSession } from "@/lib/auth/session";
import { businessNameFromKey } from "@/lib/experiences/catalog";
import { vendorGuestView } from "@/lib/experiences/crm";
import { getEventBySlug } from "@/lib/experiences/events";
import { vendorEventAccess } from "@/lib/experiences/vendor-access";

export const dynamic = "force-dynamic";

export default async function VendorEventPage({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams: { business?: string; desk?: string };
}) {
  const session = getDemoSession();
  const { role, activeVenture, appOwner } = session;
  if (role !== "vendor" && role !== "owner") {
    redirect("/vendor");
  }

  const businessKey = searchParams.business || "jade_haven";
  const desk = searchParams.desk === "jade" ? "jade" : "pampered_soul";
  if (!appOwner && activeVenture !== (desk === "jade" ? "diaz_ventures" : "pampered_soul")) redirect("/vendor");
  const event = await getEventBySlug(params.slug, desk);
  if (session.staffId && role === "vendor" && !event?.vendors.some((vendor) => vendor.businessKey === businessKey)) {
    notFound();
  }
  if (!event) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-6">
        <p className="text-sm text-stone-700">That event could not be found.</p>
        <Link href="/vendor" className="mt-3 inline-block text-sm underline underline-offset-4">
          Back to vendor desk
        </Link>
      </div>
    );
  }

  let guests: Awaited<ReturnType<typeof vendorGuestView>> = [];
  let loadError: string | null = null;
  try {
    const access = await vendorEventAccess(session, desk, businessKey);
    guests = await vendorGuestView(event.id, access.businessKey, access);
  } catch (error) {
    if (session.staffId && role === "vendor") notFound();
    loadError = error instanceof Error ? error.message : "Could not load the guest list.";
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-stone-600">
          <Link href="/vendor" className="underline underline-offset-4">
            Vendor desk
          </Link>{" "}
          · {event.vendors.find((vendor) => vendor.businessKey === businessKey)?.displayName ?? businessNameFromKey(businessKey)}
        </p>
        <h1 className="mt-1 font-display text-4xl text-stone-950">{event.title}</h1>
        <p className="mt-2 text-sm text-stone-600">
          See who is attending. Email is shown only for guests who opted into your marketing.
        </p>
      </div>

      {loadError ? (
        <p role="alert" className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-700">
          {loadError}
        </p>
      ) : guests.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-stone-200 bg-white/80 p-6 text-sm text-stone-600">
          No guests at this event yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {guests.map((guest) => (
            <li key={guest.registrationId} className="rounded-2xl border border-stone-900/10 bg-white/90 p-4 text-sm">
              <p className="font-medium text-stone-950">{guest.guestName}</p>
              <p className="text-stone-600">
                Party of {guest.partySize} · {guest.checkedInAt ? "Checked in" : "Not checked in"}
                {guest.marketingOptIn ? " · Marketing opt-in" : " · No marketing consent"}
              </p>
              {guest.marketingOptIn ? (
                <p className="mt-1 text-stone-700">
                  {[guest.email, guest.phone].filter(Boolean).join(" · ") || "Channels unavailable"}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
