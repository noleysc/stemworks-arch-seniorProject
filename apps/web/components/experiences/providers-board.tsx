/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_WEEKLY_HOURS,
  type DayHours,
  type SpaProviderRecord,
  type WeeklyHours,
} from "@/lib/experiences/providers-shared";
import { requestErrorMessage, requestJson } from "@/lib/http";

const DAY_LABELS = [
  { key: "0", label: "Sunday" },
  { key: "1", label: "Monday" },
  { key: "2", label: "Tuesday" },
  { key: "3", label: "Wednesday" },
  { key: "4", label: "Thursday" },
  { key: "5", label: "Friday" },
  { key: "6", label: "Saturday" },
] as const;

function hoursSummary(hours: WeeklyHours) {
  const openDays = DAY_LABELS.filter((day) => hours[day.key]).map((day) => day.label.slice(0, 3));
  if (openDays.length === 0) return "Closed all week";
  const sample = hours["1"] ?? Object.values(hours).find(Boolean);
  if (!sample) return openDays.join(", ");
  return `${openDays.join(", ")} · ${sample.open}–${sample.close}`;
}

export function ProvidersBoard({ providers }: { providers: SpaProviderRecord[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<SpaProviderRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function save(raw: {
    id?: string;
    name: string;
    active: boolean;
    hours: WeeklyHours;
  }) {
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await requestJson(
        "/api/experiences/providers",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(raw),
        },
        "We couldn’t save that therapist.",
      );
      setMessage("Therapist schedule saved.");
      setEditing(null);
      setCreating(false);
      router.refresh();
    } catch (err) {
      setError(requestErrorMessage(err, "We couldn’t save that therapist."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={() => {
            setCreating(true);
            setEditing(null);
          }}
        >
          Add therapist
        </Button>
      </div>

      <div className="space-y-4">
        {providers.map((provider) => (
          <section
            key={provider.id}
            className="rounded-3xl border border-slate-900/10 bg-white/90 p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl text-slate-950">{provider.name}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {provider.active ? "Active" : "Inactive"} · {hoursSummary(provider.hours)}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditing(provider);
                  setCreating(false);
                }}
              >
                Edit hours
              </Button>
            </div>
          </section>
        ))}
      </div>

      {creating ? (
        <ProviderEditor
          title="Add therapist"
          pending={pending}
          initial={{
            name: "",
            active: true,
            hours: { ...DEFAULT_WEEKLY_HOURS },
          }}
          onCancel={() => setCreating(false)}
          onSave={(value) => save(value)}
        />
      ) : null}

      {editing ? (
        <ProviderEditor
          title={`Edit ${editing.name}`}
          pending={pending}
          initial={{
            id: editing.id,
            name: editing.name,
            active: editing.active,
            hours: editing.hours,
          }}
          onCancel={() => setEditing(null)}
          onSave={(value) => save(value)}
        />
      ) : null}
    </div>
  );
}

function ProviderEditor({
  title,
  initial,
  pending,
  onCancel,
  onSave,
}: {
  title: string;
  initial: { id?: string; name: string; active: boolean; hours: WeeklyHours };
  pending: boolean;
  onCancel: () => void;
  onSave: (value: { id?: string; name: string; active: boolean; hours: WeeklyHours }) => void;
}) {
  const [name, setName] = useState(initial.name);
  const [active, setActive] = useState(initial.active);
  const [hours, setHours] = useState<WeeklyHours>(initial.hours);

  function setDay(key: string, next: DayHours) {
    setHours((prev) => ({ ...prev, [key]: next }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    onSave({ id: initial.id, name, active, hours });
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-3xl border border-slate-900/15 bg-white p-5 shadow-sm"
    >
      <h3 className="font-display text-2xl text-slate-950">{title}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="provider-name">Name</Label>
          <Input
            id="provider-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>
        <div className="flex items-end gap-2 pb-2">
          <input
            id="provider-active"
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
            className="size-4"
          />
          <Label htmlFor="provider-active">Accepting appointments</Label>
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-500">
          Weekly hours
        </p>
        {DAY_LABELS.map((day) => {
          const value = hours[day.key] ?? null;
          return (
            <div key={day.key} className="grid gap-2 sm:grid-cols-[7rem_1fr_1fr_auto] sm:items-end">
              <p className="text-sm font-medium text-slate-800">{day.label}</p>
              <div>
                <Label htmlFor={`${day.key}-open`}>Open</Label>
                <Input
                  id={`${day.key}-open`}
                  value={value?.open ?? ""}
                  placeholder="9:00 AM"
                  disabled={!value}
                  onChange={(event) =>
                    setDay(day.key, {
                      open: event.target.value,
                      close: value?.close ?? "6:00 PM",
                    })
                  }
                />
              </div>
              <div>
                <Label htmlFor={`${day.key}-close`}>Close</Label>
                <Input
                  id={`${day.key}-close`}
                  value={value?.close ?? ""}
                  placeholder="6:00 PM"
                  disabled={!value}
                  onChange={(event) =>
                    setDay(day.key, {
                      open: value?.open ?? "9:00 AM",
                      close: event.target.value,
                    })
                  }
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setDay(
                    day.key,
                    value ? null : { open: "9:00 AM", close: "6:00 PM" },
                  )
                }
              >
                {value ? "Closed" : "Open"}
              </Button>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? "Saving…" : "Save therapist"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
