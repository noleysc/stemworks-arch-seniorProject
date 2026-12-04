/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";

import { prisma } from "@/lib/db";
import {
  APPOINTMENT_TIME_OPTIONS,
  appointmentWindowMinutes,
  parseTimeLabelToMinutes,
} from "@/lib/experiences/appointment-times";
import { PublicError } from "@/lib/experiences/errors";
import { ensurePamperedEvents } from "@/lib/tenancy";

export type DayHours = { open: string; close: string } | null;

/** Sunday=0 … Saturday=6. null means closed that day. */
export type WeeklyHours = Record<string, DayHours>;

export type SpaProviderRecord = {
  id: string;
  name: string;
  active: boolean;
  hours: WeeklyHours;
  sortOrder: number;
};

const dayHoursSchema = z
  .object({
    open: z.string().trim().min(1).max(40),
    close: z.string().trim().min(1).max(40),
  })
  .nullable();

export const weeklyHoursSchema = z.record(z.string(), dayHoursSchema);

export const upsertProviderSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, "Therapist name is required.").max(120),
  active: z.boolean().optional(),
  hours: weeklyHoursSchema.optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

/** Default desk hours: Mon–Sat 9–6, Sunday closed. */
export const DEFAULT_WEEKLY_HOURS: WeeklyHours = {
  "0": null,
  "1": { open: "9:00 AM", close: "6:00 PM" },
  "2": { open: "9:00 AM", close: "6:00 PM" },
  "3": { open: "9:00 AM", close: "6:00 PM" },
  "4": { open: "9:00 AM", close: "6:00 PM" },
  "5": { open: "9:00 AM", close: "6:00 PM" },
  "6": { open: "9:00 AM", close: "6:00 PM" },
};

const DEFAULT_PROVIDERS = [
  { name: "Tabatha", sortOrder: 0 },
  { name: "Morgan", sortOrder: 1 },
] as const;

export function parseWeeklyHours(raw: string | null | undefined): WeeklyHours {
  if (!raw) return { ...DEFAULT_WEEKLY_HOURS };
  try {
    const parsed = weeklyHoursSchema.parse(JSON.parse(raw));
    return { ...DEFAULT_WEEKLY_HOURS, ...parsed };
  } catch {
    return { ...DEFAULT_WEEKLY_HOURS };
  }
}

export function weekdayIndexForBusinessDate(appointmentOn: string): number {
  const [year, month, day] = appointmentOn.split("-").map(Number);
  if (!year || !month || !day) {
    throw new PublicError("Use a YYYY-MM-DD date.");
  }
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
}

export function dayHoursForDate(hours: WeeklyHours, appointmentOn: string): DayHours {
  const weekday = weekdayIndexForBusinessDate(appointmentOn);
  const key = String(weekday);
  return hours[key] === undefined ? DEFAULT_WEEKLY_HOURS[key] ?? null : hours[key];
}

/** True when the appointment window sits fully inside that day's open–close. */
export function windowFitsDayHours(
  day: DayHours,
  startsAtLabel: string,
  durationMinutes: number | null | undefined,
): boolean {
  if (!day) return false;
  const window = appointmentWindowMinutes(startsAtLabel, durationMinutes);
  const open = parseTimeLabelToMinutes(day.open);
  const close = parseTimeLabelToMinutes(day.close);
  if (!window || open == null || close == null) return false;
  if (close <= open) return false;
  return window.start >= open && window.end <= close;
}

export function openTimeLabelsForDay(day: DayHours): string[] {
  if (!day) return [];
  const open = parseTimeLabelToMinutes(day.open);
  const close = parseTimeLabelToMinutes(day.close);
  if (open == null || close == null || close <= open) return [];
  return APPOINTMENT_TIME_OPTIONS.filter((label) => {
    const start = parseTimeLabelToMinutes(label);
    return start != null && start >= open && start < close;
  });
}

function toRecord(row: {
  id: string;
  name: string;
  active: boolean;
  hoursJson: string;
  sortOrder: number;
}): SpaProviderRecord {
  return {
    id: row.id,
    name: row.name,
    active: row.active,
    hours: parseWeeklyHours(row.hoursJson),
    sortOrder: row.sortOrder,
  };
}

export async function ensureDefaultProviders() {
  const venture = await ensurePamperedEvents();
  const existing = await prisma.spaProvider.count({ where: { ventureId: venture.id } });
  if (existing > 0) return listProviders({ includeInactive: true });

  for (const seed of DEFAULT_PROVIDERS) {
    await prisma.spaProvider.create({
      data: {
        ventureId: venture.id,
        name: seed.name,
        active: true,
        hoursJson: JSON.stringify(DEFAULT_WEEKLY_HOURS),
        sortOrder: seed.sortOrder,
      },
    });
  }
  return listProviders({ includeInactive: true });
}

export async function listProviders(options?: { includeInactive?: boolean }) {
  const venture = await ensurePamperedEvents();
  await ensureDefaultProvidersSeedOnly(venture.id);
  const rows = await prisma.spaProvider.findMany({
    where: {
      ventureId: venture.id,
      ...(options?.includeInactive ? {} : { active: true }),
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map(toRecord);
}

async function ensureDefaultProvidersSeedOnly(ventureId: string) {
  const existing = await prisma.spaProvider.count({ where: { ventureId } });
  if (existing > 0) return;
  for (const seed of DEFAULT_PROVIDERS) {
    await prisma.spaProvider.create({
      data: {
        ventureId,
        name: seed.name,
        active: true,
        hoursJson: JSON.stringify(DEFAULT_WEEKLY_HOURS),
        sortOrder: seed.sortOrder,
      },
    });
  }
}

export async function getProviderByName(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const venture = await ensurePamperedEvents();
  await ensureDefaultProvidersSeedOnly(venture.id);
  const rows = await prisma.spaProvider.findMany({ where: { ventureId: venture.id } });
  const row = rows.find((item) => item.name.trim().toLowerCase() === trimmed.toLowerCase());
  return row ? toRecord(row) : null;
}

export async function upsertProvider(raw: z.input<typeof upsertProviderSchema>) {
  const input = upsertProviderSchema.parse(raw);
  const venture = await ensurePamperedEvents();
  await ensureDefaultProvidersSeedOnly(venture.id);
  const hoursJson = JSON.stringify(input.hours ?? DEFAULT_WEEKLY_HOURS);

  if (input.id) {
    const existing = await prisma.spaProvider.findFirst({
      where: { id: input.id, ventureId: venture.id },
    });
    if (!existing) throw new PublicError("That therapist was not found.");
    const updated = await prisma.spaProvider.update({
      where: { id: existing.id },
      data: {
        name: input.name.trim(),
        active: input.active ?? existing.active,
        hoursJson: input.hours ? hoursJson : existing.hoursJson,
        sortOrder: input.sortOrder ?? existing.sortOrder,
      },
    });
    return toRecord(updated);
  }

  const created = await prisma.spaProvider.create({
    data: {
      ventureId: venture.id,
      name: input.name.trim(),
      active: input.active ?? true,
      hoursJson,
      sortOrder: input.sortOrder ?? 99,
    },
  });
  return toRecord(created);
}

/**
 * When a known active provider is named, the slot must fall inside their weekly hours.
 * Unknown free-text labels are allowed (import / walk-in) without hours enforcement.
 */
export async function assertProviderHours(input: {
  therapistLabel?: string | null;
  appointmentOn: string;
  startsAtLabel: string;
  durationMinutes: number | null | undefined;
}) {
  const name = input.therapistLabel?.trim();
  if (!name) return;

  const provider = await getProviderByName(name);
  if (!provider) return;
  if (!provider.active) {
    throw new PublicError(`${provider.name} is not accepting appointments right now.`);
  }

  const day = dayHoursForDate(provider.hours, input.appointmentOn);
  if (!day) {
    throw new PublicError(`${provider.name} is closed on that date. Choose another day or therapist.`);
  }
  if (!windowFitsDayHours(day, input.startsAtLabel, input.durationMinutes)) {
    throw new PublicError(
      `${provider.name} is open ${day.open}–${day.close} that day. Choose a time inside those hours.`,
    );
  }
}

export async function availableTimesForProvider(input: {
  therapistLabel?: string | null;
  appointmentOn: string;
  durationMinutes?: number | null;
}) {
  const name = input.therapistLabel?.trim();
  if (!name) {
    return [...APPOINTMENT_TIME_OPTIONS];
  }
  const provider = await getProviderByName(name);
  if (!provider || !provider.active) {
    return [...APPOINTMENT_TIME_OPTIONS];
  }
  const day = dayHoursForDate(provider.hours, input.appointmentOn);
  const labels = openTimeLabelsForDay(day);
  if (input.durationMinutes == null) return labels;
  return labels.filter((label) => windowFitsDayHours(day, label, input.durationMinutes));
}
