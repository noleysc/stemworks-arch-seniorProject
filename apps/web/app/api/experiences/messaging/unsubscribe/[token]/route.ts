import { unsubscribeMarketing } from "@/lib/experiences/marketing";
import { deskFromRequest } from "@/lib/experiences/event-scope";

export async function POST(request: Request, { params }: { params: { token: string } }) {
  const data = await request.formData().catch(() => null);
  if (data?.get("List-Unsubscribe") !== "One-Click") return new Response(null, { status: 400 });
  try {
    return new Response(null, { status: (await unsubscribeMarketing(params.token, deskFromRequest(request))) ? 204 : 404 });
  } catch {
    return new Response(null, { status: 400 });
  }
}
