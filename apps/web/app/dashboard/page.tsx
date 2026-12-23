/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { DashboardBoard } from "@/components/dashboard/dashboard-board";
import { EmployeeHome } from "@/components/dashboard/employee-home";
import { FinanceSummaryCard } from "@/components/dashboard/finance-summary-card";
import { EditAppearanceLink } from "@/components/experiences/appearance-settings";
import { Button } from "@/components/ui/button";
import { getDemoSession } from "@/lib/auth/session";
import { appOwnerViewVenture } from "@/lib/auth/ventures";
import { getTenant, listTenants } from "@/lib/dashboard/registry";
import { hasPricingFinanceSession } from "@/lib/demo/server";
import { canUseEventDesk } from "@/lib/experiences/event-scope";

export const dynamic = "force-dynamic";

export default function DashboardPage({
  searchParams,
}: {
  searchParams: { tenant?: string | string[] };
}) {
  const session = getDemoSession();
  if (!session.signedIn) redirect("/");

  const { role, definition, activeVenture, appOwner } = session;
  if (role === "customer") redirect(definition.homeHref);
  if (role === "vendor") redirect(definition.homeHref);

  if (role === "employee" && !appOwner) {
    return <EmployeeHome />;
  }

  const tenants = listTenants();
  const tenantKey = appOwner
    ? appOwnerViewVenture("/dashboard", activeVenture, searchParams.tenant)
    : activeVenture;
  const tenant = getTenant(tenantKey);
  if (!tenant) redirect(definition.homeHref);
  const eventDesk = tenantKey === "pampered_soul" ? "pampered_soul" : tenantKey === "diaz_ventures" ? "jade" : undefined;
  // Presentation only: the summary is shown to the account's own owner or manager where Financial Management is
  // available. App owners and employees never get it; the finance API still enforces every permission.
  const showFinanceSummary = !session.preview && hasPricingFinanceSession(session) && !appOwner && (role === "owner" || role === "manager");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">
            {appOwner ? "App owner" : definition.label} · {definition.persona} · {tenant.name}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {appOwner
            ? tenants.map((item) => (
                <Button
                  key={item.key}
                  asChild
                  variant={item.key === tenantKey ? "default" : "outline"}
                >
                  <Link href={`/dashboard?tenant=${item.key}`} aria-current={item.key === tenantKey ? "page" : undefined}>
                    {item.name}
                  </Link>
                </Button>
              ))
            : null}
          {eventDesk && canUseEventDesk(session, eventDesk, true) && <EditAppearanceLink desk={eventDesk} />}
          {tenant.deskHref ? (
            <Button asChild variant="outline"><Link href={tenant.deskHref}>Open desk</Link></Button>
          ) : null}
        </div>
      </div>
      <Suspense fallback={<p className="text-sm text-stone-500">Loading the board.</p>}>
        <DashboardBoard
          tenantKey={tenantKey}
          ventureOptions={tenant.ventures.map((venture) => ({ key: venture.key, name: venture.name }))}
          financeSummary={showFinanceSummary
            ? <FinanceSummaryCard key={tenantKey} tenantKey={tenantKey} accountOwner={role === "owner"} />
            : undefined}
        />
      </Suspense>
    </div>
  );
}
