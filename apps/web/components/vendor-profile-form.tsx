"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function VendorProfileForm({ profile }: { profile: { name: string; services: string } | null }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    setError(false);
    try {
      const response = await fetch("/api/v1/vendor-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setMessage("Vendor profile saved.");
      router.refresh();
    } catch (failure) {
      setError(true);
      setMessage(failure instanceof Error ? failure.message : "Could not save your profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border bg-white p-5">
      <h2 className="font-display text-2xl">Vendor profile</h2>
      <p className="text-sm text-stone-600">Tell the business owner what you offer so they can add you to events.</p>
      <label className="block space-y-1 text-sm">Business name
        <Input name="name" required maxLength={120} defaultValue={profile?.name} disabled={busy} />
      </label>
      <label className="block space-y-1 text-sm">Services
        <textarea name="services" required maxLength={2000} defaultValue={profile?.services} disabled={busy}
          rows={4} className="block w-full rounded-md border p-2" />
      </label>
      <Button type="submit" disabled={busy}>Save vendor profile</Button>
      {message && <p role={error ? "alert" : "status"} className={error ? "text-sm text-red-700" : "text-sm"}>{message}</p>}
    </form>
  );
}
