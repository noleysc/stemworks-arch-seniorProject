/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { PropsWithChildren } from "react";
import { buttonVariants } from "@/components/ui/button";
import { fieldControlClassName } from "@/components/ui/input";
import { requestJson } from "@/lib/http";
import { cn } from "@/lib/utils";

export const panel = "space-y-4 rounded-2xl border border-stone-200 bg-white p-5";
export const input = `${fieldControlClassName} min-h-9 bg-background py-1`;
const demoAction = "h-auto min-h-9 whitespace-normal text-left";
export const button = cn(buttonVariants({ variant: "outline" }), demoAction);
export const primary = cn(buttonVariants(), demoAction);
export const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
export const today = () => new Date().toISOString().slice(0, 10);

export function Field({ label, children }: PropsWithChildren<{ label: string }>) {
  return <label className="block space-y-1 text-sm font-medium"><span>{label}</span>{children}</label>;
}

export function postJson<T>(url: string, payload: object) {
  return requestJson<T>(url, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  }, "The demo request failed.");
}
