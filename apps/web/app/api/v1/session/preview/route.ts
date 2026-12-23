import { NextRequest, NextResponse } from "next/server";
import { accountError, requireSameOrigin } from "@/lib/auth/account-response";
import { homeForSession, PREVIEW_COOKIE, readSessionFromCookieStore, validateStaffSession } from "@/lib/auth/session";
import { isAppRole, previewRoles } from "@/lib/auth/roles";
import { isVentureKey } from "@/lib/auth/ventures";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const actor = await validateStaffSession(readSessionFromCookieStore(request.cookies, true));
    const { role, venture } = await request.json();
    if (role === null) {
      const response = NextResponse.json({ homeHref: homeForSession(actor) });
      response.cookies.delete(PREVIEW_COOKIE);
      return response;
    }
    if (!actor.signedIn || !isAppRole(role) || !previewRoles(actor.role, actor.appOwner).includes(role) ||
        !isVentureKey(venture) || (!actor.appOwner && actor.activeVenture !== venture)) {
      return NextResponse.json({ error: "This view is unavailable." }, { status: 403 });
    }
    const response = NextResponse.json({
      homeHref: homeForSession({ ...actor, appOwner: false, role, activeVenture: venture }),
    });
    response.cookies.set(PREVIEW_COOKIE, `${role}:${venture}`, {
      path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production",
    });
    return response;
  } catch (error) {
    return accountError(error);
  }
}
