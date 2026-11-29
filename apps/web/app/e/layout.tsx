/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { CSSProperties } from "react";

import { getSpaAppearance } from "@/lib/experiences/appearance";
import { appearanceCssVars } from "@/lib/experiences/appearance-theme";

export const dynamic = "force-dynamic";

/** Guest invite chrome. No planner nav, no CRM links — shareable Partiful-style page only. */
export default async function InviteLayout({ children }: { children: React.ReactNode }) {
  const appearance = await getSpaAppearance();
  return (
    <div
      className="min-h-screen"
      style={{ ...appearanceCssVars(appearance, "invite"), background: "var(--ps-bg)", color: "var(--ps-fg)" } as CSSProperties}
    >
      {children}
    </div>
  );
}
