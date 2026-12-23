"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CustomerContact } from "@/lib/customer";

const button = "rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50";
const input = "mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2";

function useCustomerAction(simulate: boolean) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function send(body: Record<string, unknown>) {
    setError("");
    setMessage("");
    if (simulate) {
      setMessage(body.action === "order" ? "Simulated order complete. No stock reserved or payment taken." : "Preview only. Changes weren’t saved.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/v1/customer", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) setError(result.error);
      else {
        setMessage(result.message);
        if (body.action === "profile") router.refresh();
      }
    } catch {
      setError("Couldn’t confirm the update. Refresh to check before trying again.");
    } finally {
      setPending(false);
    }
  }
  const feedback = error ? <p role="alert" className="text-sm text-red-800">{error}</p> :
    message && <p role="status" className="text-sm text-emerald-900">{message}</p>;
  return { send, pending, message, feedback };
}

export function ProfileForm({ contact, simulate }: { contact: CustomerContact; simulate: boolean }) {
  const { send, pending, feedback } = useCustomerAction(simulate);
  return <form className="max-w-md space-y-4 rounded-2xl border bg-white p-6 text-sm" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void send({ action: "profile", fullName: data.get("fullName"), phone: data.get("phone") });
  }}>
    <p>We’ll fill these details in when you register for an event. You can edit them at checkout.</p>
    <label className="block">Full name<input className={input} autoComplete="name" required minLength={2} maxLength={120} name="fullName" defaultValue={contact.fullName} /></label>
    <label className="block">Account email<input className={input} readOnly value={contact.email} /></label>
    <label className="block">Phone<input className={input} type="tel" autoComplete="tel" required minLength={7} maxLength={30} name="phone" defaultValue={contact.phone} /></label>
    <button className={button} disabled={pending}>Save details</button>
    {feedback}
  </form>;
}

export function PickupForm({ skuId, unitPrice, limit, simulate }: {
  skuId: string; unitPrice: number; limit: number; simulate: boolean;
}) {
  const [quantity, setQuantity] = useState(1);
  const requestId = useRef("");
  const { send, pending, message, feedback } = useCustomerAction(simulate);
  return <div className="space-y-3">
    {!message && <div className="flex flex-wrap items-center gap-3">
      <label className="text-sm">Qty <select className="rounded-lg border p-2" value={quantity}
        onChange={e => setQuantity(Number(e.target.value))}>
        {Array.from({ length: limit }, (_, i) => <option key={i}>{i + 1}</option>)}
      </select></label>
      <button className={button} disabled={pending || quantity > limit}
        onClick={() => {
          requestId.current ||= crypto.randomUUID();
          void send({ action: "order", skuId, quantity, unitPrice, requestId: requestId.current });
        }}>
        {simulate ? "Simulate order" : "Order for pickup"} · ${(quantity * unitPrice / 100).toFixed(2)}
      </button>
    </div>}
    {feedback}
  </div>;
}
