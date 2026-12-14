/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { AppShell } from "@/components/shell/app-shell";
import { getDemoSession } from "@/lib/auth/session";
import { hasPricingFinanceSession, pricingFinanceEnabled } from "@/lib/demo/server";

export function AppChrome({ children }: { children: React.ReactNode }) {
  const session = getDemoSession();
  if (!session.signedIn) {
    return <>{children}</>;
  }
  return (
    <AppShell
      role={session.role}
      venture={session.activeVenture}
      definition={session.definition}
      appOwner={session.appOwner}
      pricingFinance={pricingFinanceEnabled() && hasPricingFinanceSession(session)}
      hasPasswordAccount={Boolean(session.staffEmail)}
    >
      {children}
    </AppShell>
  );
}
