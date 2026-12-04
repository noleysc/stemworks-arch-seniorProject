import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { queueEventMail } from "@/lib/experiences/event-mail";
import { requireEventDesk } from "@/lib/experiences/event-scope";

export async function POST(request: Request, { params }: { params: { slug: string } }) {
  try {
    const { venture } = await requireEventDesk(request);
    return NextResponse.json(await queueEventMail(params.slug, venture.id, await request.json()), { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t queue your event email. Please try again.");
  }
}
