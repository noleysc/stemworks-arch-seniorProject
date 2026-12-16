/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Catalog } from "@/lib/demo/pricing";

export const chargeDescriptions: Readonly<Partial<Record<string, string>> & { account: string; venture: string }> = {
  account: "One charge for the whole account: user access, security, standard dashboards, and shared settings.",
  venture: "A base charge for each venture's workspace, standard dashboard, records, and settings.",
  catalog: "Organize products, variants, and catalog listings.",
  inventory: "Track stock levels, stock movements, and inventory across locations.",
  purchasing: "Manage suppliers, purchase orders, and receiving.",
  production: "Plan and track manufacturing, batches, and production runs.",
  sales: "Capture sales and manage order processing and fulfillment.",
  services: "Manage the work involved in delivering services to customers.",
  booking: "Schedule appointments, track availability, and manage bookings.",
  projects: "Plan projects, assign tasks, and track work orders.",
  customers: "Manage customer relationships beyond the included basic contact records.",
  workforce: "Schedule shifts and manage team availability. User logins are included separately.",
  "financial-management": "Access the accounting ledger, financial statements, and bank reconciliation.",
  analytics: "Access advanced analytics and custom reporting beyond the standard dashboards.",
};

export function describeTier(thresholds: Catalog["thresholds"], index: number) {
  const minimum = thresholds[index];
  const next = thresholds[index + 1];
  return next === undefined ? `${minimum}+ employees` : `${minimum}–${next - 1} employees`;
}

export function CatalogDescription({ children, text }: { children: string; text: string }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const pointerType = useRef<string>();
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number }>();

  function position() {
    const bounds = trigger.current?.getBoundingClientRect();
    if (!bounds) return;
    const halfWidth = Math.min(128, (window.innerWidth - 16) / 2);
    setAnchor({
      left: Math.max(halfWidth + 8, Math.min(bounds.x + bounds.width / 2, window.innerWidth - halfWidth - 8)),
      top: bounds.top,
      bottom: bounds.bottom,
    });
  }

  const open = Boolean(anchor);
  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !trigger.current?.contains(event.target)) hide();
    }
    window.addEventListener("resize", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => {
      window.removeEventListener("resize", hide);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
      document.removeEventListener("pointerdown", dismissOutside, true);
    };
  }, [open]);

  function hide() {
    setAnchor(undefined);
  }

  const above = anchor && window.innerHeight - anchor.bottom < 110;
  return <>
    <button
      ref={trigger}
      type="button"
      className="cursor-help rounded-sm text-left font-semibold decoration-dotted underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      aria-describedby={anchor ? id : undefined}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") position(); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") hide(); }}
      onPointerDown={(event) => { pointerType.current = event.pointerType; }}
      onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) position(); }}
      onBlur={hide}
      onClick={(event) => {
        if (event.detail === 0) {
          position();
        } else if (pointerType.current === "touch" || pointerType.current === "pen") {
          if (anchor) hide();
          else position();
        }
      }}
      onKeyDown={(event) => { if (event.key === "Escape") hide(); }}
    >
      {children}
    </button>
    {anchor && createPortal(
      <div
        id={id}
        role="tooltip"
        className="pointer-events-none fixed z-50 w-64 max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-lg bg-stone-900 px-3 py-2 text-sm leading-snug text-white shadow-lg"
        style={above ? { left: anchor.left, bottom: window.innerHeight - anchor.top + 4 } : { left: anchor.left, top: anchor.bottom + 4 }}
      >
        {text}
      </div>,
      document.body,
    )}
  </>;
}
