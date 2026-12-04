/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";

import { DEFAULT_HOST_NAME } from "@/lib/experiences/catalog";

/**
 * Guest-facing look for Pampered Soul invites and booking.
 * Pure module: safe to import from client components (no database access).
 */

export const SURFACE_STYLES = [
  { key: "ink", label: "Brand night", hint: "Deep shade of your brand color" },
  { key: "warm", label: "Warm spa", hint: "Soft cream wash" },
  { key: "light", label: "Daylight", hint: "Bright and clean" },
] as const;

export const FONT_KEYS = [
  { key: "display", label: "Display serif" },
  { key: "modern", label: "Modern sans" },
  { key: "editorial", label: "Editorial" },
] as const;

export type SurfaceStyle = (typeof SURFACE_STYLES)[number]["key"];
export type FontKey = (typeof FONT_KEYS)[number]["key"];
export type GuestSurface = "invite" | "booking";

export type SpaAppearance = {
  brandName: string;
  tagline: string | null;
  logoUrl: string | null;
  brandColor: string;
  accentColor: string;
  fontKey: FontKey;
  /** Background treatment for event invites at `/e/{slug}`. */
  inviteSurface: SurfaceStyle;
  /** Background treatment for service booking at `/book`. */
  bookingSurface: SurfaceStyle;
  bookingHeadline: string;
  bookingIntro: string;
  /** Show the emoji icon beside each spa service. */
  showServiceIcons: boolean;
  /** Show every service description up front instead of only the selected one. */
  showServiceDetails: boolean;
};

export const DEFAULT_SPA_APPEARANCE: SpaAppearance = {
  brandName: DEFAULT_HOST_NAME,
  tagline: null,
  logoUrl: null,
  brandColor: "#0F172A",
  accentColor: "#C4A574",
  fontKey: "display",
  inviteSurface: "ink",
  bookingSurface: "warm",
  bookingHeadline: "Book a service",
  bookingIntro: "Reserve one massage, facial, or combo for yourself. This is separate from ticketed events.",
  showServiceIcons: true,
  showServiceDetails: false,
};

const hexColor = z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/);
const surfaceStyle = z.enum(["ink", "warm", "light"]);

export const appearanceInputSchema = z.object({
  brandName: z.string().trim().min(1).max(80),
  tagline: z.string().trim().max(160).nullable().optional(),
  logoUrl: z
    .string()
    .trim()
    .max(500)
    .regex(/^(https?:\/\/\S+)?$/i)
    .nullable()
    .optional(),
  brandColor: hexColor,
  accentColor: hexColor,
  fontKey: z.enum(["display", "modern", "editorial"]),
  inviteSurface: surfaceStyle,
  bookingSurface: surfaceStyle,
  bookingHeadline: z.string().trim().max(60).nullable().optional(),
  bookingIntro: z.string().trim().max(240).nullable().optional(),
  showServiceIcons: z.boolean(),
  showServiceDetails: z.boolean(),
});

export type AppearanceInput = z.input<typeof appearanceInputSchema>;

export function isSurfaceStyle(value: unknown): value is SurfaceStyle {
  return SURFACE_STYLES.some((item) => item.key === value);
}

export function isFontKey(value: unknown): value is FontKey {
  return FONT_KEYS.some((item) => item.key === value);
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value);
}

/**
 * CSS custom properties for one guest surface. Every text token is derived
 * against its background so any owner-picked color stays readable.
 */
export function appearanceCssVars(appearance: SpaAppearance, surface: GuestSurface): Record<string, string> {
  const brand = parseHex(appearance.brandColor, DEFAULT_SPA_APPEARANCE.brandColor);
  const accent = parseHex(appearance.accentColor, DEFAULT_SPA_APPEARANCE.accentColor);
  const style = surface === "invite" ? appearance.inviteSurface : appearance.bookingSurface;
  const dark = style === "ink";

  // "Brand night" is always a dark surface: light brand colors are deepened.
  const bg = dark ? ensureContrast(brand, LIGHT_TEXT, BLACK, 7) : style === "warm" ? WARM_BG : LIGHT_BG;
  const bgMid = dark ? mix(bg, BLACK, 0.45) : bg;
  const bgEnd = dark ? mix(bg, BLACK, 0.85) : mix(bg, brand, 0.06);
  const fg = dark ? LIGHT_TEXT : DARK_TEXT;
  const toward = dark ? WHITE : BLACK;
  // The accent glow fades back when it would wash out body text (e.g. a white accent at night).
  const washAlpha =
    [dark ? 0.28 : 0.18, 0.12, 0.06].find((alpha) => contrast(fg, mix(bg, accent, alpha)) >= 4.5) ?? 0;
  // Text sits over the whole gradient and the accent glow, so it must clear all of them.
  const backdrops = [bg, bgEnd, mix(bg, accent, washAlpha)];
  const readable = (color: Rgb) =>
    backdrops.reduce((current, backdrop) => ensureContrast(current, backdrop, toward, 4.5), color);

  return {
    "--ps-brand": toHex(brand),
    "--ps-accent": toHex(accent),
    "--ps-bg": toHex(bg),
    "--ps-bg-mid": toHex(bgMid),
    "--ps-bg-end": toHex(bgEnd),
    "--ps-fg": toHex(fg),
    "--ps-muted": toHex(readable(mix(fg, bg, 0.3))),
    "--ps-accent-text": toHex(readable(accent)),
    "--ps-panel": dark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.88)",
    "--ps-panel-border": dark ? "rgba(255,255,255,0.14)" : "rgba(15,23,42,0.12)",
    "--ps-inset": dark ? "rgba(0,0,0,0.22)" : "rgba(15,23,42,0.04)",
    "--ps-wash-a": rgba(accent, washAlpha),
    "--ps-wash-peak": toHex(backdrops[2]),
    "--ps-wash-b": dark ? "rgba(56,189,248,0.16)" : rgba(brand, 0.1),
    // Buttons sit on white form cards with white labels, so pale brands are deepened.
    "--ps-button": toHex(ensureContrast(brand, WHITE, BLACK, 4.5)),
    "--ps-font-display": fontFamily(appearance.fontKey),
  };
}

/** WCAG contrast ratio between two hex colors (1–21). */
export function contrastRatio(a: string, b: string): number {
  return contrast(parseHex(a, "#000000"), parseHex(b, "#000000"));
}

type Rgb = readonly [number, number, number];

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const LIGHT_TEXT: Rgb = [248, 250, 252];
const DARK_TEXT: Rgb = [15, 23, 42];
const WARM_BG: Rgb = [247, 244, 239];
const LIGHT_BG: Rgb = [248, 250, 249];

function fontFamily(key: FontKey) {
  if (key === "modern") return "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif";
  if (key === "editorial") return "Georgia, 'Times New Roman', serif";
  return "var(--font-newsreader), Georgia, 'Times New Roman', serif";
}

function parseHex(hex: string, fallback: string): Rgb {
  const source = isHexColor(hex) ? hex : fallback;
  return [
    Number.parseInt(source.slice(1, 3), 16),
    Number.parseInt(source.slice(3, 5), 16),
    Number.parseInt(source.slice(5, 7), 16),
  ];
}

function toHex(color: Rgb): string {
  return `#${color.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function rgba(color: Rgb, alpha: number): string {
  return `rgba(${color.map((channel) => Math.round(channel)).join(",")},${alpha})`;
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  // Rounded to whole channels so contrast checks match the hex values that are emitted.
  return [
    Math.round(from[0] + (to[0] - from[0]) * amount),
    Math.round(from[1] + (to[1] - from[1]) * amount),
    Math.round(from[2] + (to[2] - from[2]) * amount),
  ];
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Nudges `color` toward `toward` until it reaches `minimum` contrast against `against`. */
function ensureContrast(color: Rgb, against: Rgb, toward: Rgb, minimum: number): Rgb {
  for (let step = 0; step <= 20; step += 1) {
    const candidate = mix(color, toward, step / 20);
    if (contrast(candidate, against) >= minimum) return candidate;
  }
  return toward;
}
