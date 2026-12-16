/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { PlannerForm } from "@/components/experiences/planner-form";
import { PageHeader } from "@/components/ui/page-header";
import { getSpaAppearance } from "@/lib/experiences/appearance";

export const dynamic = "force-dynamic";

export default async function NewExperiencePage() {
  const appearance = await getSpaAppearance();
  return (
    <div className="space-y-6">
      <PageHeader title="Create an event" titleClassName="text-slate-950" />
      <PlannerForm defaultHostName={appearance.brandName} />
    </div>
  );
}
