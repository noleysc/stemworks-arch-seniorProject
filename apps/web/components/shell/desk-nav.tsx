/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { activeNavigationHref, navigationCurrent, type NavigationLink } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const colors = {
  jade: {
    border: "border-emerald-900/10", title: "text-emerald-950", subtitle: "text-emerald-900/70",
    active: "bg-emerald-950 text-white", inactive: "text-emerald-950/80 hover:bg-emerald-900/5",
  },
  spa: {
    border: "border-slate-900/10", title: "text-slate-950", subtitle: "text-slate-500",
    active: "bg-slate-950 text-white", inactive: "text-slate-700 hover:bg-slate-900/5",
  },
  neutral: {
    border: "border-stone-900/10", title: "text-stone-950", subtitle: "text-stone-500",
    active: "bg-stone-950 text-white", inactive: "text-stone-700 hover:bg-stone-900/5",
  },
};

type DeskLinksProps = {
  links: readonly NavigationLink[];
  label: string;
  tone?: keyof typeof colors;
  fallbackHref?: string;
  className?: string;
};

export function DeskNavLinks({ links, label, tone = "neutral", fallbackHref, className }: DeskLinksProps) {
  const pathname = usePathname();
  const activeHref = activeNavigationHref(pathname, links, fallbackHref);
  if (!links.length) return null;

  return (
    <nav aria-label={label} className={cn("flex min-w-0 gap-1 overflow-x-auto p-1", className)}>
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={navigationCurrent(pathname, link.href, activeHref)}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            link.href === activeHref ? colors[tone].active : colors[tone].inactive,
          )}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

export function DeskNav({ name, title, tone = "neutral", ...props }: DeskLinksProps & { name: string; title: string }) {
  return (
    <div className={cn("rounded-2xl border bg-white/80 p-3", colors[tone].border)}>
      <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="shrink-0">
          <p className={cn("text-[11px] font-medium uppercase tracking-[0.18em]", colors[tone].subtitle)}>{name}</p>
          <p className={cn("font-display text-xl leading-none", colors[tone].title)}>{title}</p>
        </div>
        <DeskNavLinks {...props} tone={tone} />
      </div>
    </div>
  );
}
