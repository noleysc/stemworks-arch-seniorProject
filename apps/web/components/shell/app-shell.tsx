/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { SessionPanel } from "@/components/shell/session-panel";
import { DeskNavLinks } from "@/components/shell/desk-nav";
import { buttonVariants } from "@/components/ui/button";
import type { AppRole, RoleDefinition } from "@/lib/auth/roles";
import { getAppOwnerDefinition, usesAppShell } from "@/lib/auth/roles";
import { appOwnerViewVenture, type VentureKey } from "@/lib/auth/ventures";
import { activeNavigationHref, navigationCurrent } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function AppShell({
  role,
  venture,
  definition: sessionDefinition,
  appOwner,
  pricingFinance,
  hasPasswordAccount,
  canOpenPeople,
  children,
}: {
  role: AppRole;
  venture: VentureKey;
  definition: RoleDefinition;
  appOwner: boolean;
  pricingFinance?: boolean;
  hasPasswordAccount: boolean;
  canOpenPeople: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const tenants = useSearchParams().getAll("tenant");

  if (!usesAppShell(pathname)) {
    return <>{children}</>;
  }

  const viewedVenture = appOwner
    ? appOwnerViewVenture(pathname, venture, tenants.length === 1 ? tenants[0] : undefined)
    : venture;
  const definition = viewedVenture === venture ? sessionDefinition : getAppOwnerDefinition(viewedVenture);
  const activeHref = activeNavigationHref(pathname, definition.nav);

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_#f5f0e8,_#eef2f6_45%,_#e7ebe8)]">
      <div className="mx-auto flex min-h-screen max-w-[1400px]">
        <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col border-r border-stone-900/10 bg-white/80 px-4 py-5 backdrop-blur md:flex">
          <Link href={definition.homeHref} className="block px-1">
            <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-stone-500">Stemworks</p>
            <p className="mt-1 font-display text-2xl leading-none text-stone-950">
              {appOwner ? "All ventures" : definition.ventureName}
            </p>
          </Link>
          <nav aria-label="Main navigation" className="mt-5 min-h-0 flex-1 space-y-1 overflow-y-auto">
            {definition.nav.map((item) => {
              const active = item.href === activeHref;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={navigationCurrent(pathname, item.href, activeHref)}
                  className={cn(
                    "block rounded-md px-3 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    active ? "bg-stone-950 text-white" : "text-stone-700 hover:bg-stone-900/5",
                  )}
                >
                  <span className="block text-sm font-medium">{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="mt-4 shrink-0 border-t border-stone-200 pt-4">
            <SessionPanel
              role={role}
              appOwner={appOwner}
              pricingFinance={pricingFinance}
              hasPasswordAccount={hasPasswordAccount}
              canOpenPeople={canOpenPeople}
              persona={definition.persona}
              ventureName={definition.ventureName}
            />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 border-b border-stone-900/10 bg-white/85 px-4 py-3 backdrop-blur md:hidden">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-stone-500">
                  Stemworks
                </p>
                <p className="truncate font-display text-xl leading-tight text-stone-950">
                  {appOwner ? "All ventures" : definition.ventureName}
                </p>
              </div>
              <Link href={definition.homeHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Home
              </Link>
            </div>
            <DeskNavLinks label="Main navigation" className="mt-2" links={definition.nav} />
            <div className="mt-3">
              <SessionPanel
                role={role}
                appOwner={appOwner}
                pricingFinance={pricingFinance}
                hasPasswordAccount={hasPasswordAccount}
                canOpenPeople={canOpenPeople}
                persona={definition.persona}
                ventureName={definition.ventureName}
              />
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
