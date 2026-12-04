"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EventPromo } from "@/lib/experiences/event-promo";

export function PromoEditor({ promos, onChange, disabled }: {
  promos: EventPromo[];
  onChange: (promos: EventPromo[]) => void;
  disabled?: boolean;
}) {
  function update(index: number, patch: Partial<EventPromo>) {
    onChange(promos.map((promo, current) => index === current ? { ...promo, ...patch } : promo));
  }
  return (
    <fieldset className="space-y-3 rounded-3xl border border-slate-900/10 bg-white/80 p-5" disabled={disabled}>
      <legend className="px-1 font-display text-2xl">Promo codes</legend>
      {promos.map((promo, index) => (
        <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_8rem_auto]">
          <label className="grid gap-1 text-sm">Code
            <Input value={promo.code} maxLength={32} onChange={(event) => update(index, { code: event.target.value })} />
          </label>
          <label className="grid gap-1 text-sm">Percent off
            <Input type="number" min={1} max={100} value={promo.percent || ""} onChange={(event) => update(index, { percent: Number(event.target.value) })} />
          </label>
          <Button type="button" variant="ghost" onClick={() => onChange(promos.filter((_, current) => current !== index))}>Remove</Button>
        </div>
      ))}
      <Button type="button" variant="outline" disabled={promos.length >= 20}
        onClick={() => onChange([...promos, { code: "", percent: 10 }])}>Add promo code</Button>
    </fieldset>
  );
}
