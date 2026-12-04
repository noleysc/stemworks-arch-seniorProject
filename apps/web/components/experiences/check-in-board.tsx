/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TicketScanner } from "@/components/experiences/ticket-scanner";
import { TicketRefund } from "@/components/experiences/ticket-refund";
import { registrationStatusLabel } from "@/lib/experiences/catalog";
import { guestListToCsv, type GuestRegistration } from "@/lib/experiences/guest-list";
import { occupiedStatuses } from "@/lib/experiences/ticket-availability";
import { eventApi, type EventDesk } from "@/lib/experiences/event-desks";
import { requestErrorMessage, requestJson } from "@/lib/http";

const selectClass = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function CheckInBoard({ eventSlug, registrations, tiers, canExport, desk }: {
  eventSlug: string;
  registrations: GuestRegistration[];
  tiers: { id: string; label: string }[];
  canExport: boolean;
  desk: EventDesk;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [tier, setTier] = useState("");
  const [checkInStatus, setCheckInStatus] = useState("");
  const query = search.trim().toLowerCase();
  const visible = registrations.filter((row) => {
    if (query && ![row.guest.fullName, row.guest.email].some((value) => value.toLowerCase().includes(query))) return false;
    if (tier && tier !== (row.tierId ?? "unassigned")) return false;
    if (!checkInStatus) return true;
    if (row.status === "attended" || row.status === "cancelled") return row.status === checkInStatus;
    return checkInStatus === "not_checked_in";
  });

  function downloadCsv() {
    const url = URL.createObjectURL(new Blob(["\uFEFF", guestListToCsv(visible)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${eventSlug}-guests.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function updateGuest(id: string, action: "check-in" | "approve" | "decline") {
    setPendingId(id);
    setError(null);
    try {
      const review = action !== "check-in";
      await requestJson(eventApi(`registrations/${id}/${review ? "review" : "check-in"}`, desk), {
        method: "POST",
        ...(review ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) } : {}),
      }, "We couldn’t update this registration. Please try again.");
      router.refresh();
    } catch (err) {
      setError(requestErrorMessage(err, "We couldn’t update this registration. Please try again."));
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="space-y-3">
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      {registrations.length === 0 ? (
        <p className="text-sm text-slate-600">No guests yet. Share the public RSVP link.</p>
      ) : (
        <>
          <TicketScanner slug={eventSlug} desk={desk} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_auto] lg:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="guest-search">Search guests</Label>
              <Input id="guest-search" type="search" placeholder="Name or email" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="guest-tier">Ticket type</Label>
              <select id="guest-tier" className={selectClass} value={tier} onChange={(event) => setTier(event.target.value)}>
                <option value="">All ticket types</option>
                {tiers.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                {registrations.some((row) => !row.tierId) ? <option value="unassigned">No ticket type</option> : null}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="guest-check-in">Check-in status</Label>
              <select id="guest-check-in" className={selectClass} value={checkInStatus} onChange={(event) => setCheckInStatus(event.target.value)}>
                <option value="">All statuses</option>
                <option value="attended">Checked in</option>
                <option value="not_checked_in">Not checked in</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            {canExport ? (
              <Button type="button" variant="outline" disabled={!visible.length} onClick={downloadCsv}>
                Export guest CSV
              </Button>
            ) : null}
          </div>
          <p role="status" className="text-sm text-slate-600">{visible.length} of {registrations.length} registrations</p>
        </>
      )}
      {registrations.length > 0 && (visible.length === 0 ? (
        <p className="text-sm text-slate-600">No guests match. Try a different search or filter.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-3xl border border-slate-900/10 bg-white/90">
          {visible.map((row) => {
            const opted = row.consents.filter((consent) => consent.granted).map((consent) => consent.displayName);
            return (
              <li key={row.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{row.guest.fullName}</p>
                  <p className="text-sm text-slate-600">
                    {row.guest.email} · {row.tierLabel ?? "ticket"} × {row.ticketQuantity} ·{" "}
                    {registrationStatusLabel(row.status)}
                    {row.confirmationCode ? ` · ${row.confirmationCode}` : ""}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Marketing consent: {opted.length > 0 ? opted.join(", ") : "none"}
                  </p>
                  {row.answers.length ? (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer">Registration answers</summary>
                      <dl className="mt-2 space-y-2">
                        {row.answers.map(({ id, label, answer }) => <div key={id}><dt className="font-medium">{label}</dt><dd className="break-words">{answer}</dd></div>)}
                      </dl>
                    </details>
                  ) : null}
                  {canExport && row.amountPaidCents > row.refundedCents ? (
                    <TicketRefund desk={desk} registrationId={row.id} remainingCents={row.amountPaidCents - row.refundedCents} pendingCents={row.pendingRefundCents} />
                  ) : null}
                </div>
                {row.status === "attended" ? (
                  <span className="text-sm text-slate-500">Checked in</span>
                ) : canExport && ["pending", "waitlisted", "approving", "declining"].includes(row.status) ? (
                  <div className="flex gap-2">
                    {row.status !== "declining" ? <Button disabled={pendingId !== null} onClick={() => updateGuest(row.id, "approve")}>Approve</Button> : null}
                    {row.status !== "approving" ? <Button variant="outline" disabled={pendingId !== null} onClick={() => updateGuest(row.id, "decline")}>Decline</Button> : null}
                  </div>
                ) : occupiedStatuses.includes(row.status) ? (
                  <button
                    type="button"
                    disabled={pendingId === row.id}
                    onClick={() => updateGuest(row.id, "check-in")}
                    className="rounded-full bg-slate-950 px-4 py-2 text-sm text-[#eef2f6] disabled:opacity-60"
                  >
                    {pendingId === row.id ? "Saving…" : "Check in"}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}
