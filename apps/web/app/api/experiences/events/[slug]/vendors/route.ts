import { z } from "zod";
import { listVendorProfiles } from "@/lib/auth/vendor-profiles";
import { accountError, requireSameOrigin } from "@/lib/auth/account-response";
import { AccountError } from "@/lib/auth/accounts";
import { prisma } from "@/lib/db";
import { errorResponse } from "@/lib/experiences/api-error";
import { PublicError } from "@/lib/experiences/errors";
import { requireEventDesk } from "@/lib/experiences/event-scope";

export async function POST(request: Request, { params }: { params: { slug: string } }) {
  try {
    requireSameOrigin(request);
    const { desk, venture } = await requireEventDesk(request);
    const { memberId, roleLabel } = z.object({
      memberId: z.uuid(), roleLabel: z.string().trim().max(80).optional(),
    }).parse(await request.json());
    const profiles = await listVendorProfiles(desk === "jade" ? "diaz_ventures" : "pampered_soul");
    const profile = profiles.find((vendor) => vendor.memberId === memberId);
    if (!profile) throw new PublicError("Choose an active vendor from this venture.", 404);
    const event = await prisma.experienceEvent.findFirst({
      where: { slug: params.slug, ventureId: venture.id },
      select: { id: true, vendors: { orderBy: { sortOrder: "desc" }, take: 1, select: { sortOrder: true } } },
    });
    if (!event) throw new PublicError("That event was not found.", 404);
    await prisma.eventVendor.upsert({
      where: { eventId_businessKey: { eventId: event.id, businessKey: profile.businessKey } },
      create: {
        eventId: event.id, businessKey: profile.businessKey, displayName: profile.name,
        roleLabel: roleLabel || "Vendor", sortOrder: (event.vendors[0]?.sortOrder ?? -1) + 1,
      },
      update: {},
    });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof AccountError) return accountError(error);
    return errorResponse(error, "Could not assign this vendor.");
  }
}
