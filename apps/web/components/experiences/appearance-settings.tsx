/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";
import { AppearanceForm } from "@/components/experiences/appearance-form";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import type { SpaAppearance } from "@/lib/experiences/appearance-theme";
import { EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";

export function EditAppearanceLink({ desk }: { desk: EventDesk }) {
  return (
    <Button asChild variant="outline">
      <Link href={`${EVENT_DESKS[desk].base}/appearance`}>Edit appearance</Link>
    </Button>
  );
}

export function AppearanceSettings({ desk, initial }: { desk: EventDesk; initial: SpaAppearance }) {
  const config = EVENT_DESKS[desk];
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={config.name}
        title="Edit appearance"
        description={config.spa
          ? "Customize how guests see event invites and service booking."
          : "Customize how guests see Jade event invites."}
      />
      <AppearanceForm desk={desk} initial={initial} />
    </div>
  );
}
