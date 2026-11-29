/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { prisma } from "@/lib/db";
import { getSpaAppearance, resetSpaAppearance, updateSpaAppearance } from "@/lib/experiences/appearance";
import {
  DEFAULT_SPA_APPEARANCE,
  appearanceCssVars,
  appearanceInputSchema,
  contrastRatio,
  type SpaAppearance,
} from "@/lib/experiences/appearance-theme";
import { validationMessage } from "@/lib/experiences/errors";
import { ensurePamperedSoul } from "@/lib/tenancy";

test("appearance input rejects bad colors and logo links with a plain message", () => {
  const badColor = appearanceInputSchema.safeParse({ ...DEFAULT_SPA_APPEARANCE, brandColor: "teal" });
  assert.equal(badColor.success, false);
  if (!badColor.success) assert.match(validationMessage(badColor.error), /hex code/);

  const badLogo = appearanceInputSchema.safeParse({ ...DEFAULT_SPA_APPEARANCE, logoUrl: "ftp://bad.example/logo.png" });
  assert.equal(badLogo.success, false);
  if (!badLogo.success) assert.match(validationMessage(badLogo.error), /https:\/\//);

  const ok = appearanceInputSchema.parse({ ...DEFAULT_SPA_APPEARANCE, brandColor: "#1f3a3a", logoUrl: "", tagline: "" });
  assert.equal(ok.brandColor, "#1f3a3a");
});

test("default look keeps the dark invite and the warm booking page", () => {
  const invite = appearanceCssVars(DEFAULT_SPA_APPEARANCE, "invite");
  const booking = appearanceCssVars(DEFAULT_SPA_APPEARANCE, "booking");
  assert.equal(invite["--ps-bg"], "#0F172A");
  assert.equal(invite["--ps-fg"], "#F8FAFC");
  assert.equal(booking["--ps-bg"], "#F7F4EF");
  assert.equal(booking["--ps-fg"], "#0F172A");
  assert.equal(booking["--ps-button"], "#0F172A");
});

test("every color and surface combination stays readable", () => {
  const colors = ["#FFFFFF", "#000000", "#FFF7C2", "#C4A574", "#2E8B8B", "#8B2F4B", "#00FF88", "#0F172A", "#F7F4EF"];
  for (const surface of ["invite", "booking"] as const) {
    for (const style of ["ink", "warm", "light"] as const) {
      for (const brandColor of colors) {
        for (const accentColor of colors) {
          const appearance: SpaAppearance = {
            ...DEFAULT_SPA_APPEARANCE,
            brandColor,
            accentColor,
            inviteSurface: style,
            bookingSurface: style,
          };
          const vars = appearanceCssVars(appearance, surface);
          const label = `${surface}/${style} brand ${brandColor} accent ${accentColor}`;
          // Text is drawn over the gradient and the accent glow, so check each of them.
          for (const background of [vars["--ps-bg"], vars["--ps-bg-end"], vars["--ps-wash-peak"]]) {
            assert.ok(contrastRatio(vars["--ps-fg"], background) >= 4.5, `${label}: body text on ${background}`);
            assert.ok(contrastRatio(vars["--ps-muted"], background) >= 4.5, `${label}: muted text on ${background}`);
            assert.ok(contrastRatio(vars["--ps-accent-text"], background) >= 4.5, `${label}: accent text on ${background}`);
          }
          assert.ok(contrastRatio("#FFFFFF", vars["--ps-button"]) >= 4.5, `${label}: button label`);
        }
      }
    }
  }
});

test("spa appearance saves, loads, and resets without losing the owner's saved look", async () => {
  const venture = await ensurePamperedSoul();
  const before = await prisma.ventureAppearance.findUnique({ where: { ventureId: venture.id } });

  try {
    const saved = await updateSpaAppearance({
      ...DEFAULT_SPA_APPEARANCE,
      brandName: "Pampered Test Spa",
      tagline: "Quiet rooms",
      brandColor: "#123456",
      accentColor: "#abcdef",
      logoUrl: "https://example.com/logo.png",
      fontKey: "modern",
      inviteSurface: "light",
      bookingSurface: "ink",
      bookingHeadline: "Reserve your hour",
      bookingIntro: "",
      showServiceIcons: false,
      showServiceDetails: true,
    });
    assert.equal(saved.accentColor, "#ABCDEF");
    assert.equal(saved.bookingIntro, DEFAULT_SPA_APPEARANCE.bookingIntro);

    const loaded = await getSpaAppearance();
    assert.deepEqual(loaded, saved);
    assert.equal(loaded.brandName, "Pampered Test Spa");
    assert.equal(loaded.inviteSurface, "light");
    assert.equal(loaded.bookingSurface, "ink");
    assert.equal(loaded.bookingHeadline, "Reserve your hour");
    assert.equal(loaded.showServiceIcons, false);
    assert.equal(loaded.showServiceDetails, true);

    assert.deepEqual(await resetSpaAppearance(), DEFAULT_SPA_APPEARANCE);
    assert.deepEqual(await getSpaAppearance(), DEFAULT_SPA_APPEARANCE);
  } finally {
    await prisma.ventureAppearance.deleteMany({ where: { ventureId: venture.id } });
    if (before) await prisma.ventureAppearance.create({ data: before });
  }
});
