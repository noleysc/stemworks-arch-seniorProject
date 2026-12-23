/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SetAllCookies } from "@supabase/ssr";

import { accountSession, enrollCustomer, importExistingMember, memberByEmail, setupCookieName, setupMaxAge, setupProof } from "@/lib/auth/accounts";
import { z } from "zod";
import { customerContact } from "@/lib/customer";
import { prisma } from "@/lib/db";
import { accountError, requireSameOrigin } from "@/lib/auth/account-response";
import { getAppOwnerDefinition, getRole, homeForRole, isAppRole, listRoles, type AppRole } from "@/lib/auth/roles";
import {
  demoLoginAllowed,
  membershipForEmail,
  sessionFromMembership,
  staffAuthRequired,
} from "@/lib/auth/staff-memberships";
import {
  ROLE_COOKIE,
  PREVIEW_COOKIE,
  SESSION_COOKIE,
  homeForSession,
  readSessionFromRequest,
  roleCookieOptions,
  sessionCookieOptions,
  staffSessionSecret,
  validateStaffSession,
  type DemoSessionState,
} from "@/lib/auth/session";
import { isVentureKey, listVentures, type VentureKey } from "@/lib/auth/ventures";
import { messagingAuth } from "@/lib/experiences/messaging-auth";
import { getSupabaseServiceRoleKey, isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

function writeSession(response: NextResponse, state: DemoSessionState) {
  response.cookies.delete(PREVIEW_COOKIE);
  const session = sessionCookieOptions(state);
  response.cookies.set(session.name, session.value, {
    httpOnly: session.httpOnly,
    secure: session.secure,
    sameSite: session.sameSite,
    path: session.path,
    maxAge: session.maxAge,
  });
  if (state.staffEmail) {
    response.cookies.set(ROLE_COOKIE, "", { path: "/", maxAge: 0 });
    return;
  }
  const legacy = roleCookieOptions(state.appOwner ? "owner" : state.role);
  response.cookies.set(legacy.name, legacy.value, {
    httpOnly: legacy.httpOnly,
    sameSite: legacy.sameSite,
    path: legacy.path,
    maxAge: legacy.maxAge,
  });
}

async function clearSession(response: NextResponse) {
  response.cookies.delete(PREVIEW_COOKIE);
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  response.cookies.set(ROLE_COOKIE, "", { path: "/", maxAge: 0 });
  response.cookies.set(setupCookieName, "", { path: "/", maxAge: 0 });
  try {
    await messagingAuth()?.auth.signOut({ scope: "local" });
  } catch {
    // The desk session is cleared even if Supabase is unavailable.
  }
}

function sessionPayload(state: DemoSessionState) {
  const definition = state.appOwner
    ? getAppOwnerDefinition(state.activeVenture)
    : getRole(state.role, state.activeVenture);
  return {
    signedIn: state.signedIn,
    appOwner: state.appOwner,
    locked: state.signedIn && !state.appOwner && state.role !== "customer",
    activeVenture: state.activeVenture,
    role: state.role,
    homeHref: homeForSession(state),
    persona: definition.persona,
    ventureName: definition.ventureName,
    label: definition.label,
  };
}

export async function GET(request: Request) {
  const state = await validateStaffSession(readSessionFromRequest(request));
  return NextResponse.json({
    ...sessionPayload(state),
    staffAuthRequired: staffAuthRequired(),
    demoLoginAllowed: demoLoginAllowed(),
    supabaseConfigured: isSupabaseConfigured() && Boolean(staffSessionSecret()),
    customerSignup: isSupabaseConfigured() && Boolean(getSupabaseServiceRoleKey()),
    ventures: listVentures(),
    roles: listRoles(state.activeVenture).map((item) => ({
      key: item.key,
      label: item.label,
      summary: item.summary,
      homeHref: item.homeHref,
      kernelHint: item.kernelHint,
      persona: item.persona,
      ventureName: item.ventureName,
    })),
  });
}

type Body = {
  action?: string;
  role?: string;
  venture?: string;
  activeVenture?: string;
  email?: string;
  password?: string;
};

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
  } catch (error) {
    return accountError(error);
  }
  let body: Body = {};
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Send a JSON body with an action." }, { status: 400 });
  }

  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send a JSON body with an action." }, { status: 400 });
  const action = body.action ?? (body.role || body.venture ? "login" : undefined);

  if (action === "logout") {
    const response = NextResponse.json({ ok: true, homeHref: "/login" });
    await clearSession(response);
    return response;
  }

  if (action === "signup_customer") {
    try {
      const input = customerContact.extend({
        email: z.string().trim().email().toLowerCase(), password: z.string().min(10).max(128),
      }).parse(body);
      const auth = messagingAuth(() => {});
      if (!auth || !getSupabaseServiceRoleKey()) {
        return NextResponse.json({ error: "Customer sign-up is unavailable." }, { status: 503 });
      }
      if (!membershipForEmail(input.email) && !await memberByEmail(input.email)) {
        const { error } = await auth.auth.signUp({
          email: input.email, password: input.password,
          options: { data: { stemworks_customer: true, fullName: input.fullName, phone: input.phone } },
        });
        if (error && error.code !== "user_already_exists") {
          return NextResponse.json({ error: "Couldn’t create an account. Check your password or try again later." }, { status: 400 });
        }
      }
      return NextResponse.json({ checkEmail: true });
    } catch (error) {
      return accountError(error);
    }
  }

  if (action === "login_staff") {
    if (!isSupabaseConfigured() || !staffSessionSecret()) {
      return NextResponse.json({ error: "Staff sign-in is not configured yet." }, { status: 503 });
    }
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) {
      return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
    }
    const denied = () => NextResponse.json({ error: "That email and password didn’t work." }, { status: 401 });
    try {
      const managed = Boolean(getSupabaseServiceRoleKey());
      let member = managed ? await memberByEmail(email) : null;
      const startedPending = member?.status === "pending";
      const membership = membershipForEmail(email);
      if (!managed && !membership) return denied();
      if (member?.status === "revoked" || member?.status === "provisioning") return denied();
      let freshCookies: Parameters<SetAllCookies>[0] = [];
      const supabase = messagingAuth((values) => { freshCookies = values; });
      if (!supabase) return NextResponse.json({ error: "Staff sign-in is not configured yet." }, { status: 503 });
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || data.user?.email?.trim().toLowerCase() !== email || !data.session) {
        return denied();
      }
      if (!data.user?.email_confirmed_at && !data.user?.confirmed_at) {
        await supabase.auth.signOut({ scope: "local" });
        return NextResponse.json({ error: "Confirm your email before signing in." }, { status: 403 });
      }
      if (managed) {
        if (!member && !membership) {
          if (data.user.user_metadata?.stemworks_customer !== true) return denied();
          member = await enrollCustomer(email, data.user.id);
        } else {
          member = (await memberByEmail(email)) ?? await importExistingMember(email);
        }
        if (!member || member.auth_id !== data.user.id) return denied();
        if (member.status === "pending") {
          await supabase.auth.signOut({ scope: "local" });
          const response = NextResponse.json({ homeHref: "/login/setup" });
          await clearSession(response);
          response.cookies.set(setupCookieName, setupProof(data.user.id), {
            path: "/", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: setupMaxAge,
          });
          return response;
        }
        if (member.status !== "active" || startedPending) return denied();
        if (member.role === "customer") {
          const contact = customerContact.safeParse(data.user.user_metadata);
          if (contact.success) await prisma.customerProfile.upsert({
            where: { authId: data.user.id }, update: {}, create: { authId: data.user.id, ...contact.data },
          });
        }
      }
      const next = member ? accountSession(member, data.user.id) :
        membership ? { ...sessionFromMembership(membership), staffEmail: email } : null;
      if (!next) return denied();
      const response = NextResponse.json(sessionPayload(next));
      for (const { name, value, options } of freshCookies) cookies().set(name, value, options);
      response.cookies.set(setupCookieName, "", { path: "/", maxAge: 0 });
      writeSession(response, next);
      return response;
    } catch {
      return NextResponse.json({ error: "Staff sign-in is temporarily unavailable." }, { status: 503 });
    }
  }

  if (action === "login_app_owner") {
    if (!demoLoginAllowed()) {
      return NextResponse.json({ error: "Use staff email sign-in on this deployment." }, { status: 403 });
    }
    const venture: VentureKey = isVentureKey(body.venture ?? body.activeVenture)
      ? ((body.venture ?? body.activeVenture) as VentureKey)
      : "luminary";
    const next: DemoSessionState = {
      signedIn: true,
      appOwner: true,
      activeVenture: venture,
      role: "owner",
    };
    const response = NextResponse.json(sessionPayload(next));
    writeSession(response, next);
    return response;
  }

  if (action === "switch_venture") {
    const state = await validateStaffSession(readSessionFromRequest(request));
    if (!state.signedIn || !state.appOwner) {
      return NextResponse.json({ error: "Only Stemworks app ownership can switch ventures." }, { status: 403 });
    }
    if (!isVentureKey(body.venture ?? body.activeVenture)) {
      return NextResponse.json({ error: "Choose a venture." }, { status: 400 });
    }
    const nextVenture = (body.venture ?? body.activeVenture) as VentureKey;
    const next: DemoSessionState = {
      ...state,
      activeVenture: nextVenture,
      role: "owner",
    };
    const response = NextResponse.json({
      ...sessionPayload(next),
      homeHref: listVentures().find((item) => item.key === nextVenture)?.deskHref ?? "/",
    });
    writeSession(response, next);
    return response;
  }

  if (action === "login") {
    if (!demoLoginAllowed()) {
      return NextResponse.json({ error: "Use staff email sign-in on this deployment." }, { status: 403 });
    }
    if (!isVentureKey(body.venture ?? body.activeVenture)) {
      return NextResponse.json({ error: "Choose a venture first." }, { status: 400 });
    }
    if (!isAppRole(body.role)) {
      return NextResponse.json({ error: "Choose owner, employee, customer, or vendor." }, { status: 400 });
    }
    const venture = (body.venture ?? body.activeVenture) as VentureKey;
    const role = body.role as AppRole;
    const next: DemoSessionState = {
      signedIn: true,
      appOwner: false,
      activeVenture: venture,
      role,
    };
    const response = NextResponse.json({
      ...sessionPayload(next),
      homeHref: homeForRole(role, venture),
    });
    writeSession(response, next);
    return response;
  }

  return NextResponse.json(
    { error: "Use action login, login_staff, login_app_owner, switch_venture, or logout." },
    { status: 400 },
  );
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true, homeHref: "/login" });
  await clearSession(response);
  return response;
}
