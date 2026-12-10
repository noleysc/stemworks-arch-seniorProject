import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/experiences/api-error";
import { addComplimentaryGuest } from "@/lib/experiences/complimentary-ticket";
import { requireEventDesk } from "@/lib/experiences/event-scope";

export async function POST(request: Request, { params }: { params: { slug: string } }) {
  try {
    const { desk, venture } = await requireEventDesk(request);
    return NextResponse.json(await addComplimentaryGuest(params.slug, desk, venture.id, await request.json()), { status: 201 });
  } catch (error) {
    return errorResponse(error, "We couldn’t add that guest.");
  }
}
