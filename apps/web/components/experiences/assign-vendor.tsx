"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EventDesk } from "@/lib/experiences/event-desks";

export function AssignVendor({ desk, slug, options, assigned }: {
  desk: EventDesk;
  slug: string;
  options: { memberId: string; name: string; services: string }[];
  assigned: { displayName: string; roleLabel: string; businessKey: string }[];
}) {
  const router = useRouter();
  const [memberId, setMemberId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const selection = options.find((vendor) => vendor.memberId === memberId);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    setError(false);
    try {
      const response = await fetch(`/api/experiences/events/${encodeURIComponent(slug)}/vendors?desk=${desk}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, roleLabel: values.get("roleLabel") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setMemberId("");
      form.reset();
      setMessage("Vendor assigned to the event.");
      router.refresh();
    } catch (failure) {
      setError(true);
      setMessage(failure instanceof Error ? failure.message : "Could not assign this vendor.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-2xl border bg-white p-5">
      <h2 className="font-display text-2xl">Event vendors</h2>
      {assigned.length > 0 && <ul className="text-sm">
        {assigned.map((vendor) => <li key={vendor.businessKey}>{vendor.displayName} · {vendor.roleLabel}</li>)}
      </ul>}
      {options.length ? (
        <form onSubmit={assign} className="space-y-3">
          <label className="block space-y-1 text-sm">Vendor business
            <select required value={memberId} onChange={(event) => setMemberId(event.target.value)} disabled={busy}
              className="block w-full rounded-md border bg-white p-2">
              <option value="">Choose an onboarded vendor</option>
              {options.map((vendor) => <option key={vendor.memberId} value={vendor.memberId}>{vendor.name}</option>)}
            </select>
          </label>
          {selection && <p className="whitespace-pre-wrap text-sm text-stone-600">{selection.services}</p>}
          <label className="block space-y-1 text-sm">Event role (optional)
            <Input name="roleLabel" maxLength={80} disabled={busy} placeholder="Vendor" />
          </label>
          <Button type="submit" disabled={busy || !memberId}>Assign vendor</Button>
        </form>
      ) : <p className="text-sm text-stone-600">No additional vendor profiles are ready to assign.</p>}
      {message && <p role={error ? "alert" : "status"} className={error ? "text-sm text-red-700" : "text-sm"}>{message}</p>}
    </section>
  );
}
