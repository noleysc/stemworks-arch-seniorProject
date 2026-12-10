"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { RegistrationQuestion } from "@/lib/experiences/registration-questions";

export function RegistrationQuestionsEditor({ questions, onChange, disabled }: {
  questions: RegistrationQuestion[];
  onChange: (questions: RegistrationQuestion[]) => void;
  disabled?: boolean;
}) {
  const headingId = useId();

  function update(id: string, patch: Partial<RegistrationQuestion>) {
    onChange(questions.map((question) => question.id === id ? { ...question, ...patch } : question));
  }

  return (
    <div className="space-y-4 rounded-3xl border border-slate-900/10 bg-white/80 p-5">
      <h2 id={headingId} className="font-display text-2xl">Registration questions</h2>
      <fieldset aria-labelledby={headingId} disabled={disabled} className="min-w-0 space-y-4">
        {questions.map((question, index) => (
          <div key={question.id} className="space-y-2 border-b pb-4">
            <label className="block space-y-1 text-sm">
              Question {index + 1}
              <Input value={question.label} maxLength={160} onChange={(event) => update(question.id, { label: event.target.value })} />
            </label>
            <label className="block space-y-1 text-sm">
              Choices, one per line (leave blank for a written answer)
              <Textarea rows={2} value={question.options.join("\n")} onChange={(event) => update(question.id, { options: event.target.value.split("\n") })} />
            </label>
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={question.required} onChange={(event) => update(question.id, { required: event.target.checked })} />
                Required
              </label>
              <Button type="button" variant="ghost" onClick={() => onChange(questions.filter(({ id }) => id !== question.id))}>Remove question</Button>
            </div>
          </div>
        ))}
        <Button type="button" variant="outline" disabled={questions.length >= 12} onClick={() => onChange([
          ...questions, { id: crypto.randomUUID(), label: "", required: false, options: [] },
        ])}>Add question</Button>
      </fieldset>
    </div>
  );
}
