/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { redirect } from "next/navigation";
import Link from "next/link";

import { VendorHome } from "@/components/dashboard/vendor-home";
import { getDemoSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default function VendorPage() {
  const { role, definition } = getDemoSession();
  if (role !== "vendor" && role !== "owner") {
    redirect(definition.homeHref);
  }
  return <><Link href="/vendor/marketing" className="mb-4 inline-block text-sm font-medium underline underline-offset-4">Send marketing email</Link><VendorHome /></>;
}
