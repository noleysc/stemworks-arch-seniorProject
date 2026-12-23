/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { redirect } from "next/navigation";

import { AppOwnerHub } from "@/components/shell/app-owner-hub";
import { OwnerOverview } from "@/components/dashboard/owner-overview";
import { loadOwnerOverview } from "@/lib/demo/owner-overview";
import { businessDirectory } from "@/lib/business-directory";
import { listVentures } from "@/lib/auth/ventures";
import { ViewAs } from "@/components/shell/view-as";
import { SessionPanel } from "@/components/shell/session-panel";
import { hasPricingFinanceSession } from "@/lib/demo/server";
import { getDemoSession } from "@/lib/auth/session";
import { canOpenPeople } from "@/lib/auth/people-access";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const session = getDemoSession();

  if (!session.signedIn) {
    redirect("/login");
  }

  if (session.appOwner) {
    const [overview, directory] = await Promise.all([
      loadOwnerOverview(session).catch(() => {
        console.error("Could not load the app owner subscription overview.");
        return null;
      }),
      businessDirectory().catch(() => listVentures().map(item => ({ ...item, logo: null }))),
    ]);
    return (
      <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,_#f5f0e8,_#eef2f6_45%,_#e7ebe8)]">
        <div className="space-y-8 px-4 py-8 sm:px-6 xl:px-10">
          <header className="flex flex-wrap items-center justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-stone-600">
                <span className="uppercase tracking-[0.22em]">App owner</span>
                <a href="#businesses" className="font-medium underline underline-offset-4">Jump to businesses ↓</a>
              </div>
              <h1 className="mt-2 font-display text-4xl sm:text-5xl">Stemworks overview</h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <ViewAs role={session.role} appOwner venture={session.activeVenture} />
              <SessionPanel
                role={session.role}
                appOwner
                actionsOnly
                pricingFinance={hasPricingFinanceSession(session)}
                hasPasswordAccount={Boolean(session.staffEmail)}
                canOpenPeople={canOpenPeople(session)}
                persona={session.definition.persona}
                ventureName={session.definition.ventureName}
              />
            </div>
          </header>
          <OwnerOverview overview={overview} />
          <AppOwnerHub activeVenture={session.activeVenture} ventures={directory.map(item => {
            const account = overview?.accounts.find(a => a.key === item.key);
            return {
              ...item, status: !overview ? "Unavailable" : !account ? "No active plan" :
                account.cancelling ? "Cancelling" : account.interval === "annual" ? "Active · Annual" : "Active · Monthly",
              monthly: overview ? account?.monthly ?? 0 : null, modules: overview ? account?.modules ?? 0 : null,
              end: account?.end, cancelling: account?.cancelling,
            };
          })} />
        </div>
      </main>
    );
  }

  // Locked users are redirected by middleware; keep a safe fallback.
  redirect(session.definition.homeHref);
}
