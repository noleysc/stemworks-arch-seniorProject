"use client";

import { useState } from "react";
import { getRole, previewRoles, type AppRole } from "@/lib/auth/roles";
import type { VentureKey } from "@/lib/auth/ventures";

export function ViewAs({ role, appOwner, venture, preview }: {
  role: AppRole; appOwner: boolean; venture: VentureKey; preview?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const options = previewRoles(role, appOwner);
  async function change(target: string | null) {
    setPending(true);
    setError(false);
    try {
      const response = await fetch("/api/v1/session/preview", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ role: target, venture }),
      });
      if (!response.ok) throw new Error();
      window.location.replace((await response.json()).homeHref);
    } catch {
      setPending(false);
      setError(true);
    }
  }
  const alert = error && <span role="alert">Couldn’t switch views. Try again.</span>;
  if (preview) return (
    <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-3 bg-amber-200 px-4 py-2 text-sm text-stone-950">
      <strong>Viewing as {getRole(role, venture).label}</strong>
      Preview · Changes won’t be saved.
      <button className="rounded-full bg-stone-950 px-4 py-1 text-white" disabled={pending} onClick={() => change(null)}>Exit preview</button>
      {alert}
    </div>
  );
  if (!options.length) return null;
  return <label className="flex items-center gap-2 text-sm">
    View as
    <select disabled={pending} value="" className="min-w-0 flex-1 rounded-lg border bg-white p-2" onChange={e => change(e.target.value)}>
      <option value="" disabled>Select role</option>
      {options.map(target => <option value={target} key={target}>{getRole(target, venture).label}</option>)}
    </select>
    {alert}
  </label>;
}
