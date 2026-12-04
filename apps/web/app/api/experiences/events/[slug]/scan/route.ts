import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { errorResponse } from "@/lib/experiences/api-error";
import { checkInRegistration } from "@/lib/experiences/events";
import { PublicError } from "@/lib/experiences/errors";
import { requireEventDesk } from "@/lib/experiences/event-scope";

export async function POST(request: Request, { params }: { params: { slug: string } }) {
  try {
    const { desk, venture } = await requireEventDesk(request, false);
    const { code } = z.object({ code: z.string().trim().max(80).transform((value) => value.toUpperCase()) }).parse(await request.json());
    const row = await prisma.eventRegistration.findFirst({
      where: { confirmationCode: code, event: { slug: params.slug, ventureId: venture.id, status: { in: ["open", "full", "completed"] } } },
      select: { id: true, status: true, guest: { select: { fullName: true } } },
    });
    if (!row) throw new PublicError("This code doesn’t match a ticket for this event.", 404);
    if (row.status !== "attended") await checkInRegistration(row.id, desk);
    return NextResponse.json({ name: row.guest.fullName, alreadyCheckedIn: row.status === "attended" });
  } catch (error) {
    return errorResponse(error, "We couldn’t check in that ticket. Please try again.");
  }
}
