/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { notFound } from "next/navigation";

import { DeskNavLinks } from "@/components/shell/desk-nav";
import { getDemoSession } from "@/lib/auth/session";
import { canUseEventDesk } from "@/lib/experiences/event-scope";

const eventLinks = [
  { href: "/jade/events", label: "All events" },
  { href: "/jade/events/calendar", label: "Calendar" },
  { href: "/jade/events/guests", label: "Guests & check-in" },
];
const ownerLinks = [
  { href: "/jade/events/crm", label: "Event CRM" },
  { href: "/jade/events/scorecard", label: "Scorecard" },
  { href: "/jade/events/appearance", label: "Appearance" },
];

export default function JadeEventsLayout({ children }: { children: React.ReactNode }) {
  const session = getDemoSession();
  if (!canUseEventDesk(session, "jade")) notFound();
  const owner = canUseEventDesk(session, "jade", true);
  return (
    <div className="space-y-6">
      <DeskNavLinks
        label="Jade event tools"
        tone="jade"
        className="border-b border-emerald-900/15 pb-3"
        links={owner ? [...eventLinks, ...ownerLinks] : eventLinks}
      />
      {children}
    </div>
  );
}
