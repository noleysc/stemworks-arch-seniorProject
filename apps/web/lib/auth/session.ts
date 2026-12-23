/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { cookies } from "next/headers";
import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";

import {
  DEFAULT_ROLE,
  DEFAULT_VENTURE,
  ROLE_COOKIE,
  SESSION_COOKIE,
  getAppOwnerDefinition,
  getRole,
  isAppRole,
  previewRoles,
  type AppRole,
  type RoleDefinition,
} from "@/lib/auth/roles";
import { isVentureKey, type VentureKey } from "@/lib/auth/ventures";
import { demoLoginAllowed, membershipForEmail, sessionFromMembership } from "@/lib/auth/staff-memberships";
import { managedAccountAccess } from "@/lib/auth/account-access";

export { ROLE_COOKIE, SESSION_COOKIE };
export const MESSAGING_AUTH_COOKIE = "stemworks-messaging-auth";
export const PREVIEW_COOKIE = "stemworks_preview";

/**
 * Demo auth state.
 * - signedIn false → login gate only
 * - appOwner true → Stemworks ownership; can view every venture
 * - otherwise locked to activeVenture + role until sign-out
 */
export type DemoSessionState = {
  signedIn: boolean;
  appOwner: boolean;
  activeVenture: VentureKey;
  role: AppRole;
  staffEmail?: string;
  staffId?: string;
  sessionVersion?: number;
  preview?: boolean;
};

export type DemoSession = DemoSessionState & {
  locked: boolean;
  definition: RoleDefinition;
};

export function canOperateVenture(state: DemoSessionState, venture: string) {
  return state.signedIn && (state.appOwner || (
    state.activeVenture === venture && (state.role === "owner" || state.role === "manager" || state.role === "employee")
  ));
}

export function anonymousSession(): DemoSessionState {
  return {
    signedIn: false,
    appOwner: false,
    activeVenture: DEFAULT_VENTURE,
    role: DEFAULT_ROLE,
  };
}

const STAFF_SESSION_MAX_AGE = 60 * 60 * 8;

export function staffSessionSecret() {
  return process.env.STAFF_SESSION_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
}

function sessionSignature(secret: string, payload: string) {
  return bytesToHex(hmac(sha256, secret, `stemworks/staff-session/v1:${payload}`));
}

function parseStaffSession(raw: string): DemoSessionState {
  const [, signature, ...parts] = raw.split(".");
  const secret = staffSessionSecret();
  if (!secret || !/^[0-9a-f]{64}$/.test(signature ?? "")) return anonymousSession();
  const payload = parts.join(".");
  const expected = sessionSignature(secret, payload);
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= signature.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  if (difference !== 0) return anonymousSession();

  const { email, expires, activeVenture, staffId, sessionVersion, role, appOwner } = JSON.parse(payload);
  if (typeof email !== "string" || typeof expires !== "number" || expires <= Date.now()) return anonymousSession();
  if (typeof staffId === "string") {
    if (typeof sessionVersion === "number" && Number.isSafeInteger(sessionVersion) &&
        sessionVersion > 0 && isAppRole(role) && isVentureKey(activeVenture)) {
      return {
        signedIn: true, appOwner: appOwner === true, activeVenture, role,
        staffEmail: email, staffId, sessionVersion,
      };
    }
    // Managed-account cookies cannot fall back to environment memberships,
    // because that would let pre-version cookies bypass revocation.
    return anonymousSession();
  }
  const membership = membershipForEmail(email);
  if (!membership) return anonymousSession();
  const state = sessionFromMembership(membership);
  if (state.appOwner && isVentureKey(activeVenture)) state.activeVenture = activeVenture;
  return { ...state, staffEmail: email };
}

export async function validateStaffSession(state: DemoSessionState): Promise<DemoSessionState> {
  if (!state.staffEmail) return state;
  const access = await managedAccountAccess(state.staffEmail, state.staffId);
  if (!access) return state.staffId ? anonymousSession() : state;
  return access.status === "active" && state.staffId && access.auth_id === state.staffId &&
    state.sessionVersion === access.session_version
    ? state : anonymousSession();
}

export function parseSessionCookie(raw: string | undefined): DemoSessionState {
  if (!raw) return anonymousSession();
  try {
    if (raw.startsWith("staff.")) return parseStaffSession(raw);
    if (!demoLoginAllowed()) return anonymousSession();
    const parsed = JSON.parse(raw) as {
      signedIn?: boolean;
      appOwner?: boolean;
      activeVenture?: string;
      role?: string;
      roles?: Record<string, string>;
    };

    // Pre-lock cookies (roles map / bare role string) must not auto-enter a desk —
    // send people through the Sign in gate again.
    if (parsed.signedIn !== true && parsed.appOwner !== true) {
      return anonymousSession();
    }

    const activeVenture = isVentureKey(parsed.activeVenture) ? parsed.activeVenture : DEFAULT_VENTURE;
    const role = isAppRole(parsed.role) ? parsed.role : DEFAULT_ROLE;
    const appOwner = parsed.appOwner === true;
    const signedIn = parsed.signedIn === true || appOwner;

    return {
      signedIn,
      appOwner,
      activeVenture,
      role: appOwner ? "owner" : role,
    };
  } catch {
    // Legacy bare role cookie (e.g. stemworks_role=owner) → not signed in
    return anonymousSession();
  }
}

export function readSessionFromCookieStore(store: {
  get: (name: string) => { value: string } | undefined;
}, original = false): DemoSessionState {
  const state = parseSessionCookie(store.get(SESSION_COOKIE)?.value || store.get(ROLE_COOKIE)?.value);
  const preview = store.get(PREVIEW_COOKIE)?.value;
  if (original || !preview || !state.signedIn) return state;
  const [role, venture] = preview.split(":");
  if (!isAppRole(role) || !previewRoles(state.role, state.appOwner).includes(role)) return state;
  const activeVenture = state.appOwner && isVentureKey(venture) ? venture : state.activeVenture;
  return { ...state, activeVenture, role, appOwner: false, preview: true };
}

export function readSessionFromRequest(request: Request): DemoSessionState {
  const entries = request.headers.get("cookie")?.split(";").map((entry) => entry.trim()) ?? [];
  return readSessionFromCookieStore({
    get(name) {
      const prefix = `${name}=`;
      const entry = entries.find((value) => value.startsWith(prefix));
      try {
        return entry ? { value: decodeURIComponent(entry.slice(prefix.length)) } : undefined;
      } catch {
        return undefined;
      }
    },
  });
}

export function getDemoSession(): DemoSession {
  const state = readSessionFromCookieStore(cookies());
  const definition = state.appOwner
    ? getAppOwnerDefinition(state.activeVenture)
    : getRole(state.role, state.activeVenture);
  return {
    ...state,
    locked: state.signedIn && !state.appOwner && state.role !== "customer",
    definition,
  };
}

/** Seed helpers are also called by scripts without a Next request. */
export function isPreviewRequest() {
  try {
    return cookies().has(PREVIEW_COOKIE);
  } catch {
    return false;
  }
}

export function sessionCookieOptions(state: DemoSessionState) {
  let value = JSON.stringify({
    signedIn: state.signedIn,
    appOwner: state.appOwner,
    activeVenture: state.activeVenture,
    role: state.appOwner ? "owner" : state.role,
  });
  if (state.staffEmail) {
    const secret = staffSessionSecret();
    if (!secret) throw new Error("Staff session signing is not configured.");
    const payload = JSON.stringify({
      email: state.staffEmail,
      expires: Date.now() + STAFF_SESSION_MAX_AGE * 1000,
      activeVenture: state.activeVenture,
      staffId: state.staffId,
      sessionVersion: state.sessionVersion,
      role: state.role,
      appOwner: state.appOwner,
    });
    value = `staff.${sessionSignature(secret, payload)}.${payload}`;
  }
  return {
    name: SESSION_COOKIE,
    value,
    httpOnly: Boolean(state.staffEmail),
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: state.staffEmail ? STAFF_SESSION_MAX_AGE : 60 * 60 * 24 * 30,
  };
}

export function roleCookieOptions(role: AppRole) {
  return {
    name: ROLE_COOKIE,
    value: role,
    httpOnly: false,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}

export function homeForSession(state: DemoSessionState): string {
  if (!state.signedIn) return "/login";
  if (state.appOwner) return "/";
  return getRole(state.role, state.activeVenture).homeHref;
}
