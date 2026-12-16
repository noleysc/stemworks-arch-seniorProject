/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { changePassword } from "@/app/account-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
        <Input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          required
          className="bg-background pr-12"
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
  requiresEmailSignIn = false,
}: {
  surface: PasswordChangeSurface;
  className?: string;
  disabled?: boolean;
  requiresEmailSignIn?: boolean;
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

  const description = requiresEmailSignIn
    ? "This demo session doesn’t use a password. Sign in with your account email to change your password."
    : changed ? "Your password has been changed." : "Enter your current password, then enter your new password twice.";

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
        <DialogDescription aria-live="polite">{description}</DialogDescription>
        {requiresEmailSignIn ? (
          <Button asChild className="justify-self-start">
            <Link href="/login?logout=1" prefetch={false}>Sign in with email</Link>
          </Button>
        ) : changed ? (
          <DialogClose asChild>
            <Button type="button" className="justify-self-start">Done</Button>
          </DialogClose>
        ) : (
          <form method="post" onSubmit={submit} aria-busy={pending}>
            <fieldset disabled={pending} className="space-y-4">
              <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" />
              <PasswordField label="New password" name="newPassword" autoComplete="new-password" />
              <PasswordField label="Confirm new password" name="confirmation" autoComplete="new-password" />
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              <Button type="submit" disabled={pending}>
                {pending ? "Changing password…" : "Save password"}
              </Button>
            </fieldset>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
