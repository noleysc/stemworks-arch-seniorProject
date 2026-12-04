import { NextResponse } from "next/server";
import { z } from "zod";

import { getDemoSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { errorResponse } from "@/lib/experiences/api-error";
import { checkInRegistration } from "@/lib/experiences/events";
import { PublicError } from "@/lib/experiences/errors";
import { requireEventOperator } from "@/lib/experiences/messaging-auth";
import { ensurePamperedEvents } from "@/lib/tenancy";

export async function POST(request: Request, { params }: { params: { slug: string } }) {
  try {
    const session = getDemoSession();
    if (!session.signedIn || !session.definition.canOperateDesk || (!session.appOwner && session.activeVenture !== "pampered_soul")) {
      throw new PublicError("Sign in to the event desk before checking in guests.", 403);
    }
    await requireEventOperator();
    const { code } = z.object({ code: z.string().trim().max(80).transform((value) => value.toUpperCase()) }).parse(await request.json());
    const venture = await ensurePamperedEvents();
    const row = await prisma.eventRegistration.findFirst({
      where: { confirmationCode: code, event: { slug: params.slug, ventureId: venture.id, status: { in: ["open", "full", "completed"] } } },
      select: { id: true, status: true, guest: { select: { fullName: true } } },
    });
    if (!row) throw new PublicError("This code doesn’t match a ticket for this event.", 404);
    if (row.status !== "attended") await checkInRegistration(row.id);
    return NextResponse.json({ name: row.guest.fullName, alreadyCheckedIn: row.status === "attended" });
  } catch (error) {
    return errorResponse(error, "We couldn’t check in that ticket. Please try again.");
  }
}
