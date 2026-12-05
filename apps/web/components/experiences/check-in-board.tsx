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

export function CheckInBoard({ eventSlug, registrations, tiers, canExport, checkInEnabled, desk }: {
  eventSlug: string;
  registrations: GuestRegistration[];
  tiers: { id: string; label: string }[];
  canExport: boolean;
  checkInEnabled: boolean;
  desk: EventDesk;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [tier, setTier] = useState("");
  const [checkInStatus, setCheckInStatus] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkPending, setBulkPending] = useState(false);
  const query = search.trim().toLowerCase();
  const visible = registrations.filter((row) => {
    if (query && ![row.guest.fullName, row.guest.email].some((value) => value.toLowerCase().includes(query))) return false;
    if (tier && !row.tierIds.includes(tier) && !(tier === "unassigned" && row.tierIds.length === 0)) return false;
    if (!checkInStatus) return true;
    if (checkInStatus === "not_checked_in") return occupiedStatuses.includes(row.status) && row.status !== "attended";
    return row.status === checkInStatus;
  });
  const selectedRows = visible.filter(({ id, status }) => selected.includes(id) && ["pending", "waitlisted"].includes(status));

  async function reviewGuests(action: "approve" | "decline") {
    if (!selectedRows.length || bulkPending) return;
    setBulkPending(true);
    setError(null);
    const failures: string[] = [];
    try {
      for (const row of selectedRows) {
        try {
          await requestJson(eventApi(`registrations/${row.id}/review`, desk), {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
          }, "Unable to update this registration.");
          setSelected((ids) => ids.filter((id) => id !== row.id));
        } catch (failure) {
          failures.push(`${row.guest.fullName}: ${requestErrorMessage(failure, "Unable to update this registration.")}`);
        }
      }
      setError(failures.length ? failures.join(" ") : null);
      router.refresh();
    } finally {
      setBulkPending(false);
    }
  }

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
          {checkInEnabled ? <TicketScanner slug={eventSlug} desk={desk} /> : null}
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
                <option value="pending">Pending approval</option>
                <option value="waitlisted">Waitlisted</option>
                <option value="declined">Declined</option>
              </select>
            </div>
            {canExport ? (
              <Button type="button" variant="outline" disabled={!visible.length} onClick={downloadCsv}>
                Export guest CSV
              </Button>
            ) : null}
          </div>
          {selectedRows.length ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-white/80 p-3">
              <span className="mr-2 text-sm">{selectedRows.length} selected</span>
              {checkInEnabled ? <Button disabled={bulkPending || pendingId !== null} onClick={() => reviewGuests("approve")}>Approve selected</Button> : null}
              <Button variant="outline" disabled={bulkPending || pendingId !== null} onClick={() => reviewGuests("decline")}>Decline selected</Button>
            </div>
          ) : null}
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
                  {canExport && ["pending", "waitlisted"].includes(row.status) ? (
                    <label className="mt-1 inline-flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={selected.includes(row.id)} disabled={bulkPending}
                        onChange={(event) => setSelected((ids) => event.target.checked ? [...ids, row.id] : ids.filter((id) => id !== row.id))} />
                      Select for review
                    </label>
                  ) : null}
                  <p className="text-sm text-slate-600">
                    {row.guest.email} · {row.mixedTickets ? row.tierLabel : `${row.tierLabel ?? "ticket"} × ${row.ticketQuantity}`} ·{" "}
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
                  {checkInEnabled && row.status !== "declining" ? <Button disabled={bulkPending || pendingId !== null} onClick={() => updateGuest(row.id, "approve")}>Approve</Button> : null}
                    {row.status !== "approving" ? <Button variant="outline" disabled={bulkPending || pendingId !== null} onClick={() => updateGuest(row.id, "decline")}>Decline</Button> : null}
                  </div>
                ) : checkInEnabled && occupiedStatuses.includes(row.status) ? (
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
