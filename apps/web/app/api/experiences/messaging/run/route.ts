import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/experiences/api-error";
import { requireEmailConfig, secretMatches } from "@/lib/experiences/messaging-config";
import { runMessagingJob } from "@/lib/experiences/messaging-worker";
import { deskFromRequest } from "@/lib/experiences/event-scope";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

function authorized(request: Request, jobSecret: string) {
  const header = request.headers.get("authorization") ?? "";
  if (secretMatches(header, `Bearer ${jobSecret}`)) return true;
  const cronSecret = process.env.CRON_SECRET?.trim();
  return Boolean(cronSecret && secretMatches(header, `Bearer ${cronSecret}`));
}

export async function POST(request: Request) {
  try {
    const desk = deskFromRequest(request);
    const config = requireEmailConfig(desk);
    if (!authorized(request, config.jobSecret)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(await runMessagingJob(config, undefined, desk));
  } catch (error) {
    return errorResponse(error, "The messaging job could not finish.");
  }
}

/** Vercel Cron uses GET on some plans; keep the same auth + worker path. */
export async function GET(request: Request) {
  return POST(request);
}
