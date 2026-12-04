"use client";

import { Input } from "@/components/ui/input";

export type TicketControlsValue = { salesStart?: string | null; salesEnd?: string | null; requiresApproval?: boolean; unlockCode?: string | null };

export function TicketControls({ ticket, onChange }: {
  ticket: TicketControlsValue;
  onChange: (patch: TicketControlsValue) => void;
}) {
  return (
    <details className="space-y-2 text-sm sm:col-span-2">
      <summary className="cursor-pointer font-medium">Sale dates and approval</summary>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1">Sales start
          <Input type="datetime-local" value={ticket.salesStart ?? ""} onChange={(event) => onChange({ salesStart: event.target.value })} />
        </label>
        <label className="grid gap-1">Sales end
          <Input type="datetime-local" value={ticket.salesEnd ?? ""} onChange={(event) => onChange({ salesEnd: event.target.value })} />
        </label>
      </div>
      <p className="text-xs text-slate-600">Sale dates use the event’s time zone.</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={ticket.requiresApproval ?? false} onChange={(event) => onChange({ requiresApproval: event.target.checked })} />
        Require approval
      </label>
      <label className="grid gap-1">Access code (optional; hides this ticket type)
        <Input value={ticket.unlockCode ?? ""} maxLength={32} onChange={(event) => onChange({ unlockCode: event.target.value })} />
      </label>
    </details>
  );
}
