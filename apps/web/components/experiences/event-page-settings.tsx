"use client";

import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_TIME_ZONE } from "@/lib/experiences/event-time";
import { SURFACE_STYLES } from "@/lib/experiences/appearance-theme";

type Settings = { timeZone: string; coverImageUrl: string; eventVisibility: string; confirmationMessage: string; pageTheme: string; publicSlug: string };

export function EventPageSettings({ value, onChange, disabled }: {
  value: Settings; onChange: (value: Settings) => void; disabled?: boolean;
}) {
  const headingId = useId();

  return (
    <div className="space-y-4 rounded-3xl border border-slate-900/10 bg-white/80 p-5">
      <h2 id={headingId} className="font-display text-2xl">Guest page settings</h2>
      <fieldset aria-labelledby={headingId} disabled={disabled} className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm">Time zone
            <Input list="event-time-zones" value={value.timeZone} onChange={(event) => onChange({ ...value, timeZone: event.target.value })} required />
            <datalist id="event-time-zones">
              {[EVENT_TIME_ZONE, "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Europe/Paris", "Asia/Tokyo", "Australia/Sydney", "UTC"].map((zone) => <option key={zone} value={zone} />)}
            </datalist>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">Visibility
            <select value={value.eventVisibility} onChange={(event) => onChange({ ...value, eventVisibility: event.target.value })}
              className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3">
              <option value="unlisted">Unlisted: share by link</option>
              <option value="public">Public: show on the event calendar</option>
            </select>
          </label>
        </div>
        <label className="grid gap-1 text-sm">Cover image URL (optional)
          <Input type="url" value={value.coverImageUrl} maxLength={500} onChange={(event) => onChange({ ...value, coverImageUrl: event.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">Custom public URL (optional)
          <span className="flex items-center gap-1"><span>/e/</span>
            <Input value={value.publicSlug} maxLength={64} onChange={(event) => onChange({ ...value, publicSlug: event.target.value })} />
          </span>
        </label>
        <label className="grid gap-1 text-sm">Page theme
          <select value={value.pageTheme} onChange={(event) => onChange({ ...value, pageTheme: event.target.value })}
            className="h-9 rounded-md border border-input bg-background px-3">
            <option value="">Use the desk’s theme</option>
            {SURFACE_STYLES.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Extra text for the ticket email (optional)
          <Textarea value={value.confirmationMessage} rows={3} maxLength={1200} onChange={(event) => onChange({ ...value, confirmationMessage: event.target.value })} />
        </label>
      </fieldset>
    </div>
  );
}
