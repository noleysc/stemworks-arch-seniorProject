/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";
import { redirect } from "next/navigation";

import { CrmBoard } from "@/components/experiences/crm-board";
import { businessNameFromKey } from "@/lib/experiences/catalog";
import { listCrmContacts } from "@/lib/experiences/crm";
import { liveMessagingAuthRequired, messagingIdentity } from "@/lib/experiences/messaging-auth";
import { cn } from "@/lib/utils";
import { EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { canUseEventDesk } from "@/lib/experiences/event-scope";
import { getDemoSession } from "@/lib/auth/session";

const FALLBACK_BUSINESS_KEYS = ["jade_haven", "jade_flowers", "charcuterie_co"];

export async function EventCrmPage({ desk, selectedBusiness }: { desk: EventDesk; selectedBusiness?: string }) {
  const config = EVENT_DESKS[desk];
  const messaging = config.spa ? "/vendor/marketing" : "/vendor/marketing?desk=jade";
  if (!canUseEventDesk(getDemoSession(), desk, true)) redirect(config.events);
  if (liveMessagingAuthRequired(desk) && !(await messagingIdentity(desk))?.operator) redirect(messaging);
  const business = selectedBusiness?.trim() || "";
  const allContacts = await listCrmContacts(undefined, desk);
  const names = new Map(allContacts.map((contact) => [contact.businessKey, contact.businessName]));
  const businesses = Array.from(names, ([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
  const contacts = business ? allContacts.filter((contact) => contact.businessKey === business) : allContacts;
  const filters = [{ key: "", name: "All businesses" }, ...businesses];

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <h1 className="font-display text-4xl text-slate-950">Private business CRM</h1>
        <Link href={messaging} className="mt-3 inline-block text-sm font-medium underline underline-offset-4">Send marketing email</Link>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Contacts appear here only after a guest opts in to hear from that business when they register.
        </p>
      </div>
      {businesses.length > 0 ? (
        <nav aria-label="Filter by business" className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const active = filter.key === business;
            return (
              <Link
                key={filter.key || "all"}
                href={`${config.base}/crm${filter.key ? `?business=${encodeURIComponent(filter.key)}` : ""}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm transition",
                  active
                    ? "bg-slate-950 text-white"
                    : "border border-slate-900/15 bg-white/80 text-slate-800 hover:border-slate-900/40",
                )}
              >
                {filter.name}
              </Link>
            );
          })}
        </nav>
      ) : null}
      <CrmBoard
        contacts={contacts}
        businesses={
          businesses.length > 0
            ? businesses
            : (config.spa ? FALLBACK_BUSINESS_KEYS : [config.businessKey]).map((key) => ({ key, name: businessNameFromKey(key) }))
        }
        businessFilter={business}
        desk={desk}
      />
    </div>
  );
}
