/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { redirect } from "next/navigation";

import { AppOwnerHub } from "@/components/shell/app-owner-hub";
import { ViewAs } from "@/components/shell/view-as";
import { SessionPanel } from "@/components/shell/session-panel";
import { hasPricingFinanceSession } from "@/lib/demo/server";
import { getDemoSession } from "@/lib/auth/session";
import { canOpenPeople } from "@/lib/auth/people-access";

export const dynamic = "force-dynamic";

export default function RootPage() {
  const session = getDemoSession();

  if (!session.signedIn) {
    redirect("/login");
  }

  if (session.appOwner) {
    return (
      <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,_#f5f0e8,_#eef2f6_45%,_#e7ebe8)]">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
          <AppOwnerHub activeVenture={session.activeVenture} />
          <div className="mx-auto mt-8 max-w-md space-y-4 border-t border-stone-200 pt-6">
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
        </div>
      </main>
    );
  }

  // Locked users are redirected by middleware; keep a safe fallback.
  redirect(session.definition.homeHref);
}
