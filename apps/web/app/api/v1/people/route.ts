import { z } from "zod";
import { accountError, accountJson, requireSameOrigin } from "@/lib/auth/account-response";
import { delegatePeople, invitePerson, inviteRoles, listPeople, removePerson, revealInvitation } from "@/lib/auth/accounts";
import { readSessionFromRequest } from "@/lib/auth/session";
import { VENTURE_KEYS } from "@/lib/auth/ventures";

export const dynamic = "force-dynamic";

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("invite"), email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    role: z.enum(inviteRoles), venture: z.enum(VENTURE_KEYS).optional() }),
  z.object({ action: z.literal("reveal"), id: z.uuid() }),
  z.object({ action: z.literal("delegate"), id: z.uuid(), enabled: z.boolean() }),
  z.object({ action: z.literal("remove"), id: z.uuid() }),
]);

export async function GET(request: Request) {
  try {
    return accountJson(await listPeople(readSessionFromRequest(request)));
  } catch (error) {
    return accountError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = readSessionFromRequest(request);
    const input = action.parse(await request.json());
    switch (input.action) {
      case "invite": return accountJson({ id: await invitePerson(session, input) }, 201);
      case "reveal": return accountJson({ password: await revealInvitation(session, input.id) });
      case "delegate": await delegatePeople(session, input.id, input.enabled); break;
      case "remove": await removePerson(session, input.id); break;
    }
    return accountJson({ ok: true });
  } catch (error) {
    return accountError(error);
  }
}
