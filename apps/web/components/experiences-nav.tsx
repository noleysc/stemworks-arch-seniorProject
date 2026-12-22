/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { DeskNav } from "@/components/shell/desk-nav";
import type { AppRole } from "@/lib/auth/roles";

const desk = "/thepamperedsoul";
const operations = [
  { href: desk, label: "Today", exact: true },
  { href: `${desk}/events`, label: "Events" },
  { href: `${desk}/calendar`, label: "Calendar" },
  { href: `${desk}/bookings`, label: "Bookings" },
  { href: `${desk}/daysheet`, label: "Day sheet" },
  { href: `${desk}/providers`, label: "Therapists" },
  { href: `${desk}/clients`, label: "Clients" },
  { href: `${desk}/gift-cards`, label: "Gift cards" },
  { href: `${desk}/guests`, label: "Guests" },
];
const ownerLinks = [
  { href: `${desk}/crm`, label: "CRM" },
  { href: `${desk}/scorecard`, label: "Scorecard" },
  { href: `${desk}/appearance`, label: "Appearance" },
];

export function ExperiencesNav({ role }: { role: AppRole }) {
  const links = role === "owner" ? [...operations, ...ownerLinks] : role === "employee" ? operations : [];
  return (
    <DeskNav
      name="Pampered Soul"
      title="Spa desk"
      label="Pampered Soul desk navigation"
      tone="spa"
      links={links}
      fallbackHref={`${desk}/events`}
    />
  );
}
