import { notFound } from "next/navigation";

import { PlannerForm } from "@/components/experiences/planner-form";
import { PageHeader } from "@/components/ui/page-header";
import { getDemoSession } from "@/lib/auth/session";
import { canUseEventDesk } from "@/lib/experiences/event-scope";
import { getSpaAppearance } from "@/lib/experiences/appearance";

export const dynamic = "force-dynamic";

export default async function NewJadeEventPage() {
  if (!canUseEventDesk(getDemoSession(), "jade", true)) notFound();
  return (
    <div className="space-y-6">
      <PageHeader title="Create an event" titleClassName="text-emerald-950" />
      <PlannerForm desk="jade" defaultHostName={(await getSpaAppearance("jade")).brandName} />
    </div>
  );
}
