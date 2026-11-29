/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { requestErrorMessage, requestJson } from "@/lib/http";

const FALLBACK = "We couldn’t cancel this booking. Please try again.";

/** Two-step cancel so a stray click on the desk never drops a client's appointment. */
export function CancelBookingButton({ id, clientName }: { id: string; clientName: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setPending(true);
    setError(null);
    try {
      await requestJson(`/api/experiences/appointments/${id}/cancel`, { method: "POST" }, FALLBACK);
      router.refresh();
    } catch (err) {
      setError(requestErrorMessage(err, FALLBACK));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={cancel}
            className="rounded-full bg-red-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {pending ? "Cancelling…" : "Confirm cancel"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setConfirming(false)}
            className="rounded-full border border-slate-900/15 px-3 py-1.5 text-sm text-slate-900 disabled:opacity-60"
          >
            Keep
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label={`Cancel booking for ${clientName}`}
          className="rounded-full border border-slate-900/15 px-3 py-1.5 text-sm text-slate-900 hover:border-slate-900/40"
        >
          Cancel booking
        </button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
