import { getDemoSession, parseSessionCookie, SESSION_COOKIE, ROLE_COOKIE } from "@/lib/auth/session";
import { ensureJadeExperiences, ensurePamperedEvents, JADE_EXPERIENCES } from "@/lib/tenancy";
import { PublicError } from "@/lib/experiences/errors";
import { liveMessagingAuthRequired, messagingIdentity } from "@/lib/experiences/messaging-auth";
import { DEFAULT_EVENT_DESK, type EventDesk } from "@/lib/experiences/event-desks";

export function eventDeskForVenture(key: string): EventDesk {
  return key === JADE_EXPERIENCES.key ? "jade" : DEFAULT_EVENT_DESK;
}

export function eventVenture(desk: EventDesk = DEFAULT_EVENT_DESK) {
  return desk === "jade" ? ensureJadeExperiences() : ensurePamperedEvents();
}

export function eventStripeKey(desk: EventDesk) {
  return (desk === "jade" ? process.env.JADE_EVENTS_STRIPE_SECRET_KEY : process.env.STRIPE_SECRET_KEY)?.trim() ?? "";
}

export function deskFromRequest(request: Request): EventDesk {
  const desk = new URL(request.url).searchParams.get("desk");
  if (desk === "jade") return "jade";
  if (!desk || desk === DEFAULT_EVENT_DESK) return DEFAULT_EVENT_DESK;
  throw new PublicError("Choose an event desk.", 400);
}

export function canUseEventDesk(state: ReturnType<typeof getDemoSession> | ReturnType<typeof parseSessionCookie>, desk: EventDesk, owner = false) {
  return state.signedIn && (state.appOwner || (
    state.activeVenture === (desk === "jade" ? "diaz_ventures" : "pampered_soul") &&
    (state.role === "owner" || (!owner && state.role === "employee"))
  ));
}

export async function requireEventDesk(request: Request, owner = true) {
  const desk = deskFromRequest(request);
  const session = eventRequestSession(request);
  if (!canUseEventDesk(session, desk, owner)) throw new PublicError("Sign in to the correct event desk first.", 403);
  if (liveMessagingAuthRequired(desk) && !(await messagingIdentity(desk))?.operator) {
    throw new PublicError("Sign in with an authorized event staff account first.", 403);
  }
  return { desk, venture: await eventVenture(desk) };
}

export function eventRequestSession(request: Request) {
  const read = (name: string) => {
    const raw = request.headers.get("cookie")?.split(";").map((value) => value.trim())
      .find((value) => value.startsWith(`${name}=`))?.slice(name.length + 1);
    try { return raw ? decodeURIComponent(raw) : undefined; } catch { return undefined; }
  };
  return parseSessionCookie(read(SESSION_COOKIE) ?? read(ROLE_COOKIE));
}
