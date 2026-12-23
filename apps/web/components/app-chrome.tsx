/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { AppShell } from "@/components/shell/app-shell";
import { ViewAs } from "@/components/shell/view-as";
import { getDemoSession } from "@/lib/auth/session";
import { canOpenPeople } from "@/lib/auth/people-access";
import { hasPricingFinanceSession } from "@/lib/demo/server";

export function AppChrome({ children }: { children: React.ReactNode }) {
  const session = getDemoSession();
  if (!session.signedIn) {
    return <>{children}</>;
  }
  return (
    <>
      {session.preview && <ViewAs preview role={session.role} appOwner={false} venture={session.activeVenture} />}
      <AppShell
        preview={session.preview}
        role={session.role}
        venture={session.activeVenture}
        definition={session.definition}
        appOwner={session.appOwner}
        pricingFinance={hasPricingFinanceSession(session)}
        hasPasswordAccount={Boolean(session.staffEmail)}
        canOpenPeople={canOpenPeople(session)}
      >
        {children}
      </AppShell>
    </>
  );
}
