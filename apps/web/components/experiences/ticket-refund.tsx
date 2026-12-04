"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestErrorMessage, requestJson } from "@/lib/http";
import { eventApi, type EventDesk } from "@/lib/experiences/event-desks";

export function TicketRefund({ registrationId, remainingCents, pendingCents, desk }: {
  registrationId: string; remainingCents: number; pendingCents: number | null; desk: EventDesk;
}) {
  const router = useRouter();
  const operation = useRef<{ requestId: string; amountCents: number }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountCents = Math.round(Number(new FormData(event.currentTarget).get("amount")) * 100);
    if (!amountCents || amountCents > remainingCents || pending) return;
    if (!window.confirm(`Refund $${(amountCents / 100).toFixed(2)}? A full refund cancels the ticket.`)) return;
    if (operation.current?.amountCents !== amountCents) operation.current = { requestId: crypto.randomUUID(), amountCents };
    setPending(true);
    setError("");
    setNotice("");
    const fallback = "We couldn’t refund that ticket. Check its payment status before retrying.";
    try {
      await requestJson(eventApi(`registrations/${registrationId}/refund`, desk), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(operation.current),
      }, fallback);
      operation.current = undefined;
      setNotice("Refund recorded.");
      router.refresh();
    } catch (failure) {
      setError(requestErrorMessage(failure, fallback, true));
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="mt-2 space-y-2 text-sm">
      <summary className="cursor-pointer">{pendingCents ? "Retry pending refund" : "Refund ticket"}</summary>
      <form onSubmit={refund} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">
          Amount (USD)
          <Input key={pendingCents ?? remainingCents} name="amount" type="number" min="0.01" max={(remainingCents / 100).toFixed(2)}
            step="0.01" defaultValue={((pendingCents ?? remainingCents) / 100).toFixed(2)} readOnly={pendingCents !== null} required />
        </label>
        <Button type="submit" variant="outline" disabled={pending}>{pending ? "Refunding…" : "Issue refund"}</Button>
      </form>
      {notice ? <p role="status">{notice}</p> : null}
      {error ? <p role="alert" className="text-red-700">{error}</p> : null}
    </details>
  );
}
