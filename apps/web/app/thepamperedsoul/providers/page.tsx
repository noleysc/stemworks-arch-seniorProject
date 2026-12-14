/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { ProvidersBoard } from "@/components/experiences/providers-board";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { listProviders } from "@/lib/experiences/providers";

export const dynamic = "force-dynamic";

export default async function ProvidersPage() {
  const providers = await listProviders({ includeInactive: true });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Therapists & hours"
        titleClassName="text-slate-950"
        description="Provider roster and weekly open hours. Bookings for a named therapist must fall inside their hours; overlaps are checked per therapist."
        actions={(
          <>
            <Button asChild variant="outline"><Link href="/thepamperedsoul/daysheet">Day sheet</Link></Button>
            <Button asChild variant="outline"><Link href="/thepamperedsoul/bookings">Bookings</Link></Button>
          </>
        )}
      />

      <ProvidersBoard providers={providers} />
    </div>
  );
}
