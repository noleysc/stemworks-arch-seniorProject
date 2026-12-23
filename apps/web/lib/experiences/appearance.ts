/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { prisma } from "@/lib/db";
import {
  DEFAULT_SPA_APPEARANCE,
  appearanceInputSchema,
  isFontKey,
  isHexColor,
  isSurfaceStyle,
  type AppearanceInput,
  type SpaAppearance,
} from "@/lib/experiences/appearance-theme";
import { PublicError } from "@/lib/experiences/errors";
import { DEFAULT_EVENT_DESK, EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { eventVenture } from "@/lib/experiences/event-scope";
import { JADE_EXPERIENCES, PAMPERED_SOUL } from "@/lib/tenancy";

/** Server-side persistence for the spa's guest look. Theme math lives in `appearance-theme`. */

export async function getSpaAppearance(desk: EventDesk = DEFAULT_EVENT_DESK): Promise<SpaAppearance> {
  const venture = desk === "jade"
    ? { key: JADE_EXPERIENCES.key, tenant: { key: "diaz_ventures" } }
    : { key: PAMPERED_SOUL.key, tenant: { key: "pampered_soul" } };
  const row = await prisma.ventureAppearance.findFirst({ where: { venture } });
  return row ? toAppearance(row) : defaultAppearance(desk);
}

function defaultAppearance(desk: EventDesk): SpaAppearance {
  if (desk === "jade") return {
    ...DEFAULT_SPA_APPEARANCE, brandName: EVENT_DESKS.jade.name,
    tagline: null, logoUrl: null, brandColor: "#125645", accentColor: "#D8BC7A",
    showServiceIcons: false, showServiceDetails: false,
  };
  return { ...DEFAULT_SPA_APPEARANCE };
}

export async function updateSpaAppearance(raw: AppearanceInput, desk: EventDesk = DEFAULT_EVENT_DESK): Promise<SpaAppearance> {
  const input = appearanceInputSchema.parse(raw);
  const venture = await eventVenture(desk);
  const data = {
    brandName: input.brandName,
    tagline: emptyToNull(input.tagline),
    logoUrl: emptyToNull(input.logoUrl),
    brandColor: input.brandColor.toUpperCase(),
    accentColor: input.accentColor.toUpperCase(),
    fontKey: input.fontKey,
    inviteSurface: input.inviteSurface,
    bookingSurface: input.bookingSurface,
    bookingHeadline: emptyToNull(input.bookingHeadline),
    bookingIntro: emptyToNull(input.bookingIntro),
    showServiceIcons: input.showServiceIcons,
    showServiceDetails: input.showServiceDetails,
  };
  const row = await prisma.ventureAppearance.upsert({
    where: { ventureId: venture.id },
    update: data,
    create: { ventureId: venture.id, ...data },
  });
  return toAppearance(row);
}

/** Restores the built-in look. */
export async function resetSpaAppearance(desk: EventDesk = DEFAULT_EVENT_DESK): Promise<SpaAppearance> {
  const venture = await eventVenture(desk);
  await prisma.ventureAppearance.deleteMany({ where: { ventureId: venture.id } });
  return defaultAppearance(desk);
}

export function requireOwnerAppearanceAccess(canEdit: boolean) {
  if (!canEdit) throw new PublicError("Only the spa owner can change the guest appearance.", 403);
}

function toAppearance(row: {
  brandName: string;
  tagline: string | null;
  logoUrl: string | null;
  brandColor: string;
  accentColor: string;
  fontKey: string;
  inviteSurface: string;
  bookingSurface: string;
  bookingHeadline: string | null;
  bookingIntro: string | null;
  showServiceIcons: boolean;
  showServiceDetails: boolean;
}): SpaAppearance {
  const fallback = DEFAULT_SPA_APPEARANCE;
  return {
    brandName: row.brandName || fallback.brandName,
    tagline: row.tagline,
    logoUrl: row.logoUrl,
    brandColor: isHexColor(row.brandColor) ? row.brandColor : fallback.brandColor,
    accentColor: isHexColor(row.accentColor) ? row.accentColor : fallback.accentColor,
    fontKey: isFontKey(row.fontKey) ? row.fontKey : fallback.fontKey,
    inviteSurface: isSurfaceStyle(row.inviteSurface) ? row.inviteSurface : fallback.inviteSurface,
    bookingSurface: isSurfaceStyle(row.bookingSurface) ? row.bookingSurface : fallback.bookingSurface,
    bookingHeadline: row.bookingHeadline || fallback.bookingHeadline,
    bookingIntro: row.bookingIntro || fallback.bookingIntro,
    showServiceIcons: row.showServiceIcons,
    showServiceDetails: row.showServiceDetails,
  };
}

function emptyToNull(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
