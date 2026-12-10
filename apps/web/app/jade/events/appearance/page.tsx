import { notFound } from "next/navigation";

import { AppearanceForm } from "@/components/experiences/appearance-form";
import { getDemoSession } from "@/lib/auth/session";
import { getSpaAppearance } from "@/lib/experiences/appearance";
import { canUseEventDesk } from "@/lib/experiences/event-scope";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (!canUseEventDesk(getDemoSession(), "jade", true)) notFound();
  return (
    <div className="space-y-6">
      <h1 className="font-display text-4xl text-emerald-950">Event appearance</h1>
      <AppearanceForm initial={await getSpaAppearance("jade")} desk="jade" />
    </div>
  );
}
