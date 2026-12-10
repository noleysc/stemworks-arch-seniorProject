import { notFound } from "next/navigation";

import { PlannerForm } from "@/components/experiences/planner-form";
import { getDemoSession } from "@/lib/auth/session";
import { canUseEventDesk } from "@/lib/experiences/event-scope";
import { getSpaAppearance } from "@/lib/experiences/appearance";

export const dynamic = "force-dynamic";

export default async function NewJadeEventPage() {
  if (!canUseEventDesk(getDemoSession(), "jade", true)) notFound();
  return (
    <div className="space-y-6">
      <h1 className="font-display text-4xl text-emerald-950">Create an event</h1>
      <PlannerForm desk="jade" defaultHostName={(await getSpaAppearance("jade")).brandName} />
    </div>
  );
}
