/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { ChangePasswordDialog } from "@/components/shell/change-password-dialog";
import type { AppRole } from "@/lib/auth/roles";
import { listVentures, type VentureKey } from "@/lib/auth/ventures";
import { cn } from "@/lib/utils";

export function SessionPanel({
  role,
  venture,
  viewedVenture = venture,
  appOwner,
  actionsOnly = false,
  pricingDemo = false,
  canChangePassword,
  persona,
  ventureName,
}: {
  role: AppRole;
  venture: VentureKey;
  viewedVenture?: VentureKey;
  appOwner: boolean;
  actionsOnly?: boolean;
  pricingDemo?: boolean;
  canChangePassword: boolean;
  persona: string;
  ventureName: string;
}) {
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pricingHref = "/platform/pricing";
  const viewingPricing = pathname === pricingHref;
  const selectedItem = "bg-stone-950 text-white";
  const unselectedItem = "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100";
  const actionClassName = cn(
    "rounded-lg bg-white text-sm text-stone-800 ring-1 ring-stone-200 hover:bg-stone-100",
    actionsOnly ? "px-4 py-2" : "w-full px-2.5 py-2 text-left",
  );

  useEffect(() => {
    const restore = () => setPending(false);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function post(body: Record<string, unknown>, fallbackHref = "/login") {
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/v1/session/role", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { homeHref?: string; error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not update session.");
      window.location.assign(body.action === "logout" ? "/login" : payload.homeHref || fallbackHref);
    } catch (error) {
      setPending(false);
      throw error;
    }
  }

  return (
    <div className="space-y-3">
      {!actionsOnly && (
        <div className="rounded-xl bg-stone-50/90 px-3 py-2.5 ring-1 ring-stone-200">
          <p className="text-[11px] uppercase tracking-[0.16em] text-stone-500">
            {appOwner ? "App owner" : "Signed in"}
          </p>
          <p className="mt-1 text-sm font-medium text-stone-900">{persona}</p>
          <p className="text-xs text-stone-600">
            {appOwner ? `Viewing ${ventureName}` : `${role} · ${ventureName}`}
          </p>
        </div>
      )}

      {appOwner && !actionsOnly ? (
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">View venture</p>
          <div className="grid gap-1.5">
            {listVentures().map((item) => {
              const selected = !viewingPricing && item.key === viewedVenture;
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={pending}
                  aria-current={selected ? "true" : undefined}
                  onClick={() => {
                    if (pending || (selected && item.key === venture)) return;
                    void post({ action: "switch_venture", venture: item.key }, item.deskHref).catch((err) => {
                      setError(err instanceof Error ? err.message : "Could not switch.");
                    });
                  }}
                  className={cn(
                    "rounded-lg px-2.5 py-2 text-left text-sm transition",
                    selected ? selectedItem : unselectedItem,
                    pending && "opacity-60",
                  )}
                >
                  {item.shortName}
                </button>
              );
            })}
            {pricingDemo && (
              <Link
                href={pricingHref}
                aria-current={viewingPricing ? "page" : undefined}
                className={cn(
                  "rounded-lg px-2.5 py-2 text-left text-sm transition",
                  viewingPricing ? selectedItem : unselectedItem,
                )}
              >
                Pricing calculator
              </Link>
            )}
          </div>
        </div>
      ) : null}

      <div className={actionsOnly ? "flex flex-wrap justify-center gap-3" : "space-y-3"}>
        {actionsOnly && appOwner && pricingDemo && <Link href={pricingHref} className={actionClassName}>Pricing calculator</Link>}
        {!actionsOnly && !appOwner && role === "owner" && pricingDemo && (
          <div className="grid gap-2">
            <Link href="/account/pricing" className={actionClassName}>Subscription & pricing</Link>
            <Link href="/account/finance" className={actionClassName}>Financial Management</Link>
          </div>
        )}
        {canChangePassword && (
          <ChangePasswordDialog surface="desk" disabled={pending} className={actionClassName} />
        )}

        <button
          type="button"
          disabled={pending}
          onClick={() => {
            void post({ action: "logout" }).catch((err) => {
              setError(err instanceof Error ? err.message : "Could not sign out.");
            });
          }}
          className={actionClassName}
        >
          Sign out
        </button>
      </div>

      {error ? (
        <p role="alert" className={cn("text-xs text-red-700", actionsOnly && "text-center")}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
