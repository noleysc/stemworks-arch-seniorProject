/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { notFound, redirect } from "next/navigation";
import { PricingDemo } from "@/components/demo/pricing-demo";
import { getDemoSession } from "@/lib/auth/session";
import { demoEnabled } from "@/lib/demo/server";

export default function PlatformPricingPage() {
  if (!demoEnabled()) notFound();
  if (!getDemoSession().appOwner) redirect("/login");
  return <PricingDemo platform />;
}
