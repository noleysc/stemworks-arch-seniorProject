/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { ProvidersBoard } from "@/components/experiences/providers-board";
import { listProviders } from "@/lib/experiences/providers";

export const dynamic = "force-dynamic";

export default async function ProvidersPage() {
  const providers = await listProviders({ includeInactive: true });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl text-slate-950">Therapists & hours</h1>
          <p className="mt-2 text-sm text-slate-600">
            Provider roster and weekly open hours. Bookings for a named therapist must fall inside
            their hours; overlaps are checked per therapist.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/thepamperedsoul/daysheet"
            className="rounded-full border border-slate-900/15 px-4 py-2 text-sm"
          >
            Day sheet
          </Link>
          <Link
            href="/thepamperedsoul/bookings"
            className="rounded-full bg-slate-950 px-4 py-2 text-sm font-medium text-[#eef2f6]"
          >
            Bookings
          </Link>
        </div>
      </div>

      <ProvidersBoard providers={providers} />
    </div>
  );
}
