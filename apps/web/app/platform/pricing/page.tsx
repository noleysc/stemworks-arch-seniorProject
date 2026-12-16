/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { redirect } from "next/navigation";
import { PricingDemo } from "@/components/demo/pricing-demo";
import { getDemoSession } from "@/lib/auth/session";
import { hasPricingFinanceSession } from "@/lib/demo/server";

export default function PlatformPricingPage() {
  const session = getDemoSession();
  if (!hasPricingFinanceSession(session) || !session.appOwner) redirect("/login");
  return <PricingDemo platform />;
}
