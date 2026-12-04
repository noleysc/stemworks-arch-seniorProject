/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { listAppointments } from "@/lib/experiences/appointments";
import type { CalendarItem } from "@/lib/experiences/calendar-shared";
import { listExperienceEvents } from "@/lib/experiences/events";
import { prisma } from "@/lib/db";

export type { CalendarItem } from "@/lib/experiences/calendar-shared";
export { buildMonthGrid, monthBounds } from "@/lib/experiences/calendar-shared";

export async function listCalendarItems(from: string, to: string): Promise<CalendarItem[]> {
  const [events, appointments, registrations] = await Promise.all([
    listExperienceEvents(),
    listAppointments({ from, to }),
    prisma.eventRegistration.findMany({
      where: {
        status: { not: "cancelled" },
        event: {
          startsOn: { gte: from, lte: to },
          status: { in: ["open", "full", "completed"] },
        },
      },
      include: {
        guest: true,
        event: true,
        tier: true,
      },
      orderBy: [{ createdAt: "asc" }],
    }),
  ]);

  const items: CalendarItem[] = [];

  for (const event of events) {
    if (event.startsOn < from || event.startsOn > to) continue;
    if (event.status === "cancelled") continue;
    items.push({
      id: `event-${event.id}`,
      kind: "event",
      date: event.startsOn,
      timeLabel: event.startsAtLabel,
      title: event.title,
      detail: `${event.ticketCount}/${event.capacity} tickets · ${event.statusLabel}`,
      href: `/thepamperedsoul/${event.slug}`,
      status: event.status,
    });
  }

  for (const appointment of appointments) {
    const bits = [
      appointment.clientName,
      appointment.therapistLabel ? `with ${appointment.therapistLabel}` : null,
      appointment.confirmationCode,
    ].filter(Boolean);
    items.push({
      id: `appt-${appointment.id}`,
      kind: "appointment",
      date: appointment.appointmentOn,
      timeLabel: appointment.startsAtLabel,
      title: appointment.serviceTitle,
      detail: bits.join(" · "),
      href: "/thepamperedsoul/bookings",
      status: appointment.status,
    });
  }

  for (const registration of registrations) {
    items.push({
      id: `guest-${registration.id}`,
      kind: "ticketed_guest",
      date: registration.event.startsOn,
      timeLabel: registration.event.startsAtLabel,
      title: registration.guest.fullName,
      detail: `${registration.event.title}${registration.tier ? ` · ${registration.tier.label}` : ""} · ${registration.ticketQuantity} ticket${registration.ticketQuantity === 1 ? "" : "s"}`,
      href: `/thepamperedsoul/${registration.event.slug}`,
      status: registration.status,
    });
  }

  return items.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    return (a.timeLabel ?? "").localeCompare(b.timeLabel ?? "");
  });
}
