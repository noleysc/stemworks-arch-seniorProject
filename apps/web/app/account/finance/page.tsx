/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { notFound, redirect } from "next/navigation";
import { FinanceDemo } from "@/components/demo/finance-demo";
import { getDemoSession } from "@/lib/auth/session";
import { hasPricingFinanceSession, pricingFinanceEnabled } from "@/lib/demo/server";

export default function FinancePage() {
  if (!pricingFinanceEnabled()) notFound();
  const session = getDemoSession();
  if (!hasPricingFinanceSession(session) || session.appOwner || !["owner", "employee"].includes(session.role)) redirect("/login");
  return <FinanceDemo accountOwner={session.role === "owner"} />;
}
