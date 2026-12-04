/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

type SwitcherEvent = { slug: string; title: string; startsOn: string; status: string };

/** Lets desk pages that show one event at a time (guest list, scorecard) move between events. */
export function EventSwitcher({
  events,
  activeSlug,
  basePath,
}: {
  events: SwitcherEvent[];
  activeSlug: string;
  basePath: string;
}) {
  const choices = events.filter((event) => event.status !== "draft" || event.slug === activeSlug);
  if (choices.length < 2) return null;

  return (
    <nav aria-label="Choose an event" className="flex flex-wrap gap-2">
      {choices.map((event) => {
        const active = event.slug === activeSlug;
        return (
          <Link
            key={event.slug}
            href={`${basePath}?event=${encodeURIComponent(event.slug)}`}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 text-sm transition",
              active
                ? "bg-slate-950 text-white"
                : "border border-slate-900/15 bg-white/80 text-slate-800 hover:border-slate-900/40",
            )}
          >
            {event.title}
            <span className={cn("ml-2 text-xs", active ? "text-slate-300" : "text-slate-600")}>
              {formatDate(event.startsOn)}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
