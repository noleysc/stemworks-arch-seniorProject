/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { redirect } from "next/navigation";

import { AppearanceSettings } from "@/components/experiences/appearance-settings";
import { getDemoSession } from "@/lib/auth/session";
import { getSpaAppearance } from "@/lib/experiences/appearance";

export const dynamic = "force-dynamic";

export default async function AppearancePage() {
  const session = getDemoSession();
  if (!session.definition.canEditInvites) redirect("/thepamperedsoul");
  return <AppearanceSettings desk="pampered_soul" initial={await getSpaAppearance()} />;
}
