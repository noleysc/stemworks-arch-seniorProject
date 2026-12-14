/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { PropsWithChildren } from "react";
import { requestJson } from "@/lib/http";

export const panel = "space-y-4 rounded-2xl border border-stone-200 bg-white p-5";
export const input = "w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm";
export const button = "inline-flex items-center rounded-md border border-stone-300 bg-white px-3 py-2 text-sm hover:bg-stone-100 disabled:opacity-50";
export const primary = "inline-flex items-center rounded-md bg-stone-900 px-3 py-2 text-sm text-white hover:bg-stone-700 disabled:opacity-50";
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
