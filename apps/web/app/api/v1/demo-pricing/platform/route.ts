/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";
import type { Prisma } from "@/generated/demo-client";
import { catalogSchema, intervalSchema } from "@/lib/demo/pricing";
import { demoEndpoint, DemoError, demoTransaction, requirePlatformOwner } from "@/lib/demo/server";
import { getCatalog } from "@/lib/demo/subscription";

const versionNumber = z.number().int().min(0).max(2_147_483_646);
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish"), version: versionNumber, rules: catalogSchema }),
  z.object({ action: z.literal("restore"), version: versionNumber, sourceVersion: versionNumber }),
  z.object({
    action: z.literal("manualQuote"), accountName: z.string().trim().min(1).max(120),
    notes: z.string().trim().min(1).max(1000), amountCents: z.number().int().positive().max(1_000_000_000),
    interval: intervalSchema,
  }),
]);

async function catalogHistory(tx: Prisma.TransactionClient) {
  const versions = await tx.demoPricingCatalog.findMany({
    orderBy: { version: "desc" },
    select: { version: true, actor: true, createdAt: true, restoredFromVersion: true },
  });
  return [...versions, { version: 0, actor: "Original demo catalog", createdAt: null, restoredFromVersion: null }];
}

async function historicalCatalog(tx: Prisma.TransactionClient, version: number) {
  if (version === 0) return getCatalog(tx, 0);
  const saved = await tx.demoPricingCatalog.findUnique({ where: { version }, select: { rules: true } });
  if (!saved) throw new DemoError("That catalog version was not found.", 404);
  return { version, rules: catalogSchema.parse(saved.rules) };
}

export function GET(request: Request) {
  return demoEndpoint(request, (session) => {
    requirePlatformOwner(session);
    const requested = new URL(request.url).searchParams.get("version");
    if (requested !== null) {
      const version = z.string().regex(/^\d+$/).transform(Number).pipe(versionNumber).parse(requested);
      return demoTransaction(async (tx) => ({ catalog: await historicalCatalog(tx, version) }));
    }
    return demoTransaction(async (tx) => ({
      catalog: await getCatalog(tx),
      history: await catalogHistory(tx),
      manualQuotes: await tx.demoNegotiatedQuote.findMany({ orderBy: { createdAt: "desc" }, take: 25 }),
    }));
  });
}

export function POST(request: Request) {
  return demoEndpoint(request, async (session) => {
    const actor = requirePlatformOwner(session);
    const input = actionSchema.parse(await request.json());
    return demoTransaction(async (tx) => {
      if (input.action === "manualQuote") {
        const { accountName, notes, amountCents, interval } = input;
        return { quote: await tx.demoNegotiatedQuote.create({ data: { accountName, notes, amountCents, interval, actor } }) };
      }
      const current = await getCatalog(tx);
      if (current.version !== input.version) throw new DemoError("Rates changed. Reload before publishing.", 409);
      if (input.action === "restore" && input.sourceVersion >= current.version) {
        throw new DemoError("Choose a previous catalog version to restore.");
      }
      const rules = input.action === "restore" ? (await historicalCatalog(tx, input.sourceVersion)).rules : input.rules;
      const version = current.version + 1;
      await tx.demoPricingCatalog.create({
        data: { version, rules, actor, restoredFromVersion: input.action === "restore" ? input.sourceVersion : null },
      });
      return { catalog: { version, rules }, history: await catalogHistory(tx) };
    });
  });
}
