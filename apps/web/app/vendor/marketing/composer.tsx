"use client";

import { useState } from "react";
import { sendCampaign } from "./actions";
import type { EventDesk } from "@/lib/experiences/event-desks";

const button = "rounded-lg bg-stone-950 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";

export function CampaignComposer({ id, recipientCount, senderName, mailingAddress, workspace }: {
  id: string; recipientCount: number; senderName: string; mailingAddress: string; workspace: EventDesk;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  return <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-7">
    <p className="mb-5 text-sm text-stone-700"><strong>{recipientCount}</strong> {recipientCount === 1 ? "contact has" : "contacts have"} opted in to your emails.</p>
    {preview ? <section aria-label="Email preview" className="space-y-4">
      <h2 className="break-words font-display text-3xl">{subject}</h2>
      <div className="whitespace-pre-wrap break-words border-y border-stone-200 py-4 text-sm leading-6">{body}</div>
      <p className="whitespace-pre-wrap text-sm text-stone-600">{senderName}{"\n"}{mailingAddress}{"\n"}Unsubscribe</p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" className="text-sm underline underline-offset-4" disabled={pending} onClick={() => setPreview(false)}>Back to editing</button>
        <button type="button" className={button} disabled={pending || !recipientCount} onClick={async () => {
          setPending(true); setError("");
          try {
            const result = await sendCampaign({ id, subject, body }, workspace);
            if (result?.error) setError(result.error);
          } catch { setError("We couldn’t queue that email. Try again."); }
          finally { setPending(false); }
        }}>{pending ? "Queueing…" : "Queue email"}</button>
      </div>
      <p className="text-sm text-stone-600">We’ll check subscriptions again before each email goes out.</p>
    </section> : <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); setError(""); setPreview(true); }}>
      <label className="block text-sm font-medium">Subject<input required maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1 block w-full rounded-lg border border-stone-300 p-2.5" /></label>
      <label className="block text-sm font-medium">Message<textarea required maxLength={8000} value={body} onChange={(e) => setBody(e.target.value)} rows={7} className="mt-1 block w-full rounded-lg border border-stone-300 p-2.5" /></label>
      <button className={button} disabled={!subject.trim() || !body.trim()}>Preview email</button>
    </form>}
    {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
  </div>;
}
