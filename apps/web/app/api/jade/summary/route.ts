/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { listReorderAlerts } from "@/lib/product/materials";
import { listOrders, productTotals } from "@/lib/product/orders";
import { listSkus } from "@/lib/product/skus";
import { ensureJadeFlowers, JADE_FLOWERS } from "@/lib/tenancy";
import { canOperateVenture, readSessionFromRequest } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = readSessionFromRequest(request);
  if (!canOperateVenture(session, "diaz_ventures")) return NextResponse.json({ error: "Jade desk access is required." }, { status: 403 });
  const venture = await ensureJadeFlowers();
  const [totals, alerts, orders, skus] = await Promise.all([
    session.role !== "employee" || session.appOwner ? productTotals() : null,
    listReorderAlerts(),
    listOrders(),
    listSkus(),
  ]);
  const openOrders = orders.filter((order) => order.status === "pending" || order.status === "processing");
  return NextResponse.json({
    tenant: "diaz_ventures",
    venture: {
      key: venture.key,
      name: venture.name,
      prefixCode: venture.prefixCode,
      statusLabel: venture.statusLabel,
      colorToken: JADE_FLOWERS.colorToken,
    },
    ...(totals ? { header: totals } : {}),
    openOrderCount: openOrders.length,
    skuCount: skus.filter((sku) => sku.isActive).length,
    reorderAlerts: alerts.map((material) => ({
      id: material.id,
      name: material.name,
      quantityOnHand: material.quantityOnHand,
      reorderPoint: material.reorderPoint,
      unit: material.unit,
    })),
    topOrders: openOrders.slice(0, 3).map((order) => ({
      code: order.code,
      customerName: order.customerName,
      status: order.status,
      netAmountCents: order.netAmountCents,
      channel: order.channel,
    })),
  });
}
