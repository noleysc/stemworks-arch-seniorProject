/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import { SpaBrandMark, SpaGuestTheme } from "@/components/experiences/spa-guest-theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_SPA_APPEARANCE,
  FONT_KEYS,
  SURFACE_STYLES,
  isHexColor,
  type GuestSurface,
  type SpaAppearance,
  type SurfaceStyle,
} from "@/lib/experiences/appearance-theme";
import { requestErrorMessage, requestJson } from "@/lib/http";
import { cn } from "@/lib/utils";
import { DEFAULT_EVENT_DESK, EVENT_DESKS, eventApi, type EventDesk } from "@/lib/experiences/event-desks";

const SAVE_FALLBACK = "We couldn’t save the appearance. Please try again.";
const RESET_FALLBACK = "We couldn’t reset the appearance. Please try again.";

const SAMPLE_SERVICE = {
  emoji: "💆",
  title: "50 min Swedish Massage",
  meta: "50 min · $90",
  detail: "Smooth gliding strokes with oil or cream to ease tension.",
};

export function AppearanceForm({ initial, desk = DEFAULT_EVENT_DESK }: { initial: SpaAppearance; desk?: EventDesk }) {
  const spa = EVENT_DESKS[desk].spa;
  const [appearance, setAppearance] = useState(initial);
  const [preview, setPreview] = useState<GuestSurface>("invite");
  const [pending, setPending] = useState<"save" | "reset" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function patch<K extends keyof SpaAppearance>(key: K, value: SpaAppearance[K]) {
    setAppearance((current) => ({ ...current, [key]: value }));
    setNotice(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending("save");
    setError(null);
    setNotice(null);
    try {
      const body = await requestJson<{ appearance: SpaAppearance }>(
        eventApi("appearance", desk),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(appearance),
        },
        SAVE_FALLBACK,
      );
      setAppearance(body.appearance);
      setNotice(spa ? "Saved. Event invites and the booking page use this look now." : "Saved. Jade event invites use this look now.");
    } catch (err) {
      setError(requestErrorMessage(err, SAVE_FALLBACK));
    } finally {
      setPending(null);
    }
  }

  async function onReset() {
    if (pending) return;
    setPending("reset");
    setError(null);
    setNotice(null);
    try {
      const body = await requestJson<{ appearance: SpaAppearance }>(
        eventApi("appearance", desk),
        { method: "DELETE" },
        RESET_FALLBACK,
      );
      setAppearance(body.appearance);
      setNotice("Restored the original look.");
    } catch (err) {
      setError(requestErrorMessage(err, RESET_FALLBACK));
    } finally {
      setPending(null);
    }
  }

  // Half-typed hex codes must not break the live preview.
  const previewAppearance: SpaAppearance = {
    ...appearance,
    brandName: appearance.brandName.trim() || DEFAULT_SPA_APPEARANCE.brandName,
    brandColor: isHexColor(appearance.brandColor) ? appearance.brandColor : initial.brandColor,
    accentColor: isHexColor(appearance.accentColor) ? appearance.accentColor : initial.accentColor,
    bookingHeadline: appearance.bookingHeadline.trim() || DEFAULT_SPA_APPEARANCE.bookingHeadline,
    bookingIntro: appearance.bookingIntro.trim() || DEFAULT_SPA_APPEARANCE.bookingIntro,
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
      <form onSubmit={onSubmit} className="min-w-0 space-y-8 rounded-3xl border border-slate-900/10 bg-white/90 p-5 sm:p-6">
        <Section title="Brand" hint={spa ? "Shown at the top of the booking page and as the default host on new events." : "Shown on Jade event invites and used as the default host name."}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Brand name" htmlFor="brandName">
              <Input
                id="brandName"
                value={appearance.brandName}
                onChange={(event) => patch("brandName", event.target.value)}
                maxLength={80}
                required
              />
            </Field>
            <Field label="Tagline (optional)" htmlFor="tagline">
              <Input
                id="tagline"
                value={appearance.tagline ?? ""}
                onChange={(event) => patch("tagline", event.target.value || null)}
                maxLength={160}
                placeholder={spa ? "Massage · facials · quiet rooms" : "Workshops and gatherings"}
              />
            </Field>
          </div>
          <Field label="Logo link (optional)" htmlFor="logoUrl">
            <Input
              id="logoUrl"
              type="url"
              value={appearance.logoUrl ?? ""}
              onChange={(event) => patch("logoUrl", event.target.value || null)}
              maxLength={500}
              placeholder="https://…/logo.png"
            />
          </Field>
        </Section>

        <Section title="Colors and type" hint="Text colors adjust automatically so every combination stays readable.">
          <div className="grid gap-4 sm:grid-cols-2">
            <ColorField
              id="brandColor"
              label="Brand color"
              hint={spa ? "Buttons, selected services, night background" : "Buttons and event backgrounds"}
              value={appearance.brandColor}
              onChange={(value) => patch("brandColor", value)}
            />
            <ColorField
              id="accentColor"
              label="Accent color"
              hint="Small labels and the background glow"
              value={appearance.accentColor}
              onChange={(value) => patch("accentColor", value)}
            />
          </div>
          <ChoiceGroup legend="Headline font">
            {FONT_KEYS.map((font) => (
              <Choice
                key={font.key}
                selected={appearance.fontKey === font.key}
                onSelect={() => patch("fontKey", font.key)}
                label={font.label}
              />
            ))}
          </ChoiceGroup>
        </Section>

        <Section title="Event invites" hint="The page guests open from a shared event link.">
          <SurfacePicker
            legend="Invite background"
            value={appearance.inviteSurface}
            onChange={(value) => {
              patch("inviteSurface", value);
              setPreview("invite");
            }}
          />
        </Section>

        {spa ? <>
        <Section title="Service booking" hint="The public booking page and lobby display.">
          <SurfacePicker
            legend="Booking background"
            value={appearance.bookingSurface}
            onChange={(value) => {
              patch("bookingSurface", value);
              setPreview("booking");
            }}
          />
          <Field label="Headline" htmlFor="bookingHeadline">
            <Input
              id="bookingHeadline"
              value={appearance.bookingHeadline}
              onChange={(event) => patch("bookingHeadline", event.target.value)}
              onFocus={() => setPreview("booking")}
              maxLength={60}
              placeholder={DEFAULT_SPA_APPEARANCE.bookingHeadline}
            />
          </Field>
          <Field label="Intro" htmlFor="bookingIntro">
            <Textarea
              id="bookingIntro"
              value={appearance.bookingIntro}
              onChange={(event) => patch("bookingIntro", event.target.value)}
              onFocus={() => setPreview("booking")}
              maxLength={240}
              rows={3}
              placeholder={DEFAULT_SPA_APPEARANCE.bookingIntro}
            />
          </Field>
        </Section>
        <Section title="Services" hint="How treatments appear on the booking page and on event invites.">
          <Toggle
            id="showServiceIcons"
            label="Show service icons"
            hint="The small emoji beside each treatment name."
            checked={appearance.showServiceIcons}
            onChange={(checked) => {
              patch("showServiceIcons", checked);
              setPreview("booking");
            }}
          />
          <Toggle
            id="showServiceDetails"
            label="Show every description"
            hint="Off shows the description only for the treatment a client selects."
            checked={appearance.showServiceDetails}
            onChange={(checked) => {
              patch("showServiceDetails", checked);
              setPreview("booking");
            }}
          />
        </Section>
        </> : null}

        <div className="space-y-3 border-t border-slate-900/10 pt-5">
          {error ? (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="text-sm font-medium text-emerald-800">
              {notice}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending !== null}>
              {pending === "save" ? "Saving…" : "Save appearance"}
            </Button>
            <Button type="button" variant="outline" disabled={pending !== null} onClick={onReset}>
              {pending === "reset" ? "Resetting…" : "Reset to default"}
            </Button>
            {spa ? <a
              href="/book"
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium text-slate-900 underline underline-offset-4"
            >
              Open booking page
            </a> : null}
          </div>
        </div>
      </form>

      <div className="min-w-0 space-y-3 lg:sticky lg:top-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-slate-800">Live preview</p>
          {spa ? <div className="flex gap-1 rounded-full bg-slate-100 p-1 ring-1 ring-slate-200" role="group" aria-label="Preview surface">
            {(
              [
                { key: "invite", label: "Event invite" },
                { key: "booking", label: "Booking page" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-pressed={preview === tab.key}
                onClick={() => setPreview(tab.key)}
                className={cn(
                  "rounded-full px-3 py-1 text-sm transition",
                  preview === tab.key ? "bg-slate-950 text-white" : "text-slate-700 hover:text-slate-950",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div> : null}
        </div>
        <AppearancePreview appearance={previewAppearance} surface={preview} spa={spa} />
        <p className="text-xs leading-5 text-slate-600">
          The preview updates as you edit. Guests see changes after you save.
        </p>
      </div>
    </div>
  );
}

function AppearancePreview({ appearance, surface, spa }: { appearance: SpaAppearance; surface: GuestSurface; spa: boolean }) {
  return (
    <SpaGuestTheme
      appearance={appearance}
      surface={surface}
      className="relative overflow-hidden rounded-3xl border border-slate-900/10 shadow-sm"
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 18% 8%, var(--ps-wash-a), transparent 42%), radial-gradient(circle at 88% 0%, var(--ps-wash-b), transparent 36%), linear-gradient(160deg, var(--ps-bg) 0%, var(--ps-bg-mid) 55%, var(--ps-bg-end) 100%)",
        }}
      />
      <div className="relative space-y-5 p-6">
        {surface === "invite" ? (
          <>
            <SpaBrandMark appearance={appearance} label={`Hosted by ${appearance.brandName}`} />
            <h2 className="break-words font-display text-4xl leading-[0.95]">{spa ? "Moonlight Soak Night" : "Jade Studio Night"}</h2>
            <p className="text-sm leading-6" style={{ color: "var(--ps-muted)" }}>
              {spa ? "An evening of treatments, tea, and quiet company." : "An evening of design, conversation, and music."}
            </p>
            <div className="flex flex-wrap gap-2 text-sm">
              {["Fri, Dec 12 · 7:00 PM", "12 going · from $45"].map((item) => (
                <span
                  key={item}
                  className="rounded-full px-3 py-1.5"
                  style={{ background: "var(--ps-panel)", border: "1px solid var(--ps-panel-border)" }}
                >
                  {item}
                </span>
              ))}
            </div>
            {spa ? <div
              className="rounded-[1.5rem] p-4"
              style={{ background: "var(--ps-panel)", border: "1px solid var(--ps-panel-border)" }}
            >
              <p className="text-[11px] uppercase tracking-[0.2em]" style={{ color: "var(--ps-accent-text)" }}>
                Spa menu
              </p>
              <p className="mt-1 font-display text-xl">Treatments on this night</p>
              <div
                className="mt-3 rounded-2xl px-4 py-3"
                style={{ background: "var(--ps-inset)", border: "1px solid var(--ps-panel-border)" }}
              >
                <p className="font-medium">
                  {appearance.showServiceIcons ? `${SAMPLE_SERVICE.emoji} ` : ""}
                  {SAMPLE_SERVICE.title}
                </p>
                <p className="mt-1 text-sm" style={{ color: "var(--ps-muted)" }}>
                  {SAMPLE_SERVICE.meta}
                </p>
              </div>
            </div> : null}
            <PreviewCard heading="Join the night" button="Get tickets" />
          </>
        ) : (
          <>
            <SpaBrandMark appearance={appearance} showTagline />
            <h2 className="break-words font-display text-4xl leading-[0.95]">{appearance.bookingHeadline}</h2>
            <p className="break-words text-sm leading-6" style={{ color: "var(--ps-muted)" }}>
              {appearance.bookingIntro}
            </p>
            <PreviewCard heading="Choose a service" button="Book · $90">
              <div className="rounded-2xl border border-[color:var(--ps-button)] bg-[color:var(--ps-button)] px-4 py-3 text-white">
                <p className="font-semibold">
                  {appearance.showServiceIcons ? `${SAMPLE_SERVICE.emoji} ` : ""}
                  {SAMPLE_SERVICE.title}
                </p>
                <p className="mt-1 text-sm">{SAMPLE_SERVICE.meta}</p>
                <p className="mt-2 text-sm leading-5">{SAMPLE_SERVICE.detail}</p>
              </div>
              <div className="rounded-2xl border border-slate-900/15 bg-white px-4 py-3">
                <p className="font-semibold">
                  {appearance.showServiceIcons ? "🌿 " : ""}
                  80 min Deep Tissue Massage
                </p>
                <p className="mt-1 text-sm text-slate-700">80 min · $140</p>
                {appearance.showServiceDetails ? (
                  <p className="mt-2 text-sm leading-5 text-slate-700">
                    Slow, focused pressure for chronic tension and tight muscles.
                  </p>
                ) : null}
              </div>
            </PreviewCard>
          </>
        )}
      </div>
    </SpaGuestTheme>
  );
}

function PreviewCard({ heading, button, children }: { heading: string; button: string; children?: ReactNode }) {
  return (
    <div className="space-y-3 rounded-[1.5rem] border border-slate-900/10 bg-white p-4 text-slate-950 shadow-sm">
      <p className="font-display text-2xl">{heading}</p>
      {children}
      <span className="inline-flex rounded-full bg-[color:var(--ps-button)] px-4 py-2 text-sm font-medium text-white">
        {button}
      </span>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-2xl text-slate-950">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">{hint}</p>
      </div>
      {children}
    </section>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function ColorField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={isHexColor(value) ? value : "#000000"}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-slate-200 bg-white p-1"
        />
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value.trim().toUpperCase())}
          pattern="#[0-9A-Fa-f]{6}"
          title="Six-digit hex code, like #1F3A3A"
          maxLength={7}
          required
          className="font-mono"
        />
      </div>
      <p className="text-xs text-slate-600">{hint}</p>
    </div>
  );
}

function SurfacePicker({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: SurfaceStyle;
  onChange: (value: SurfaceStyle) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-900">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {SURFACE_STYLES.map((style) => {
          const selected = value === style.key;
          return (
            <button
              key={style.key}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(style.key)}
              className={cn(
                "rounded-2xl border px-3 py-3 text-left transition",
                selected
                  ? "border-slate-950 bg-slate-950 text-white"
                  : "border-slate-200 bg-white text-slate-800 hover:border-slate-400",
              )}
            >
              <span className="block text-sm font-medium">{style.label}</span>
              <span className={cn("mt-1 block text-xs", selected ? "text-slate-300" : "text-slate-600")}>
                {style.hint}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function ChoiceGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-900">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function Choice({ label, selected, onSelect }: { label: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "rounded-full px-3 py-1.5 text-sm transition",
        selected ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700 ring-1 ring-slate-200 hover:ring-slate-400",
      )}
    >
      {label}
    </button>
  );
}

function Toggle({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4"
      />
      <span>
        <span className="block text-sm font-medium text-slate-900">{label}</span>
        <span className="mt-0.5 block text-xs text-slate-600">{hint}</span>
      </span>
    </label>
  );
}
