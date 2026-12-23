/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { NextResponse, type NextRequest } from "next/server";

import { appOwnerAllowsPath, homeForRole, isPublicPath, roleAllowsPath } from "@/lib/auth/roles";
import { canOperateVenture, homeForSession, MESSAGING_AUTH_COOKIE, PREVIEW_COOKIE, readSessionFromCookieStore, validateStaffSession } from "@/lib/auth/session";
import { staffAuthRequired } from "@/lib/auth/staff-memberships";

/** Old paths → three named desks. */
const LEGACY_REWRITES: Array<{ from: RegExp; to: (match: RegExpMatchArray) => string }> = [
  { from: /^\/experiences(\/.*)?$/, to: (m) => `/thepamperedsoul${m[1] ?? ""}` },
  { from: /^\/rooms(\/.*)?$/, to: (m) => `/luminary/rooms${m[1] ?? ""}` },
  { from: /^\/restaurant(\/.*)?$/, to: (m) => `/luminary/restaurant${m[1] ?? ""}` },
  { from: /^\/import(\/.*)?$/, to: (m) => `/luminary/import${m[1] ?? ""}` },
];

function redirectTo(request: NextRequest, home: string) {
  const url = request.nextUrl.clone();
  const [path, query] = home.split("?");
  url.pathname = path;
  url.search = query ? `?${query}` : "";
  return NextResponse.redirect(url);
}

function isPublicApi(pathname: string, method: string) {
  if ([
    "/api/v1/session/role", "/api/v1/session/setup-password", "/api/v1/runtime/health", "/api/v1/supabase/health",
    "/api/experiences/messaging/run",
  ].includes(pathname) || pathname.startsWith("/api/experiences/messaging/unsubscribe/")) return true;
  if (method === "GET" && [
    "/api/experiences/availability", "/api/experiences/appearance", "/api/experiences/appointments/lookup",
  ].includes(pathname)) return true;
  if (method === "POST") {
    return pathname === "/api/experiences/appointments" || /^\/api\/experiences\/events\/[^/]+\/(?:quote|rsvp)$/.test(pathname) ||
      pathname === "/api/experiences/gift-cards/purchase" || pathname === "/api/experiences/gift-cards/balance";
  }
  return method === "PATCH" && /^\/api\/experiences\/appointments\/[^/]+$/.test(pathname);
}

async function staffApiAccess(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (pathname.startsWith("/api/v1/session/")) return NextResponse.next();
  const original = readSessionFromCookieStore(request.cookies);
  const session = await validateStaffSession(original);
  if (session.preview && (["/api/v1/people", "/api/v1/vendor-profile", "/api/experiences/messaging/run"].includes(pathname) ||
      pathname.startsWith("/api/v1/demo-pricing/") || pathname.startsWith("/api/v1/financial/"))) {
    return NextResponse.json({ error: "Exit preview to use this account tool." }, { status: 403 });
  }
  if (original.staffEmail && !session.signedIn) {
    return NextResponse.json({ error: "This account no longer has access." }, { status: 401 });
  }
  if (isPublicApi(pathname, request.method)) return NextResponse.next();
  if (pathname === "/api/v1/customer") return NextResponse.next(); // Handler checks managed identity.
  if (session.signedIn && session.role === "customer") {
    return NextResponse.json({ error: "Staff access required." }, { status: 403 });
  }
  // Demo routes use account and finance grants rather than desk-operating permissions.
  if (pathname.startsWith("/api/v1/demo-pricing/") || pathname.startsWith("/api/v1/financial/")) return NextResponse.next();
  // People and vendor profiles enforce their own account and venture permissions.
  if (pathname === "/api/v1/people" || pathname === "/api/v1/vendor-profile") return NextResponse.next();
  if (!staffAuthRequired() && !session.preview) return NextResponse.next();
  if (!session.signedIn) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  if (session.appOwner || /^\/api\/experiences\/events\/[^/]+\/vendor-view$/.test(pathname)) return NextResponse.next();

  let venture: string = session.activeVenture;
  if (pathname.startsWith("/api/jade/")) venture = "diaz_ventures";
  if (/^\/api\/(?:bookings|rentals)(?:\/|$)/.test(pathname)) venture = "luminary";
  if (pathname.startsWith("/api/experiences/")) {
    venture = searchParams.get("desk") === "jade" &&
      /^\/api\/experiences\/(?:events|appearance|scorecard|calendar|consent|crm|registrations)(?:\/|$)/.test(pathname)
      ? "diaz_ventures" : "pampered_soul";
  }
  if (pathname === "/api/v1/dashboard" || pathname === "/api/v1/todos") {
    venture = searchParams.get("tenant") ?? (pathname === "/api/v1/dashboard" ? "luminary" : session.activeVenture);
  }
  return canOperateVenture(session, venture)
    ? NextResponse.next()
    : NextResponse.json({ error: "Sign in to the correct venture desk first." }, { status: 403 });
}

export async function middleware(request: NextRequest) {
  try {
    return await routeRequest(request);
  } catch {
    return new NextResponse("Could not verify account access. Try again shortly.", { status: 503 });
  }
}

async function routeRequest(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Also cover server actions and stale forms in other tabs.
  if (request.cookies.has(PREVIEW_COOKIE) && !["GET", "HEAD"].includes(request.method) &&
      pathname !== "/api/v1/session/preview" &&
      !(pathname === "/api/v1/session/role" && !readSessionFromCookieStore(request.cookies).preview) &&
      !(request.method === "POST" && /^\/api\/experiences\/events\/[^/]+\/quote$/.test(pathname))) {
    return NextResponse.json({ error: "Exit preview before making changes." }, { status: 403 });
  }
  if (pathname.startsWith("/api/")) return staffApiAccess(request);
  if (pathname.startsWith("/unsubscribe/marketing/")) return NextResponse.next();
  if (pathname === "/vendor/marketing") {
    const session = readSessionFromCookieStore(request.cookies);
    return session.preview || session.role === "customer" ? redirectTo(request, homeForSession(session)) : NextResponse.next();
  }

  for (const rule of LEGACY_REWRITES) {
    const match = pathname.match(rule.from);
    if (match) {
      const url = request.nextUrl.clone();
      url.pathname = rule.to(match);
      return NextResponse.redirect(url);
    }
  }

  // Explicit logout URL clears demo cookies and opens the Sign in gate.
  if (pathname === "/login" && request.nextUrl.searchParams.get("logout") === "1") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const response = NextResponse.redirect(url);
    response.cookies.set("stemworks_session", "", { path: "/", maxAge: 0 });
    response.cookies.delete(PREVIEW_COOKIE);
    response.cookies.set("stemworks_role", "", { path: "/", maxAge: 0 });
    response.cookies.set("stemworks-password-setup", "", { path: "/", maxAge: 0 });
    for (const { name } of request.cookies.getAll()) {
      if (name === MESSAGING_AUTH_COOKIE || name.startsWith(`${MESSAGING_AUTH_COOKIE}.`)) {
        response.cookies.set(name, "", { path: "/", maxAge: 0 });
      }
    }
    return response;
  }

  const original = readSessionFromCookieStore(request.cookies);
  const state = await validateStaffSession(original);
  if (original.staffEmail && !state.signedIn) return redirectTo(request, "/login?logout=1");

  if (!state.signedIn) {
    if (isPublicPath(pathname)) return NextResponse.next();
    return redirectTo(request, "/login");
  }

  // Locked venture users: `/` is the app-owner hub only — send them home. Use /login?logout=1 to leave.
  if (!state.appOwner && (pathname === "/" || pathname === "/login" ||
      (state.preview && (pathname === "/people" || pathname.startsWith("/account/"))))) {
    return redirectTo(request, homeForRole(state.role, state.activeVenture));
  }

  if (state.appOwner) {
    if (appOwnerAllowsPath(pathname)) return NextResponse.next();
    return redirectTo(request, homeForSession(state));
  }

  if (!roleAllowsPath(state.role, pathname, state.activeVenture)) {
    return redirectTo(request, homeForRole(state.role, state.activeVenture));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
