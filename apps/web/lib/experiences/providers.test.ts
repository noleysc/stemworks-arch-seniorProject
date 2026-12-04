/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_WEEKLY_HOURS,
  assertProviderHours,
  dayHoursForDate,
  listProviders,
  openTimeLabelsForDay,
  upsertProvider,
  windowFitsDayHours,
} from "@/lib/experiences/providers";

test("default providers seed and Sunday is closed", async () => {
  const providers = await listProviders();
  assert.ok(providers.some((row) => row.name === "Tabatha"));
  assert.equal(dayHoursForDate(DEFAULT_WEEKLY_HOURS, "2026-12-27"), null); // Sunday
  assert.ok(dayHoursForDate(DEFAULT_WEEKLY_HOURS, "2026-12-28")); // Monday
});

test("open time labels respect day hours", () => {
  const day = { open: "10:00 AM", close: "2:00 PM" };
  const labels = openTimeLabelsForDay(day);
  assert.deepEqual(labels, ["10:00 AM", "11:00 AM", "12:00 PM", "1:00 PM"]);
  assert.equal(windowFitsDayHours(day, "1:00 PM", 80), false); // ends 2:20, close 2:00
  assert.equal(windowFitsDayHours(day, "1:00 PM", 50), true);
  assert.equal(windowFitsDayHours(day, "11:00 AM", 50), true);
});

test("named provider rejects Sunday and accepts weekday hours", async () => {
  await listProviders();

  await assert.rejects(
    () =>
      assertProviderHours({
        therapistLabel: "Tabatha",
        appointmentOn: "2026-12-27",
        startsAtLabel: "10:00 AM",
        durationMinutes: 50,
      }),
    /closed/i,
  );

  await assertProviderHours({
    therapistLabel: "Tabatha",
    appointmentOn: "2026-12-28",
    startsAtLabel: "10:00 AM",
    durationMinutes: 50,
  });
});

test("staff can shorten a therapist Saturday hours", async () => {
  const providers = await listProviders({ includeInactive: true });
  const tabatha = providers.find((row) => row.name === "Tabatha");
  assert.ok(tabatha);
  const originalHours = tabatha.hours;

  const updated = await upsertProvider({
    id: tabatha.id,
    name: "Tabatha",
    active: true,
    hours: {
      ...tabatha.hours,
      "6": { open: "10:00 AM", close: "1:00 PM" },
    },
  });

  assert.deepEqual(updated.hours["6"], { open: "10:00 AM", close: "1:00 PM" });

  await assert.rejects(
    () =>
      assertProviderHours({
        therapistLabel: "Tabatha",
        appointmentOn: "2026-12-26", // Saturday
        startsAtLabel: "2:00 PM",
        durationMinutes: 50,
      }),
    /open/i,
  );

  await upsertProvider({
    id: tabatha.id,
    name: "Tabatha",
    active: true,
    hours: originalHours,
  });
});
