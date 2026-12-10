/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";

import { isAppRole, type AppRole } from "@/lib/auth/roles";
import { isVentureKey, type VentureKey } from "@/lib/auth/ventures";
import type { DemoSessionState } from "@/lib/auth/session";

const membershipSchema = z.union([
  z.object({
    appOwner: z.literal(true),
    activeVenture: z.string().optional(),
  }),
  z.object({
    appOwner: z.literal(false).optional(),
    venture: z.string(),
    role: z.string(),
  }),
]);

export type StaffMembership =
  | { appOwner: true; activeVenture: VentureKey }
  | { appOwner: false; venture: VentureKey; role: AppRole };

export function staffAuthRequired(): boolean {
  return process.env.STAFF_AUTH_REQUIRED === "true";
}

export function demoLoginAllowed(): boolean {
  const configured = process.env.ALLOW_DEMO_LOGIN;
  return configured === undefined ? !staffAuthRequired() : configured === "true";
}

export function parseStaffMemberships(
  raw = process.env.STAFF_MEMBERSHIPS ?? "",
): Record<string, StaffMembership> {
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

  const out: Record<string, StaffMembership> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const emailKey = key.trim().toLowerCase();
    if (!emailKey.includes("@")) continue;
    const result = membershipSchema.safeParse(value);
    if (!result.success) continue;
    if ("appOwner" in result.data && result.data.appOwner === true) {
      const venture = result.data.activeVenture;
      out[emailKey] = {
        appOwner: true,
        activeVenture: isVentureKey(venture) ? venture : "pampered_soul",
      };
      continue;
    }
    if (!("venture" in result.data) || !("role" in result.data)) continue;
    if (!isVentureKey(result.data.venture) || !isAppRole(result.data.role)) continue;
    out[emailKey] = {
      appOwner: false,
      venture: result.data.venture,
      role: result.data.role,
    };
  }
  return out;
}

export function membershipForEmail(email: string): StaffMembership | null {
  const key = email.trim().toLowerCase();
  if (!key) return null;
  const memberships = parseStaffMemberships();
  return Object.hasOwn(memberships, key) ? memberships[key] : null;
}

export function sessionFromMembership(membership: StaffMembership): DemoSessionState {
  if (membership.appOwner) {
    return {
      signedIn: true,
      appOwner: true,
      activeVenture: membership.activeVenture,
      role: "owner",
    };
  }
  return {
    signedIn: true,
    appOwner: false,
    activeVenture: membership.venture,
    role: membership.role,
  };
}
