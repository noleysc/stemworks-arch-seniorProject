"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { eventApi, type EventDesk } from "@/lib/experiences/event-desks";
import { requestErrorMessage, requestJson } from "@/lib/http";

export function EventMailForm({ desk, slug, tiers, enabled }: {
  desk: EventDesk; slug: string; tiers: { id: string; label: string }[]; enabled: boolean;
}) {
  const router = useRouter();
  const operation = useRef<string>();
  const [kind, setKind] = useState("announcement");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function queue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const sendAt = String(data.get("schedule") ?? "");
    operation.current ??= crypto.randomUUID();
    const fallback = "We couldn’t queue that event email.";
    setPending(true);
    setError("");
    setNotice("");
    try {
      const { queued } = await requestJson<{ queued: number }>(eventApi(`events/${slug}/mail`, desk), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: operation.current, kind, subject: data.get("subject"), body: data.get("body"),
          inviteEmails: data.get("inviteEmails") ?? undefined,
          audience: data.get("audience") ?? undefined, tierId: data.get("tierId") || undefined,
          sendAt: sendAt ? new Date(sendAt).toISOString() : undefined,
        }),
      }, fallback);
      operation.current = undefined;
      form.reset();
      setNotice(`Queued for ${queued} ${queued === 1 ? "recipient" : "recipients"}.`);
      router.refresh();
    } catch (failure) {
      setError(requestErrorMessage(failure, fallback));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={queue} className="space-y-3">
      {!enabled ? <p className="text-sm text-slate-600">Emails will stay queued until this desk has an email provider and messaging scheduler.</p> : null}
      <fieldset disabled={pending} className="space-y-3">
        <label className="grid gap-1 text-sm">Message type
          <select value={kind} onChange={(event) => setKind(event.target.value)} className="h-9 rounded-md border border-input bg-white px-3">
            <option value="announcement">Announcement to event guests</option>
            <option value="invite">Invite by email</option>
            <option value="feedback">Request post-event feedback</option>
          </select>
        </label>
        {kind === "invite" ? (
          <label className="grid gap-1 text-sm">Email addresses (paste a list or CSV)
            <Textarea name="inviteEmails" rows={3} required maxLength={40000} />
          </label>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">Send to
              <select name="audience" className="h-9 rounded-md border border-input bg-white px-3">
                <option value="confirmed">All confirmed guests</option>
                <option value="attended">Checked-in guests</option>
                {kind !== "feedback" ? <option value="pending">Pending approval</option> : null}
                {kind !== "feedback" ? <option value="waitlisted">Waitlisted guests</option> : null}
              </select>
            </label>
            <label className="grid gap-1 text-sm">Ticket type
              <select name="tierId" className="h-9 rounded-md border border-input bg-white px-3">
                <option value="">All ticket types</option>
                {tiers.map((tier) => <option key={tier.id} value={tier.id}>{tier.label}</option>)}
              </select>
            </label>
          </div>
        )}
        <label className="grid gap-1 text-sm">Subject <Input name="subject" required maxLength={150} /></label>
        <label className="grid gap-1 text-sm">Message <Textarea name="body" rows={4} required maxLength={5000} /></label>
        <label className="grid gap-1 text-sm">Schedule (your local time, optional)
          <Input name="schedule" type="datetime-local" />
        </label>
        <p className="text-sm text-slate-600">Use this for invitations and event details. Marketing email is managed separately.</p>
        <Button type="submit">{pending ? "Queueing…" : "Queue event email"}</Button>
      </fieldset>
      {notice ? <p role="status" className="text-sm text-green-800">{notice}</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    </form>
  );
}
