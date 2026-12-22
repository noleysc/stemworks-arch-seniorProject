/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";
import { requireGiftStaff } from "@/lib/experiences/gift-card-access";
import {
  convertVoucherToCard,
  replaceGiftCode,
  returnUnlinkedRedemption,
  voidGift,
} from "@/lib/experiences/gift-cards";

export const dynamic = "force-dynamic";

type Context = { params: { id: string } };

export async function PATCH(request: Request, context: Context) {
  try {
    const body = await request.json();
    const action = body?.action;
    const { id } = context.params;
    if (action === "replace_code") {
      const { actor } = requireGiftStaff(request);
      return NextResponse.json(await replaceGiftCode(id, { sendEmail: body.sendEmail === true }, actor));
    }
    const { actor } = requireGiftStaff(request, { money: true });
    if (action === "void") {
      return NextResponse.json({ gift: await voidGift(id, { reason: body.reason, refund: body.refund === true }, actor) });
    }
    if (action === "convert") return NextResponse.json({ gift: await convertVoucherToCard(id, actor) });
    if (action === "return_redemption") {
      if (typeof body.entryId !== "string") throw new PublicError("Choose the redemption to return.");
      return NextResponse.json({ gift: await returnUnlinkedRedemption(id, body.entryId, actor) });
    }
    throw new PublicError("Choose what to do with this gift.");
  } catch (error) {
    return errorResponse(error, "We couldn’t update that gift. Check the gift list before trying again.");
  }
}
