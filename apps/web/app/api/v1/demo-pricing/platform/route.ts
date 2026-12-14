/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";
import { catalogSchema, intervalSchema } from "@/lib/demo/pricing";
import { demoEndpoint, DemoError, demoTransaction, requirePlatformOwner } from "@/lib/demo/server";
import { getCatalog } from "@/lib/demo/subscription";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish"), version: z.number().int().min(0), rules: catalogSchema }),
  z.object({
    action: z.literal("manualQuote"), accountName: z.string().trim().min(1).max(120),
    notes: z.string().trim().min(1).max(1000), amountCents: z.number().int().positive().max(1_000_000_000),
    interval: intervalSchema,
  }),
]);

export function GET(request: Request) {
  return demoEndpoint(request, (session) => {
    requirePlatformOwner(session);
    return demoTransaction(async (tx) => ({
      catalog: await getCatalog(tx),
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
        const { action: _action, ...quote } = input;
        return { quote: await tx.demoNegotiatedQuote.create({ data: { ...quote, actor } }) };
      }
      const current = await getCatalog(tx);
      if (current.version !== input.version) throw new DemoError("Rates changed. Reload before publishing.", 409);
      await tx.demoPricingCatalog.create({ data: { version: current.version + 1, rules: input.rules, actor } });
      return { catalog: { version: current.version + 1, rules: input.rules } };
    });
  });
}
