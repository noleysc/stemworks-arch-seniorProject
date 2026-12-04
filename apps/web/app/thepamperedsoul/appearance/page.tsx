/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { redirect } from "next/navigation";

import { AppearanceForm } from "@/components/experiences/appearance-form";
import { getDemoSession } from "@/lib/auth/session";
import { getSpaAppearance } from "@/lib/experiences/appearance";

export const dynamic = "force-dynamic";

export default async function AppearancePage() {
  const session = getDemoSession();
  if (!session.definition.canEditInvites) redirect("/thepamperedsoul");
  const appearance = await getSpaAppearance();

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-4xl leading-tight text-slate-950">Appearance</h1>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Customize how guests see event invites and service booking. The owner desk keeps the Stemworks shell.
        </p>
      </div>
      <AppearanceForm initial={appearance} />
    </div>
  );
}
