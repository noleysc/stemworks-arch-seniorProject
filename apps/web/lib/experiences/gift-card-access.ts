/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { canOperateVenture, readSessionFromRequest, type DemoSessionState } from "@/lib/auth/session";
import { PublicError } from "@/lib/experiences/errors";

/** Owners and managers handle gift money: free gifts, voids, refunds, and returned balances. */
export function canManageGiftMoney(session: DemoSessionState) {
  return canOperateVenture(session, "pampered_soul") &&
    (session.appOwner || session.role === "owner" || session.role === "manager");
}

/**
 * Gift staff routes always need a signed-in spa operator, even where demo desks skip staff auth:
 * a gift balance is money, and the list carries buyer and recipient contact details.
 */
export function requireGiftStaff(request: Request, options?: { money?: boolean }) {
  const session = readSessionFromRequest(request);
  if (!canOperateVenture(session, "pampered_soul")) {
    throw new PublicError("Sign in to the spa desk to manage gift cards.", 403);
  }
  if (options?.money && !canManageGiftMoney(session)) {
    throw new PublicError("Only a spa owner or manager can do that.", 403);
  }
  return { session, actor: session.staffEmail ?? `${session.appOwner ? "app owner" : session.role} (demo login)` };
}
