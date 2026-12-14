/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { notFound, redirect } from "next/navigation";
import { PricingDemo } from "@/components/demo/pricing-demo";
import { getDemoSession } from "@/lib/auth/session";
import { hasPricingFinanceSession, pricingFinanceEnabled } from "@/lib/demo/server";

export default function AccountPricingPage() {
  if (!pricingFinanceEnabled()) notFound();
  const session = getDemoSession();
  if (!hasPricingFinanceSession(session) || session.appOwner || session.role !== "owner") redirect("/login");
  return <PricingDemo platform={false} />;
}
