/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { RegistrationQuestionsEditor } from "@/components/experiences/registration-questions-editor";
import { TicketControls, type TicketControlsValue } from "@/components/experiences/ticket-controls";
import { EventPageSettings } from "@/components/experiences/event-page-settings";
import { EVENT_TIME_ZONE } from "@/lib/experiences/event-time";
import { DEFAULT_EVENT_DESK, EVENT_DESKS, eventApi, type EventDesk } from "@/lib/experiences/event-desks";
import type { RegistrationQuestion } from "@/lib/experiences/registration-questions";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";

import { SpaMenuPicker } from "@/components/experiences/spa-menu-picker";
import { TimePicker } from "@/components/experiences/time-picker";
import { requestErrorMessage, requestJson } from "@/lib/http";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_EVENT_LOCATION, DEFAULT_HOST_NAME } from "@/lib/experiences/catalog";
import { formatDuration, formatMenuPrice, THROUGHOUT_LABEL, type SpaService } from "@/lib/experiences/spa-menu";

type DraftItem = {
  localId: string;
  serviceKey?: string;
  startsAtLabel: string;
  title: string;
  detail: string;
  placeLabel?: string;
  emoji?: string;
  durationMinutes?: number | null;
  menuPriceCents?: number | null;
};

type DraftTier = TicketControlsValue & {
  localId: string;
  label: string;
  description: string;
  price: string;
  quantityAvailable: string;
};

type DraftVendor = {
  localId: string;
  displayName: string;
  roleLabel: string;
};

let seq = 0;
function nid(prefix: string) {
  seq += 1;
  return `${prefix}-${seq}`;
}

export function PlannerForm({ defaultHostName = DEFAULT_HOST_NAME, desk = DEFAULT_EVENT_DESK }: { defaultHostName?: string; desk?: EventDesk }) {
  const router = useRouter();
  const config = EVENT_DESKS[desk];
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [customTime, setCustomTime] = useState("");
  const [itinerary, setItinerary] = useState<DraftItem[]>([]);
  const [tiers, setTiers] = useState<DraftTier[]>([
    {
      localId: nid("tier"),
      label: "General admission",
      description: config.spa ? "Evening access" : "",
      price: config.spa ? "65" : "0",
      quantityAvailable: "40",
    },
  ]);
  const [vendors, setVendors] = useState<DraftVendor[]>([]);
  const [registrationQuestions, setRegistrationQuestions] = useState<RegistrationQuestion[]>([]);
  const [guestPage, setGuestPage] = useState({
    timeZone: EVENT_TIME_ZONE, coverImageUrl: "", eventVisibility: "unlisted", confirmationMessage: "", pageTheme: "", publicSlug: "",
  });

  const selectedKeys = useMemo(
    () => itinerary.map((item) => item.serviceKey).filter((key): key is string => Boolean(key)),
    [itinerary],
  );

  function addService(service: SpaService) {
    setItinerary((current) => {
      if (current.some((item) => item.serviceKey === service.key)) return current;
      return [
        ...current,
        {
          localId: nid("svc"),
          serviceKey: service.key,
          startsAtLabel: THROUGHOUT_LABEL,
          title: service.title,
          detail: service.detail,
          placeLabel: service.placeLabel,
          emoji: service.emoji,
          durationMinutes: service.durationMinutes,
          menuPriceCents: service.menuPriceCents,
        },
      ];
    });
  }

  function addCustomMoment() {
    const title = customTitle.trim();
    if (!title) return;
    setItinerary((current) => [
      ...current,
      {
        localId: nid("moment"),
        startsAtLabel: customTime.trim() || THROUGHOUT_LABEL,
        title,
        detail: "",
      },
    ]);
    setCustomTitle("");
    setCustomTime("");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const payload = await requestJson<{ event: { slug: string } }>(eventApi("events", desk), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.get("title"),
          summary: form.get("summary"),
          location: form.get("location"),
          startsOn: form.get("startsOn"),
          startsAtLabel: form.get("startsAtLabel"),
          endsOn: form.get("endsOn"),
          endTime: form.get("endTime"),
          capacity: form.get("capacity"),
          hostDisplayName: form.get("hostDisplayName"),
          registrationQuestions,
          ...guestPage,
          waitlistEnabled: form.get("waitlistEnabled") === "on",
          publish: form.get("publish") === "on",
          itinerary: itinerary.map((item) => ({
            serviceKey: item.serviceKey ?? "",
            startsAtLabel: item.startsAtLabel,
            title: item.title,
            detail: item.detail,
            placeLabel: item.placeLabel ?? "",
            emoji: item.emoji ?? "",
          })),
          tiers: tiers.map((tier) => ({
            label: tier.label,
            description: tier.description,
            price: tier.price,
            quantityAvailable: tier.quantityAvailable,
            salesStart: tier.salesStart ?? undefined,
            salesEnd: tier.salesEnd ?? undefined,
            requiresApproval: tier.requiresApproval,
            unlockCode: tier.unlockCode ?? undefined,
          })),
          vendors: vendors
            .filter((vendor) => vendor.displayName.trim())
            .map((vendor) => ({
              displayName: vendor.displayName,
              roleLabel: vendor.roleLabel,
            })),
        }),
      }, "We couldn’t save your event. Please try again.");
      router.push(`${config.base}/${payload.event.slug}`);
      router.refresh();
    } catch (err) {
      setError(requestErrorMessage(err, "We couldn’t save your event. Please try again."));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      <div className="space-y-6">
        <section className="space-y-4 rounded-3xl border border-slate-900/10 bg-white/80 p-5">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-slate-500">Ticketed event</p>
            <h2 className="mt-1 font-display text-2xl">Event details</h2>
          </div>
          <Field label="Event title" htmlFor="title">
            <Input id="title" name="title" required maxLength={160} placeholder="Holiday spa evening" />
          </Field>
          <Field label="What should guests know?" htmlFor="summary">
            <Textarea
              id="summary"
              name="summary"
              required
              maxLength={800}
              placeholder="A ticketed evening at The Pampered Soul."
            />
          </Field>
          <p className="text-xs text-slate-600">Use Markdown for links, bold text, and lists.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date" htmlFor="startsOn">
              <Input id="startsOn" name="startsOn" type="date" required />
            </Field>
            <TimePicker id="startsAtLabel" name="startsAtLabel" disabled={pending} />
            <p className="text-sm text-slate-600">Event times use {guestPage.timeZone}.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="End date (optional)" htmlFor="endsOn"><Input id="endsOn" name="endsOn" type="date" /></Field>
            <Field label="End time (optional)" htmlFor="endTime"><Input id="endTime" name="endTime" type="time" /></Field>
          </div>
          <Field label="Location" htmlFor="location">
            <Input id="location" name="location" required defaultValue={config.spa ? DEFAULT_EVENT_LOCATION : ""} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Capacity" htmlFor="capacity">
              <Input id="capacity" name="capacity" type="number" min={1} max={5000} defaultValue={24} required />
            </Field>
            <Field label="Host name" htmlFor="hostDisplayName">
              <Input id="hostDisplayName" name="hostDisplayName" defaultValue={defaultHostName} required />
            </Field>
          </div>
        </section>

        <section className="space-y-4 rounded-3xl border border-slate-900/10 bg-white/80 p-5">
          <div>
            <h2 className="font-display text-2xl">Ticket types</h2>
            <p className="mt-1 text-sm text-slate-600">
              At least one ticket type is required to publish.
            </p>
          </div>
          <ul className="space-y-3">
            {tiers.map((tier, index) => (
              <li key={tier.localId} className="grid gap-3 rounded-2xl border border-slate-900/10 bg-[#eef2f6] p-3 sm:grid-cols-2">
                <Input
                  value={tier.label}
                  onChange={(event) =>
                    setTiers((current) =>
                      current.map((row) => (row.localId === tier.localId ? { ...row, label: event.target.value } : row)),
                    )
                  }
                  placeholder="Ticket Name"
                />
                <Input
                  value={tier.price}
                  onChange={(event) =>
                    setTiers((current) =>
                      current.map((row) => (row.localId === tier.localId ? { ...row, price: event.target.value } : row)),
                    )
                  }
                  placeholder="Price"
                />
                <Input
                  value={tier.description}
                  onChange={(event) =>
                    setTiers((current) =>
                      current.map((row) =>
                        row.localId === tier.localId ? { ...row, description: event.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Ticket Description"
                />
                <Input
                  value={tier.quantityAvailable}
                  onChange={(event) =>
                    setTiers((current) =>
                      current.map((row) =>
                        row.localId === tier.localId ? { ...row, quantityAvailable: event.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Total Tickets Available"
                />
                <TicketControls ticket={tier} onChange={(patch) => setTiers((current) =>
                  current.map((row) => row.localId === tier.localId ? { ...row, ...patch } : row),
                )} />
                {tiers.length > 1 ? (
                  <button
                    type="button"
                    className="text-left text-sm text-slate-600 underline"
                    onClick={() => setTiers((current) => current.filter((row) => row.localId !== tier.localId))}
                  >
                    Remove {index === 0 ? "this ticket" : tier.label || "ticket"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setTiers((current) => [
                ...current,
                { localId: nid("tier"), label: "VIP", description: "", price: "125", quantityAvailable: "8" },
              ])
            }
          >
            Add ticket type
          </Button>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="waitlistEnabled" /> Enable a waitlist</label>
        </section>

        <section className="space-y-4 rounded-3xl border border-slate-900/10 bg-white/80 p-5">
          <div>
            <h2 className="font-display text-2xl">Other businesses</h2>
            <p className="mt-1 text-sm text-slate-600">
              Optional. Each name becomes a marketing-consent checkbox. The Pampered Soul is already the host.
            </p>
          </div>
          <ul className="space-y-3">
            {vendors.map((vendor) => (
              <li key={vendor.localId} className="grid gap-3 sm:grid-cols-2">
                <Input
                  value={vendor.displayName}
                  onChange={(event) =>
                    setVendors((current) =>
                      current.map((row) =>
                        row.localId === vendor.localId ? { ...row, displayName: event.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Business name"
                />
                <Input
                  value={vendor.roleLabel}
                  onChange={(event) =>
                    setVendors((current) =>
                      current.map((row) =>
                        row.localId === vendor.localId ? { ...row, roleLabel: event.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Role, e.g. Florals"
                />
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setVendors((current) => [...current, { localId: nid("vendor"), displayName: "", roleLabel: "Vendor" }])
            }
          >
            Add a business
          </Button>
        </section>
      </div>

      <div className="space-y-6">
        <section className="space-y-4 rounded-3xl border border-slate-900/10 bg-white/80 p-5">
          <div>
            <h2 className="font-display text-2xl">On this event</h2>
          </div>
          {itinerary.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-900/15 px-4 py-6 text-sm text-slate-600">
              No treatments yet. Add from the menu below, or type a custom moment such as welcome or toast.
            </p>
          ) : (
            <ol className="space-y-3">
              {itinerary.map((item) => (
                <li key={item.localId} className="rounded-2xl border border-slate-900/10 bg-[#eef2f6] p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">
                        {item.emoji ? `${item.emoji} ` : ""}
                        {item.title}
                      </p>
                      <p className="text-sm text-slate-600">
                        {[
                          formatDuration(item.durationMinutes ?? null),
                          item.serviceKey ? formatMenuPrice(item.menuPriceCents ?? null) : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="text-sm text-slate-600 underline"
                      onClick={() => setItinerary((current) => current.filter((row) => row.localId !== item.localId))}
                    >
                      Remove
                    </button>
                  </div>
                  <Label className="mt-3 block text-xs uppercase tracking-[0.16em] text-slate-600" htmlFor={`${item.localId}-time`}>
                    Time for this item
                  </Label>
                  <Input
                    id={`${item.localId}-time`}
                    className="mt-1"
                    value={item.startsAtLabel}
                    onChange={(event) =>
                      setItinerary((current) =>
                        current.map((row) =>
                          row.localId === item.localId ? { ...row, startsAtLabel: event.target.value } : row,
                        ),
                      )
                    }
                    placeholder={THROUGHOUT_LABEL}
                  />
                </li>
              ))}
            </ol>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem_auto]">
            <Input
              value={customTitle}
              onChange={(event) => setCustomTitle(event.target.value)}
              placeholder="Custom moment, e.g. Welcome tea"
            />
            <Input value={customTime} onChange={(event) => setCustomTime(event.target.value)} placeholder="5:00 PM" />
            <Button type="button" variant="outline" onClick={addCustomMoment}>
              Add moment
            </Button>
          </div>
        </section>

        <RegistrationQuestionsEditor questions={registrationQuestions} onChange={setRegistrationQuestions} disabled={pending} />
        <EventPageSettings value={guestPage} onChange={setGuestPage} disabled={pending} />
        {config.spa ? <section className="rounded-3xl border border-slate-900/10 bg-white/80 p-5">
          <h2 className="mb-4 font-display text-2xl">Spa menu</h2>
          <SpaMenuPicker selectedKeys={selectedKeys} onAdd={addService} disabled={pending} />
        </section> : null}

        <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-slate-900/10 bg-white/80 p-5">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="publish" className="h-4 w-4" defaultChecked />
            Publish guest checkout now
          </label>
          <Button type="submit" disabled={pending}>
            {pending ? "Creating…" : "Create event"}
          </Button>
          {error ? <p role="alert" className="w-full text-sm text-red-700">{error}</p> : null}
        </div>
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}
