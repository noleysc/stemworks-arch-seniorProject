/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { ChangePasswordDialog } from "@/components/shell/change-password-dialog";
import type { AppRole } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

export function SessionPanel({
  role,
  appOwner,
  actionsOnly = false,
  pricingDemo = false,
  canChangePassword,
  persona,
  ventureName,
}: {
  role: AppRole;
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
  const actionClassName = cn(
    "rounded-lg bg-white text-sm text-stone-800 ring-1 ring-stone-200 hover:bg-stone-100",
    actionsOnly ? "px-4 py-2" : "w-full px-2.5 py-2 text-left",
  );

  useEffect(() => {
    const restore = () => setPending(false);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function signOut() {
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/v1/session/role", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error || "Could not sign out.");
      }
      window.location.assign("/login");
    } catch (error) {
      setPending(false);
      setError(error instanceof Error ? error.message : "Could not sign out.");
    }
  }

  return (
    <div className="space-y-3">
      <div className={actionsOnly ? "flex flex-wrap justify-center gap-3" : "space-y-3"}>
        {appOwner && pricingDemo && (
          <Link
            href={pricingHref}
            aria-current={viewingPricing ? "page" : undefined}
            className={cn(
              "block rounded-lg text-sm transition",
              actionsOnly ? "px-4 py-2" : "px-2.5 py-2 text-left",
              viewingPricing ? "bg-stone-950 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100",
            )}
          >
            Pricing calculator
          </Link>
        )}
        {!actionsOnly && (
          <div className="rounded-xl bg-stone-50/90 px-3 py-2.5 ring-1 ring-stone-200">
            <p className="text-[11px] uppercase tracking-[0.16em] text-stone-500">
              {appOwner ? "App owner" : "Signed in"}
            </p>
            <p className="mt-1 text-sm font-medium text-stone-900">{persona}</p>
            {!viewingPricing && <p className="text-xs text-stone-600">
              {appOwner ? `Viewing ${ventureName}` : `${role} · ${ventureName}`}
            </p>}
          </div>
        )}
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
          onClick={() => void signOut()}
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
