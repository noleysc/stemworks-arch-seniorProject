/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { SpaClientsBoard } from "@/components/experiences/spa-clients-board";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { listSpaClients } from "@/lib/experiences/appointments";

export const dynamic = "force-dynamic";

export default async function SpaClientsPage() {
  const clients = await listSpaClients();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Spa clients"
        titleClassName="text-slate-950"
        description="Preferences, staff notes, and appointment history for MassageBook-style client files."
        actions={<Button asChild variant="outline"><Link href="/thepamperedsoul/bookings">Bookings</Link></Button>}
      />

      <SpaClientsBoard clients={clients} />
    </div>
  );
}
