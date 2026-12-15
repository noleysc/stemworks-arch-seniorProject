/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { ChangePasswordDialog } from "@/components/shell/change-password-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import type { AppRole } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

export function SessionPanel({
  role,
  appOwner,
  actionsOnly = false,
  pricingFinance = false,
  hasPasswordAccount,
  persona,
  ventureName,
}: {
  role: AppRole;
  appOwner: boolean;
  actionsOnly?: boolean;
  pricingFinance?: boolean;
  hasPasswordAccount: boolean;
  persona: string;
  ventureName: string;
}) {
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shortcuts = !pricingFinance ? [] : appOwner
    ? [{ href: "/platform/pricing", label: "Pricing calculator" }]
    : role === "owner" ? [
      { href: "/account/pricing", label: "Subscription & pricing" },
      { href: "/account/finance", label: "Financial Management" },
    ] : ["manager", "employee"].includes(role) ? [{ href: "/account/finance", label: "Financial Management" }] : [];
  if (hasPasswordAccount && (appOwner || role === "owner" || role === "manager")) {
    shortcuts.push({ href: "/people", label: "People" });
  }
  const accountLocation = pathname === "/platform/pricing" ? "Platform pricing"
    : appOwner ? `Viewing ${ventureName}` : ventureName;
  const accountAction = buttonVariants({ variant: "outline", size: "sm" });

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
      <div className={actionsOnly ? "flex flex-wrap justify-center gap-2" : "space-y-2"}>
        {shortcuts.length > 0 && (
          <nav aria-label="Account tools" className={actionsOnly ? "flex flex-wrap gap-2" : "grid gap-1.5"}>
            {shortcuts.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={cn(buttonVariants({ variant: pathname === href ? "default" : "outline", size: "sm" }), !actionsOnly && "justify-start")}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
        {!actionsOnly && (
          <section aria-label="Signed-in account" className="min-w-0 rounded-xl border bg-stone-50/90 px-3 py-2.5">
            <p className="text-[11px] font-medium uppercase leading-4 tracking-[0.16em] text-stone-500">
              {appOwner ? "App owner" : role}
            </p>
            <p className="truncate text-sm font-medium leading-5 text-stone-900">{persona}</p>
            <p className="truncate text-xs leading-4 text-stone-600">{accountLocation}</p>
          </section>
        )}
        <div className={actionsOnly ? "flex flex-wrap justify-center gap-2" : "grid grid-cols-2 gap-2"}>
          <ChangePasswordDialog
            surface="desk"
            requiresEmailSignIn={!hasPasswordAccount}
            disabled={pending}
            className={accountAction}
          />
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => void signOut()} className={actionsOnly ? undefined : "col-start-2"}>
            Sign out
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className={cn("text-xs text-red-700", actionsOnly && "text-center")}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
