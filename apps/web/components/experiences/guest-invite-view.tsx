/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { RsvpForm } from "@/components/experiences/rsvp-form";
import Image from "next/image";
import Markdown from "react-markdown";
import { SpaBrandMark, SpaGuestTheme } from "@/components/experiences/spa-guest-theme";
import { formatEventWhen, formatTimeZone } from "@/lib/dates";
import { isSurfaceStyle, type SpaAppearance } from "@/lib/experiences/appearance-theme";
import { formatTicketPrice, ticketPriceSummary } from "@/lib/experiences/catalog";
import type { ExperienceEventRecord, GuestWallEntry } from "@/lib/experiences/events";
import { formatDuration, formatMenuPrice, THROUGHOUT_LABEL } from "@/lib/experiences/spa-menu";
import { emailConfig, smsConfig } from "@/lib/experiences/messaging-config";
import { eventStripeKey, eventStripePublishableKey } from "@/lib/experiences/event-scope";
import { requireStripeForHostedCharges } from "@/lib/runtime-env";
import { saleStatus } from "@/lib/experiences/ticket-availability";
import { EVENT_TIME_ZONE } from "@/lib/experiences/event-time";

type GuestInviteViewProps = {
  event: ExperienceEventRecord;
  wall: GuestWallEntry[];
  appearance: SpaAppearance;
  /** Owner draft preview disables checkout and shows a banner. */
  preview?: boolean;
  contact?: import("@/lib/customer").CustomerContact;
  simulate?: boolean;
  referralSource?: string;
  unlockCode?: string;
  showUnlock?: boolean;
  invalidUnlock?: boolean;
};

/** Shared Partiful-style guest invite surface used by `/e/{slug}` and owner preview. */
export function GuestInviteView({
  event, wall, appearance, preview = false, referralSource, unlockCode, showUnlock, invalidUnlock, contact, simulate,
}: GuestInviteViewProps) {
  const stripeSecretConfigured = Boolean(eventStripeKey(event.desk));
  const stripePublishableKey = eventStripePublishableKey(event.desk);
  const paymentMode = stripeSecretConfigured && stripePublishableKey
    ? "stripe" : !stripeSecretConfigured && !requireStripeForHostedCharges() ? "demo" : "unavailable";
  const priceSummary = ticketPriceSummary(
    event.tiers.length > 0 ? event.tiers.map((tier) => tier.priceCents) : showUnlock ? [] : [event.ticketPriceCents],
  );
  const treatments = event.itinerary.filter((item) => item.serviceKey);
  const checkoutEnabled = !preview && (event.status === "open" || event.status === "full");
  const hostName = event.hostDisplayName || appearance.brandName;
  const theme = event.pageTheme && isSurfaceStyle(event.pageTheme)
    ? { ...appearance, inviteSurface: event.pageTheme } : appearance;

  return (
    <SpaGuestTheme
      appearance={theme}
      surface="invite"
      className={
        preview
          ? "relative overflow-hidden rounded-3xl border border-slate-900/10"
          : "relative min-h-screen overflow-hidden"
      }
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 20% 10%, var(--ps-wash-a), transparent 34%), radial-gradient(circle at 80% 0%, var(--ps-wash-b), transparent 30%), linear-gradient(160deg, var(--ps-bg) 0%, var(--ps-bg-mid) 55%, var(--ps-bg-end) 100%)`,
        }}
      />
      <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:pt-16">
        <section className="space-y-8" style={{ color: "var(--ps-fg)" }}>
          {preview ? (
            <div
              className="rounded-2xl px-4 py-3 text-sm"
              style={{
                border: "1px solid var(--ps-panel-border)",
                background: "var(--ps-wash-a)",
                color: "var(--ps-fg)",
              }}
            >
              Owner preview · guests cannot open this page until you publish
              {event.status === "draft" ? " (still a draft)." : "."}
            </div>
          ) : null}

          <div className="space-y-4">
            {event.coverImageUrl ? (
              <Image src={event.coverImageUrl} alt="" width={800} height={480} unoptimized className="max-h-96 w-full rounded-3xl object-cover" />
            ) : null}
            <SpaBrandMark appearance={appearance} label={`Hosted by ${hostName}`} />
            <h1
              className="max-w-xl text-5xl leading-[0.95] sm:text-7xl"
              style={{ fontFamily: "var(--ps-font-display)", color: "var(--ps-fg)" }}
            >
              {event.title}
            </h1>
            <div className="max-w-lg space-y-3 break-words text-base leading-7 [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6" style={{ color: "var(--ps-muted)" }}>
              <Markdown skipHtml disallowedElements={["img"]}>{event.summary}</Markdown>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-sm" style={{ color: "var(--ps-fg)" }}>
            <Meta>
              {formatEventWhen(event.startsOn, event.startsAtLabel)}
              {event.endsAtLabel ? ` – ${event.endsOn === event.startsOn ? event.endsAtLabel : formatEventWhen(event.endsOn, event.endsAtLabel)}` : ""}
              {event.startsAtLabel && event.timeZone ? ` (${formatTimeZone(event.timeZone)})` : ""}
            </Meta>
            <Meta>{event.location}</Meta>
              <Meta>{event.goingCount} going{event.tiers.length || !showUnlock ? ` · ${priceSummary}` : ""}</Meta>
          </div>

          {treatments.length > 0 ? (
            <Panel>
              <Eyebrow>Spa menu</Eyebrow>
              <h2 className="mt-1 text-2xl" style={{ fontFamily: "var(--ps-font-display)" }}>
                Treatments on this night
              </h2>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {treatments.map((item) => (
                  <li key={item.id} className="rounded-2xl px-4 py-3" style={innerCardStyle}>
                    <p className="font-medium" style={{ color: "var(--ps-fg)" }}>
                      {item.emoji && appearance.showServiceIcons ? `${item.emoji} ` : ""}
                      {item.title}
                    </p>
                    <p className="mt-1 text-sm" style={{ color: "var(--ps-muted)" }}>
                      {[
                        item.startsAtLabel !== THROUGHOUT_LABEL ? item.startsAtLabel : null,
                        formatDuration(item.durationMinutes),
                        formatMenuPrice(item.menuPriceCents),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {item.detail ? (
                      <p className="mt-2 text-sm leading-5" style={{ color: "var(--ps-muted)" }}>
                        {item.detail}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {event.itinerary.length > 0 ? (
            <Panel>
              <Eyebrow>Itinerary</Eyebrow>
              <h2 className="mt-1 text-2xl" style={{ fontFamily: "var(--ps-font-display)" }}>
                The night
              </h2>
              <ol className="mt-5 space-y-4">
                {event.itinerary.map((item) => (
                  <li key={item.id} className="grid grid-cols-[5.5rem_1fr] gap-3 text-sm">
                    <span className="pt-0.5" style={{ color: "var(--ps-muted)" }}>
                      {item.startsAtLabel}
                    </span>
                    <span>
                      <span className="font-medium" style={{ color: "var(--ps-fg)" }}>
                        {item.emoji && (appearance.showServiceIcons || !item.serviceKey) ? `${item.emoji} ` : ""}
                        {item.title}
                      </span>
                      {item.serviceKey ? (
                        <span className="block" style={{ color: "var(--ps-muted)" }}>
                          {[formatDuration(item.durationMinutes), formatMenuPrice(item.menuPriceCents)]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      ) : null}
                      {item.placeLabel ? (
                        <span className="block" style={{ color: "var(--ps-muted)" }}>
                          {item.placeLabel}
                        </span>
                      ) : null}
                      {item.detail ? (
                        <span className="mt-1 block" style={{ color: "var(--ps-muted)" }}>
                          {item.detail}
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}

          <Panel>
            <div className="flex items-end justify-between gap-3">
              <div>
                <Eyebrow>Who is going</Eyebrow>
                <h2 className="mt-1 text-2xl" style={{ fontFamily: "var(--ps-font-display)" }}>
                  The wall
                </h2>
              </div>
              <p className="text-sm" style={{ color: "var(--ps-muted)" }}>
                {event.goingCount} {event.goingCount === 1 ? "person" : "people"} going
              </p>
            </div>
            {wall.length === 0 ? (
              <p className="mt-4 text-sm leading-6" style={{ color: "var(--ps-muted)" }}>
                Be first on the wall. Grab a ticket and optionally share your first name.
              </p>
            ) : (
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {wall.map((guest, index) => (
                  <li key={`${guest.wallName}-${index}`} className="rounded-2xl px-4 py-3" style={innerCardStyle}>
                    <p className="font-medium" style={{ color: "var(--ps-fg)" }}>
                      {guest.wallName}
                    </p>
                    <p className="text-sm" style={{ color: "var(--ps-muted)" }}>
                      {guest.ticketQuantity} {guest.ticketQuantity === 1 ? "guest" : "guests"}
                    </p>
                    {guest.guestNote ? (
                      <p className="text-sm" style={{ color: "var(--ps-muted)" }}>
                        {guest.guestNote}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {event.vendors.length > 0 ? (
            <div>
              <Eyebrow>With</Eyebrow>
              <ul className="mt-3 flex flex-wrap gap-2 text-sm">
                {event.vendors.map((vendor) => (
                  <li
                    key={vendor.id}
                    className="rounded-full px-3 py-1"
                    style={{
                      border: "1px solid var(--ps-panel-border)",
                      color: "var(--ps-fg)",
                    }}
                  >
                    {vendor.displayName}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <div className="space-y-4">
          {checkoutEnabled && showUnlock ? (
            <form method="get" className="space-y-2 rounded-2xl bg-white p-4 text-sm text-slate-950">
              {referralSource && referralSource !== "direct" ? <input type="hidden" name="utm_source" value={referralSource} /> : null}
              <label className="flex flex-wrap items-center gap-2">
                Ticket access code
                <input name="unlock" maxLength={32} required className="rounded border px-2 py-1" />
              </label>
              <button className="underline">Unlock tickets</button>
              {invalidUnlock ? <p role="alert" className="text-red-700">That code didn’t unlock a ticket.</p> : null}
            </form>
          ) : null}
          {checkoutEnabled && event.tiers.some((tier) => tier.isActive) ? (
          <RsvpForm
            contact={contact}
            paymentMode={simulate ? "preview" : paymentMode}
            stripePublishableKey={stripePublishableKey}
            unlockCode={unlockCode}
            referralSource={referralSource}
            questions={event.registrationQuestions}
            smsRemindersEnabled={Boolean(emailConfig(event.desk) && smsConfig(event.desk))}
            eventRemaining={Math.max(0, event.capacity - event.ticketCount)}
            slug={event.slug}
            disclosureText={event.disclosureText}
            vendors={event.vendors.map((vendor) => ({
              businessKey: vendor.businessKey,
              displayName: vendor.displayName,
              roleLabel: vendor.roleLabel,
            }))}
            tiers={event.tiers.filter((tier) => tier.isActive).map((tier) => ({
              key: tier.key,
              label: tier.label,
              description: tier.description,
              priceCents: tier.priceCents,
              remaining: Math.min(tier.remaining, Math.max(0, event.capacity - event.ticketCount)),
              saleStatus: saleStatus(tier, event.timeZone ?? EVENT_TIME_ZONE),
              waitlist: event.waitlistEnabled,
              requiresApproval: tier.requiresApproval,
            }))}
          />
        ) : (
          <aside
            className="rounded-[1.75rem] p-6 backdrop-blur"
            style={{
              background: "var(--ps-panel)",
              border: "1px solid var(--ps-panel-border)",
              color: "var(--ps-fg)",
            }}
          >
            <Eyebrow>Tickets</Eyebrow>
            <h2 className="mt-1 text-3xl" style={{ fontFamily: "var(--ps-font-display)" }}>
              Checkout locked
            </h2>
            <p className="mt-3 text-sm leading-6" style={{ color: "var(--ps-muted)" }}>
              {preview
                ? "Publishing makes tickets available on the public event page."
                : "Tickets are not available for this event right now."}
            </p>
            <ul className="mt-5 space-y-3">
              {event.tiers.map((tier) => (
                <li key={tier.id} className="rounded-2xl px-4 py-3" style={innerCardStyle}>
                  <p className="font-medium" style={{ color: "var(--ps-fg)" }}>
                    {tier.label}
                  </p>
                  <p className="text-sm" style={{ color: "var(--ps-muted)" }}>
                    {formatTicketPrice(tier.priceCents)} · {tier.quantityAvailable} seats
                  </p>
                </li>
              ))}
            </ul>
          </aside>
         )}
        </div>
      </div>
    </SpaGuestTheme>
  );
}

const innerCardStyle = {
  background: "var(--ps-inset)",
  border: "1px solid var(--ps-panel-border)",
} as const;

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <section
      className="rounded-[1.75rem] p-5 backdrop-blur"
      style={{
        background: "var(--ps-panel)",
        border: "1px solid var(--ps-panel-border)",
      }}
    >
      {children}
    </section>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] uppercase tracking-[0.2em]" style={{ color: "var(--ps-accent-text)" }}>
      {children}
    </p>
  );
}

function Meta({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="rounded-full px-3 py-1.5"
      style={{
        border: "1px solid var(--ps-panel-border)",
        background: "var(--ps-panel)",
      }}
    >
      {children}
    </span>
  );
}
