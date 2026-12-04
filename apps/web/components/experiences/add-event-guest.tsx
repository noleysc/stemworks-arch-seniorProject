"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { eventApi, type EventDesk } from "@/lib/experiences/event-desks";
import { requestErrorMessage, requestJson } from "@/lib/http";

export function AddEventGuest({ slug, desk, tiers }: {
  slug: string; desk: EventDesk; tiers: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const fallback = "We couldn’t add that guest.";
    setPending(true);
    setNotice("");
    setError("");
    try {
      const result = await requestJson<{ confirmationCode: string }>(eventApi(`events/${slug}/guests`, desk), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields),
      }, fallback);
      form.reset();
      setNotice(`Guest added. Confirmation code: ${result.confirmationCode}`);
      router.refresh();
    } catch (failure) {
      setError(requestErrorMessage(failure, fallback));
    } finally {
      setPending(false);
    }
  }
  return (
    <details className="space-y-3 rounded-2xl border border-slate-900/10 bg-white/80 p-4">
      <summary className="cursor-pointer font-medium">Add a complimentary guest</summary>
      <form onSubmit={add}>
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
          <label className="grid gap-1 text-sm">Guest name <Input name="fullName" maxLength={160} required /></label>
          <label className="grid gap-1 text-sm">Guest email <Input name="email" type="email" maxLength={200} required /></label>
          <label className="grid gap-1 text-sm">Ticket
            <select name="tierId" required className="h-9 rounded-md border border-input bg-white px-3">
              {tiers.map((tier) => <option key={tier.id} value={tier.id}>{tier.label}</option>)}
            </select>
          </label>
          <Button type="submit" disabled={tiers.length === 0}>{pending ? "Adding…" : "Add guest"}</Button>
        </fieldset>
      </form>
      {notice ? <p role="status" className="text-sm text-green-800">{notice}</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    </details>
  );
}
