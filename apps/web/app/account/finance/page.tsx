/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { redirect } from "next/navigation";
import { FinanceDemo } from "@/components/demo/finance-demo";
import { getDemoSession } from "@/lib/auth/session";
import { hasPricingFinanceSession } from "@/lib/demo/server";

export default function FinancePage() {
  const session = getDemoSession();
  if (!hasPricingFinanceSession(session) || session.appOwner || !["owner", "manager", "employee"].includes(session.role)) redirect("/login");
  return <FinanceDemo accountOwner={session.role === "owner"} />;
}
