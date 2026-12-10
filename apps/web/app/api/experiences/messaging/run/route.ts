import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { requireEmailConfig, secretMatches } from "@/lib/experiences/messaging-config";
import { runMessagingJob } from "@/lib/experiences/messaging-worker";
import { deskFromRequest } from "@/lib/experiences/event-scope";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request) {
  try {
    const desk = deskFromRequest(request);
    const config = requireEmailConfig(desk);
    if (!secretMatches(request.headers.get("authorization") ?? "", `Bearer ${config.jobSecret}`)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(await runMessagingJob(config, undefined, desk));
  } catch (error) {
    return errorResponse(error, "The messaging job could not finish.");
  }
}
