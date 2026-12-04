import { unsubscribeMarketing } from "@/lib/experiences/marketing";

export async function POST(request: Request, { params }: { params: { token: string } }) {
  const data = await request.formData().catch(() => null);
  if (data?.get("List-Unsubscribe") !== "One-Click") return new Response(null, { status: 400 });
  return new Response(null, { status: (await unsubscribeMarketing(params.token)) ? 204 : 404 });
}
