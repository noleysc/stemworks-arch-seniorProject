/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { prisma } from "@/lib/db";
import { isPreviewRequest } from "@/lib/auth/session";

export const TENANTS = {
  luminary: {
    key: "luminary",
    name: "Luminary Hotel & Co.",
    planTier: "internal",
  },
  diaz: {
    key: "diaz_ventures",
    name: "Diaz Ventures LLC",
    planTier: "internal",
  },
  pampered: {
    key: "pampered_soul",
    name: "The Pampered Soul",
    planTier: "internal",
  },
} as const;

export const JADE_FLOWERS = {
  key: "jade_flowers",
  name: "Jade Flowers",
  type: "product_brand",
  prefixCode: "JF",
  colorToken: "jade",
  statusLabel: "Active revenue",
} as const;

export const JADE_EXPERIENCES = {
  key: "jade_experiences",
  name: "Jade Experiences",
  type: "event_production",
  prefixCode: "JE",
  colorToken: "experiences",
  statusLabel: "Event production active",
} as const;

export const JADE_HAVEN = {
  key: "jade_haven",
  name: "Jade Haven",
  type: "wellness_hospitality",
  prefixCode: "JH",
  colorToken: "haven",
  statusLabel: "Pre-revenue · Development phase",
} as const;

/** DB key stays `pampered_events` for stable prefixes; display is the spa business. */
export const PAMPERED_SOUL = {
  key: "pampered_events",
  name: "The Pampered Soul",
  type: "wellness_hospitality",
  prefixCode: "PS",
  colorToken: "experiences",
  statusLabel: "Spa & experiences desk",
} as const;

/** @deprecated Use PAMPERED_SOUL — kept for older imports. */
export const PAMPERED_EVENTS = PAMPERED_SOUL;

export async function ensureTenant(key: keyof typeof TENANTS) {
  const seed = TENANTS[key];
  if (isPreviewRequest()) {
    return await prisma.tenant.findUnique({ where: { key: seed.key } }) ??
      { ...seed, id: `preview:${seed.key}`, isActive: true, createdAt: new Date() };
  }
  return prisma.tenant.upsert({
    where: { key: seed.key },
    update: { name: seed.name, planTier: seed.planTier, isActive: true },
    create: { ...seed, isActive: true },
  });
}

async function ensureVenture(
  tenantKey: keyof typeof TENANTS,
  seed: {
    key: string;
    name: string;
    type: string;
    prefixCode: string;
    colorToken: string;
    statusLabel: string;
  },
) {
  const tenant = await ensureTenant(tenantKey);
  if (isPreviewRequest()) {
    return await prisma.venture.findUnique({ where: { tenantId_key: { tenantId: tenant.id, key: seed.key } } }) ??
      { ...seed, id: `preview:${seed.key}`, tenantId: tenant.id, createdAt: new Date() };
  }
  return prisma.venture.upsert({
    where: { tenantId_key: { tenantId: tenant.id, key: seed.key } },
    update: {
      name: seed.name,
      type: seed.type,
      prefixCode: seed.prefixCode,
      colorToken: seed.colorToken,
      statusLabel: seed.statusLabel,
    },
    create: { tenantId: tenant.id, ...seed },
  });
}

export async function ensureJadeFlowers() {
  return ensureVenture("diaz", JADE_FLOWERS);
}

export async function ensureJadeExperiences() {
  return ensureVenture("diaz", JADE_EXPERIENCES);
}

export async function ensureJadeHaven() {
  return ensureVenture("diaz", JADE_HAVEN);
}

export async function ensurePamperedSoul() {
  return ensureVenture("pampered", PAMPERED_SOUL);
}

/** @deprecated Use ensurePamperedSoul. */
export async function ensurePamperedEvents() {
  return ensurePamperedSoul();
}
