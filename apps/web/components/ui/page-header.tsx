/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({ title, eyebrow, description, actions, titleClassName }: {
  title: string;
  eyebrow?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  titleClassName?: string;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-2xl space-y-2">
        {eyebrow && <p className="text-xs font-medium uppercase tracking-[0.16em] text-stone-500">{eyebrow}</p>}
        <h1 className={cn("font-display text-3xl leading-tight text-stone-950 sm:text-4xl", titleClassName)}>{title}</h1>
        {description && <div className="text-sm leading-6 text-stone-600">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
