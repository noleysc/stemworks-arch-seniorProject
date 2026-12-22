/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { purchaseGift } from "@/lib/experiences/gift-cards";

export const dynamic = "force-dynamic";

/** Public gift purchase. The response is the only time the code is shown. */
export async function POST(request: Request) {
  try {
    const { gift, code, emailedTo } = await purchaseGift(await request.json());
    return NextResponse.json({
      code,
      emailedTo,
      gift: {
        kind: gift.kind,
        valueCents: gift.initialCents,
        serviceTitle: gift.serviceTitle,
        recipientName: gift.recipientName,
        purchaserName: gift.purchaserName,
        message: gift.message,
        paymentBrand: gift.paymentBrand,
        paymentLast4: gift.paymentLast4,
      },
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(
      error,
      "We couldn’t confirm your gift purchase. Check your payment status or contact the spa before trying again.",
      true,
    );
  }
}
