/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { ImportPanel } from "@/components/import-panel";
import { PageHeader } from "@/components/ui/page-header";
import { listRentalSources } from "@/lib/property";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const sources = await listRentalSources();

  return (
    <div className="space-y-6">
      <PageHeader title="Collect" description="Matching confirmation codes update existing stays within the same source." />
      <ImportPanel sources={sources} />
    </div>
  );
}
