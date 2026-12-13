/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { changePassword } from "@/app/account-actions";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { PasswordChangeSurface } from "@/lib/auth/change-password";

function PasswordField({
  label,
  name,
  autoComplete,
}: {
  label: string;
  name: string;
  autoComplete: "current-password" | "new-password";
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-stone-800">{label}</label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          required
          className="w-full rounded-lg border border-stone-300 bg-white py-2.5 pl-3 pr-12 text-base text-stone-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-stone-600"
        />
        <button
          type="button"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-controls={id}
          onClick={() => setVisible(!visible)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-stone-600 hover:text-stone-950"
        >
          <Icon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function ChangePasswordDialog({
  surface,
  className,
  disabled,
}: {
  surface: PasswordChangeSurface;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = new FormData(event.currentTarget);
    if (form.get("newPassword") !== form.get("confirmation")) {
      setError("The new passwords don’t match.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const result = await changePassword(surface, form);
      if ("ok" in result) setChanged(true);
      else setError(result.error);
    } catch {
      setError("Couldn’t change your password right now. Try again shortly.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      if (pending) return;
      setOpen(nextOpen);
      if (nextOpen) {
        setChanged(false);
        setError(null);
      }
    }}>
      <DialogTrigger asChild>
        <button type="button" className={className} disabled={disabled}>Change password</button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-sm overflow-y-auto rounded-2xl bg-white">
        <DialogTitle>Change password</DialogTitle>
        <DialogDescription aria-live="polite">
          {changed ? "Your password has been changed." : "Enter your current password, then enter your new password twice."}
        </DialogDescription>
        {changed ? (
          <DialogClose asChild>
            <button type="button" className="justify-self-start rounded-lg bg-stone-950 px-4 py-2 text-sm font-medium text-white">
              Done
            </button>
          </DialogClose>
        ) : (
          <form method="post" onSubmit={submit} aria-busy={pending}>
            <fieldset disabled={pending} className="space-y-4">
              <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" />
              <PasswordField label="New password" name="newPassword" autoComplete="new-password" />
              <PasswordField label="Confirm new password" name="confirmation" autoComplete="new-password" />
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              <button
                type="submit"
                className="rounded-lg bg-stone-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {pending ? "Changing password…" : "Save password"}
              </button>
            </fieldset>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
