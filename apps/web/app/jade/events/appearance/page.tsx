import { notFound } from "next/navigation";

import { AppearanceSettings } from "@/components/experiences/appearance-settings";
import { getDemoSession } from "@/lib/auth/session";
import { getSpaAppearance } from "@/lib/experiences/appearance";
import { canUseEventDesk } from "@/lib/experiences/event-scope";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (!canUseEventDesk(getDemoSession(), "jade", true)) notFound();
  return <AppearanceSettings desk="jade" initial={await getSpaAppearance("jade")} />;
}
