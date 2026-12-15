import { redirect } from "next/navigation";
import { People } from "@/components/people";
import { getDemoSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default function PeoplePage() {
  const session = getDemoSession();
  if (!session.staffEmail || (!session.appOwner && session.role !== "owner" && session.role !== "manager")) {
    redirect(session.definition.homeHref);
  }
  return <People activeVenture={session.activeVenture} />;
}
