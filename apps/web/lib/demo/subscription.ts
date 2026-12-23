/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { DemoSubscription, Prisma } from "@/generated/demo-client";
import { z } from "zod";
import { seedChart } from "./chart";
import {
  calculateQuote, catalogSchema, demoCatalog, financialBlock, hasBlock, intervalSchema, multiplyAndRound,
  ventureList, type Catalog, type PricedVenture, type VentureInput,
} from "./pricing";

export const configurationSchema = z.object({ ventures: ventureList, interval: intervalSchema });
export const changeSchema = z.discriminatedUnion("action", [
  configurationSchema.extend({ action: z.literal("apply"), revision: z.number().int().min(0), catalogVersion: z.number().int().min(0) }),
  z.object({ action: z.enum(["cancel", "renew", "resume"]), revision: z.number().int().positive() }),
]);

export function currentVentures(value: Prisma.JsonValue | null | undefined): PricedVenture[] {
  return Array.isArray(value) ? value as PricedVenture[] : [];
}

export async function getCatalog(tx: Prisma.TransactionClient, version?: number) {
  if (version === 0) return { version: 0, rules: demoCatalog };
  const saved = version === undefined
    ? await tx.demoPricingCatalog.findFirst({ orderBy: { version: "desc" } })
    : await tx.demoPricingCatalog.findUnique({ where: { version } });
  if (!saved && version !== undefined) throw new Error("Subscription catalog version missing");
  return saved ? { version: saved.version, rules: catalogSchema.parse(saved.rules) } : { version: 0, rules: demoCatalog };
}

const dayMs = 86_400_000;
export function utcDay(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function nextPeriod(start: Date, interval: "monthly" | "annual") {
  const offset = interval === "annual" ? 12 : 1;
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + offset;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), days)));
}

// The owner overview projects overdue periods without writing renewals or audit entries.
export function renewalTerms(subscription: DemoSubscription, now: Date, published: Catalog) {
  const effective = currentVentures(subscription.effective);
  const proposed = subscription.pendingInterval ? currentVentures(subscription.pending) : effective;
  const expired = proposed.length === 0;
  const manual = !expired && calculateQuote(published, proposed).manualQuote;
  const interval = intervalSchema.parse(manual ? subscription.interval : subscription.pendingInterval ?? subscription.interval);
  const available = new Set(published.blocks.filter(block => block.available).map(block => block.key));
  const selected = manual ? effective : proposed.map(venture => ({
    ...venture, blocks: venture.blocks.filter(block => available.has(block)),
  }));
  let start = subscription.periodEnd;
  let end = nextPeriod(start, interval);
  while (!expired && end <= now) {
    start = end;
    end = nextPeriod(start, interval);
  }
  return { selected, interval, expired, manual, start, end };
}

export function priceConfiguration(input: VentureInput[], previous: PricedVenture[], now: Date) {
  const existing = new Map(previous.map((venture) => [venture.id, venture.createdAt]));
  const priorMaximum = Math.max(now.getTime() - 1, ...previous.map((venture) => Date.parse(venture.createdAt)));
  const stamp = new Date(priorMaximum + 1).toISOString();
  return input.map((venture) => ({ ...venture, createdAt: existing.get(venture.id) ?? stamp }));
}

export function mergeImmediate(previous: PricedVenture[], proposed: PricedVenture[]): PricedVenture[] {
  const changes = new Map(proposed.map((venture) => [venture.id, venture]));
  const combined = previous.map((old) => {
    const next = changes.get(old.id);
    if (!next) return old;
    changes.delete(old.id);
    return {
      ...next, employees: Math.max(old.employees, next.employees), locations: Math.max(old.locations, next.locations),
      blocks: Array.from(new Set([...old.blocks, ...next.blocks])),
    };
  });
  return [...combined, ...Array.from(changes.values())];
}

function normalized(ventures: PricedVenture[]) {
  return JSON.stringify([...ventures].sort((a, b) => a.id.localeCompare(b.id))
    .map((venture) => [
      venture.id, venture.name, venture.industry, venture.operatingType, venture.employees,
      venture.locations, [...venture.blocks].sort(), venture.createdAt,
    ]));
}

export function previewConfiguration(
  rules: Catalog, current: DemoSubscription | null, desired: PricedVenture[],
  requestedInterval: "monthly" | "annual", now: Date,
) {
  const active = current?.status === "active";
  const previous = active ? currentVentures(current.effective) : [];
  const effective = active ? mergeImmediate(previous, desired) : desired;
  const desiredQuote = calculateQuote(rules, desired);
  const effectiveQuote = calculateQuote(rules, effective);
  const previousQuote = calculateQuote(rules, previous);
  const requested = normalized(desired);
  const interval = active ? intervalSchema.parse(current.interval) : requestedInterval;
  const amount = (quote: ReturnType<typeof calculateQuote>) => interval === "annual" ? quote.annualCents : quote.monthlyCents;
  let dueNowCents = amount(effectiveQuote);
  if (active) {
    const totalDays = Math.max(1, (current.periodEnd.getTime() - current.periodStart.getTime()) / dayMs);
    const remainingDays = Math.min(totalDays, Math.max(0, (current.periodEnd.getTime() - now.getTime()) / dayMs));
    dueNowCents = multiplyAndRound(Math.max(0, dueNowCents - amount(previousQuote)), remainingDays, totalDays);
  }
  return {
    desired, desiredQuote, effective, effectiveQuote, dueNowCents, interval,
    manualQuote: desiredQuote.manualQuote || effectiveQuote.manualQuote,
    configurationChanged: requested !== normalized(previous),
    pending: requested !== normalized(effective) || interval !== requestedInterval,
  };
}

export async function ensureFinanceEntity(
  tx: Prisma.TransactionClient, key: string, name: string, catalog: Catalog, effective: PricedVenture[],
) {
  if (hasBlock(catalog, effective, financialBlock)) {
    const entity = await tx.demoLegalEntity.upsert({ where: { accountKey: key }, create: { accountKey: key, name }, update: {} });
    await seedChart(tx, entity.id);
  }
}
