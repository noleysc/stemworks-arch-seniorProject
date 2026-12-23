/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";

import type { VentureKey, VentureMeta } from "@/lib/auth/ventures";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

type DirectoryEntry = VentureMeta & {
  logo: string | null; status: string; monthly: number | null; modules: number | null;
  end?: string; cancelling?: boolean;
};

export function AppOwnerHub({ activeVenture, ventures }: { activeVenture: VentureKey; ventures: DirectoryEntry[] }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const restore = () => setPending(false);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function openVenture(venture: VentureKey, href: string) {
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/v1/session/role", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "switch_venture", venture }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not open venture.");
      window.location.assign(href);
    } catch (err) {
      setPending(false);
      setError(err instanceof Error ? err.message : "Could not open venture.");
    }
  }

  return (
    <div>
      <h2 id="businesses" tabIndex={-1} className="scroll-mt-5 font-display text-3xl">Business directory <span className="text-stone-500">({ventures.length})</span></h2>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {ventures.map((venture) => (
          <article
            key={venture.key}
            className={cn(
              "relative flex min-w-0 flex-col gap-5 rounded-2xl border bg-white/90 p-5 transition hover:border-emerald-800",
              venture.key === activeVenture ? "border-emerald-800/60" : "border-stone-900/10",
            )}
          >
            <div className="flex items-center gap-3">
              {venture.logo ? <Image src={venture.logo} alt="" unoptimized width={48} height={48} className="size-12 rounded-xl object-contain" /> :
                <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-xl bg-emerald-50 font-display text-2xl text-emerald-900">
                  {venture.shortName[0]}
                </span>}
              <div>
                <h3 className="font-display text-2xl">{venture.name}</h3>
                <p className={cn("text-sm", venture.cancelling ? "text-amber-800" : "text-stone-600")}>
                  {venture.status}{venture.key === activeVenture && " · Current desk"}
                </p>
              </div>
            </div>
            <dl className="mt-auto space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt>Monthly revenue</dt><dd>{formatMoney(venture.monthly)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Subscribed modules</dt><dd>{venture.modules ?? "—"}</dd></div>
              <div className="flex justify-between gap-3"><dt>{venture.cancelling ? "Ends" : "Next renewal"}</dt><dd>{formatDate(venture.end)}</dd></div>
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
              <button type="button" disabled={pending} aria-label={`Open ${venture.name} desk`}
                onClick={() => void openVenture(venture.key, venture.deskHref)}
                className="flex items-center gap-2 rounded-full bg-stone-950 px-4 py-2 font-medium text-white after:absolute after:inset-0 after:rounded-2xl disabled:opacity-60">
                Open desk <ArrowUpRight aria-hidden className="size-4" />
              </button>
              <Link href={venture.dashboardHref} aria-label={`${venture.name} command board`}
                className="relative underline underline-offset-4">Command board</Link>
            </div>
          </article>
        ))}
      </div>

      {error ? (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
