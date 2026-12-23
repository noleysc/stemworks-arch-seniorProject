import { isLocalPostgres } from "@/lib/demo/database-url.mjs";
import type { DemoSessionState } from "./session";
import { demoLoginAllowed } from "./staff-memberships";

export function canPreviewPeople(session: DemoSessionState) {
  return !session.staffEmail && process.env.NODE_ENV === "development" && !process.env.VERCEL &&
    demoLoginAllowed() && isLocalPostgres(process.env.DATABASE_URL);
}

export function canOpenPeople(session: DemoSessionState) {
  return session.signedIn && !session.preview && (session.appOwner || session.role === "owner" || session.role === "manager") &&
    (Boolean(session.staffEmail) || canPreviewPeople(session));
}
