import { redirect } from "next/navigation";
import { People } from "@/components/people";
import { getDemoSession } from "@/lib/auth/session";
import { peopleRoles } from "@/lib/auth/accounts";
import { canOpenPeople, canPreviewPeople } from "@/lib/auth/people-access";

export const dynamic = "force-dynamic";

export default function PeoplePage() {
  const session = getDemoSession();
  if (!canOpenPeople(session)) redirect(session.signedIn ? session.definition.homeHref : "/login");

  const preview = canPreviewPeople(session) ? {
    roles: peopleRoles({ role: session.appOwner ? "app_owner" : session.role, manage_people: true }),
    venture: session.appOwner ? null : session.activeVenture,
  } : undefined;
  return <People activeVenture={session.activeVenture} preview={preview} />;
}
