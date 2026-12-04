/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";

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

export function parseWeeklyHours(raw: string | null | undefined): WeeklyHours {
  if (!raw) return { ...DEFAULT_WEEKLY_HOURS };
  try {
    const parsed = weeklyHoursSchema.parse(JSON.parse(raw));
    return { ...DEFAULT_WEEKLY_HOURS, ...parsed };
  } catch {
    return { ...DEFAULT_WEEKLY_HOURS };
  }
}
