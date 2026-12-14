/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { OrderPanel } from "@/components/jade/order-panel";
import { PageHeader } from "@/components/ui/page-header";
import { listOrders } from "@/lib/product/orders";
import { listSkus } from "@/lib/product/skus";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const [skus, orders] = await Promise.all([listSkus(), listOrders()]);

  return (
    <div className="space-y-6">
      <PageHeader title="Orders" titleClassName="text-emerald-950" />
      <OrderPanel skus={skus} orders={orders} />
    </div>
  );
}
