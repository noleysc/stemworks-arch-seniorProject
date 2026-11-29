/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { CSSProperties, ReactNode } from "react";

import { SpaLogo } from "@/components/experiences/spa-logo";
import { appearanceCssVars, type GuestSurface, type SpaAppearance } from "@/lib/experiences/appearance-theme";

/** Scopes the spa's saved look (colors, font) to one guest surface via CSS variables. */
export function SpaGuestTheme({
  appearance,
  surface,
  children,
  className,
}: {
  appearance: SpaAppearance;
  surface: GuestSurface;
  children: ReactNode;
  className?: string;
}) {
  const style = surface === "invite" ? appearance.inviteSurface : appearance.bookingSurface;
  return (
    <div
      className={className}
      data-ps-surface={style}
      style={
        { ...appearanceCssVars(appearance, surface), background: "var(--ps-bg)", color: "var(--ps-fg)" } as CSSProperties
      }
    >
      {children}
    </div>
  );
}

/** Logo (when set) plus an eyebrow line such as the brand name or "Hosted by …". */
export function SpaBrandMark({
  appearance,
  label,
  showTagline = false,
}: {
  appearance: SpaAppearance;
  label?: string;
  showTagline?: boolean;
}) {
  return (
    <div className="space-y-3">
      {appearance.logoUrl ? <SpaLogo src={appearance.logoUrl} alt={`${appearance.brandName} logo`} /> : null}
      <div>
        <p
          className="break-words text-[11px] font-medium uppercase tracking-[0.28em]"
          style={{ color: "var(--ps-accent-text)" }}
        >
          {label ?? appearance.brandName}
        </p>
        {showTagline && appearance.tagline ? (
          <p className="mt-2 break-words text-sm" style={{ color: "var(--ps-muted)" }}>
            {appearance.tagline}
          </p>
        ) : null}
      </div>
    </div>
  );
}
