/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { getDemoSession } from "@/lib/auth/session";
import type { VentureKey } from "@/lib/auth/ventures";
import { formatEventWhen } from "@/lib/dates";
import { businessNameFromKey } from "@/lib/experiences/catalog";
import { listCrmContacts } from "@/lib/experiences/crm";
import { listExperienceEvents } from "@/lib/experiences/events";
import { configuredMessagingVendor, liveMessagingAuthRequired, messagingIdentity } from "@/lib/experiences/messaging-auth";
import { EVENT_DESKS, messagingPage } from "@/lib/experiences/event-desks";
import { vendorProfile } from "@/lib/auth/vendor-profiles";
import { VendorProfileForm } from "@/components/vendor-profile-form";

const DEMO_VENDOR_KEY: Record<VentureKey, string> = {
  pampered_soul: "jade_haven",
  luminary: "coastal_av",
  diaz_ventures: "wax_wick",
};

export async function VendorHome() {
  const session = getDemoSession();
  const venture = session.activeVenture;
  const desk = venture === "diaz_ventures" ? "jade" : "pampered_soul";
  const config = EVENT_DESKS[desk];
  const identity = venture !== "luminary" && liveMessagingAuthRequired(desk) ? await messagingIdentity(desk) : null;
  const managed = Boolean(session.staffId && session.role === "vendor");
  const legacy = session.staffId && venture !== "luminary" ? configuredMessagingVendor(session.staffId, desk) : null;
  const profile = managed ? await vendorProfile(session) : null;
  const profileForm = managed ? <VendorProfileForm profile={profile && { name: profile.name, services: profile.services }} /> : null;
  const businessKey = profile?.businessKey ?? legacy?.businessKey ?? identity?.vendor?.businessKey ?? DEMO_VENDOR_KEY[venture];
  const { persona, ventureName } = {
    persona: session.definition.persona,
    ventureName: session.definition.ventureName,
  };

  if (venture === "luminary") {
    return (
      <div className="space-y-6">
        <div className="max-w-2xl">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">
            Vendor · {ventureName}
          </p>
          <h1 className="mt-1 font-display text-4xl text-stone-950">{persona}</h1>
        </div>
        {profileForm ?? <div className="rounded-2xl border border-stone-900/10 bg-white/90 p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Demo partner</p>
          <p className="mt-2 font-display text-3xl text-stone-950">{businessNameFromKey(businessKey)}</p>
          <p className="mt-2 text-sm text-stone-600">
            Outlet and AV partners attach to Luminary events when that feed is wired.
          </p>
        </div>}
      </div>
    );
  }

  if (managed && !profile && !legacy) return profileForm;
  if (!managed && liveMessagingAuthRequired(desk) && !identity?.vendor && !identity?.operator) return (
    <p className="text-sm">Use your vendor account to <Link className="underline" href={messagingPage(desk)}>sign in to Messaging</Link> and view your business.</p>
  );

  const showContacts = !managed || (identity?.email === session.staffEmail && identity?.vendor?.businessKey === businessKey);
  const [events, contacts] = await Promise.all([
    listExperienceEvents(desk),
    showContacts ? listCrmContacts(businessKey, desk) : [],
  ]);

  const participating = events
    .map((event) => {
      const vendor = event.vendors.find((item) => item.businessKey === businessKey);
      return vendor ? { event, vendor } : null;
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Vendor · {ventureName}</p>
        <h1 className="mt-1 font-display text-4xl text-stone-950">{persona}</h1>
        <p className="mt-2 text-sm leading-6 text-stone-600">
          Participating-business view for {config.name} events and marketing subscribers.
        </p>
      </div>

      {profileForm}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-stone-900/10 bg-white/90 p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Events</p>
          <p className="mt-2 font-display text-4xl">{participating.length}</p>
        </div>
        {showContacts && <div className="rounded-2xl border border-stone-900/10 bg-white/90 p-5">
          <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Marketing consents</p>
          <p className="mt-2 font-display text-4xl">{contacts.length}</p>
        </div>}
      </div>

      <section className="rounded-2xl border border-stone-900/10 bg-white/90 p-5">
        <h2 className="font-display text-2xl">Your events</h2>
        {participating.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">
            No events have added your business as a vendor yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-4">
            {participating.map(({ event, vendor }) => (
              <li key={event.id} className="flex flex-wrap items-end justify-between gap-3 border-b border-stone-100 pb-3">
                <div>
                  <p className="font-medium text-stone-950">{event.title}</p>
                  <p className="text-sm text-stone-600">
                    {formatEventWhen(event.startsOn, event.startsAtLabel)} · {vendor.roleLabel} · {event.statusLabel}
                  </p>
                </div>
                <Link
                   href={`/vendor/events/${event.slug}?business=${encodeURIComponent(businessKey)}${desk === "jade" ? "&desk=jade" : ""}`}
                  className="rounded-full bg-stone-950 px-3 py-1.5 text-sm text-white"
                >
                  Guest list
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {showContacts && <section className="rounded-2xl border border-stone-900/10 bg-white/90 p-5">
        <h2 className="font-display text-2xl">Opted-in contacts</h2>
        {contacts.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">No marketing consents for this business yet.</p>
        ) : (
          <ul className="mt-4 space-y-3 text-sm">
            {contacts.map((contact) => (
              <li key={contact.id} className="border-b border-stone-100 pb-2">
                <p className="font-medium text-stone-950">{contact.fullName}</p>
                <p className="text-stone-600">
                  {identity && contact.email ? `${contact.email} · ` : ""}
                  {contact.followUpLabel}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>}
    </div>
  );
}
