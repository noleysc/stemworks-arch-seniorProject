"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PasswordSetup() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/v1/session/setup-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      window.location.replace(result.homeHref);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not set your password.");
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4 rounded-2xl border bg-white p-6" onSubmit={save}>
      <h1 className="font-display text-3xl">Create your password</h1>
      <p className="text-sm text-stone-600">Set a password only you know to finish setting up your Stemworks account.</p>
      <label className="block space-y-1">New password
        <Input name="newPassword" type="password" autoComplete="new-password" required disabled={busy} />
      </label>
      <label className="block space-y-1">Confirm password
        <Input name="confirmation" type="password" autoComplete="new-password" required disabled={busy} />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save password"}</Button>
        <Link className="text-sm underline" href="/login">Back to sign in</Link>
      </div>
    </form>
  );
}
