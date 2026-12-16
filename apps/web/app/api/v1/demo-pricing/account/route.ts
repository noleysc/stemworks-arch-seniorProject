/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import type { DemoSubscription, Prisma } from "@/generated/demo-client";
import type { DemoSessionState } from "@/lib/auth/session";
import { calculateQuote, financialBlock, hasBlock, intervalSchema } from "@/lib/demo/pricing";
import { accountName, customerActor, demoEndpoint, DemoError, demoTransaction, requireAccountOwner } from "@/lib/demo/server";
import {
  changeSchema, configurationSchema, currentVentures, ensureFinanceEntity, getCatalog, nextPeriod,
  previewConfiguration, priceConfiguration, utcDay,
} from "@/lib/demo/subscription";

async function state(tx: Prisma.TransactionClient, session: DemoSessionState, renew = false) {
  const key = session.activeVenture;
  const account = await tx.demoCommercialAccount.findUnique({ where: { key }, include: { subscription: true, finance: true } });
  let subscription = account?.subscription ?? null;
  let now = utcDay(account?.clock ?? undefined);
  const published = await getCatalog(tx);
  if (renew && (!subscription || subscription.status !== "active")) throw new DemoError("There is no active subscription to renew.");
  if (subscription?.status === "active" && (renew || now >= subscription.periodEnd)) {
    if (renew) {
      now = subscription.periodEnd;
      await tx.demoCommercialAccount.update({ where: { key }, data: { clock: now } });
    }
    subscription = await advance(tx, session, subscription, now, published);
  }
  const catalog = subscription?.status === "active" ? await getCatalog(tx, subscription.catalogVersion) : published;
  const active = subscription?.status === "active" && hasBlock(catalog.rules, currentVentures(subscription.effective), financialBlock);
  return {
    name: accountName(session), now, catalog, renewalCatalog: published, subscription,
    financeAccess: active ? "active" : account?.finance ? "historical" : "none",
  };
}

async function advance(
  tx: Prisma.TransactionClient, session: DemoSessionState, subscription: DemoSubscription, now: Date,
  published: Awaited<ReturnType<typeof getCatalog>>,
) {
  const key = session.activeVenture;
  const effective = currentVentures(subscription.effective);
  const proposed = subscription.pendingInterval ? currentVentures(subscription.pending) : effective;
  const expired = proposed.length === 0;
  const manual = !expired && calculateQuote(published.rules, proposed).manualQuote;
  const interval = intervalSchema.parse(manual ? subscription.interval : subscription.pendingInterval ?? subscription.interval);
  const catalog = manual ? await getCatalog(tx, subscription.catalogVersion) : published;
  const available = new Set(catalog.rules.blocks.filter((block) => block.available).map((block) => block.key));
  const selected = manual ? effective : proposed.map((venture) => ({
    ...venture, blocks: venture.blocks.filter((block) => available.has(block)),
  }));
  let start = subscription.periodEnd;
  let end = nextPeriod(start, interval);
  while (!expired && end <= now) {
    start = end;
    end = nextPeriod(start, interval);
  }
  const updated = await tx.demoSubscription.update({
    where: { accountKey: key },
    data: {
      effective: selected, status: expired ? "expired" : "active", catalogVersion: catalog.version, interval,
      pending: manual ? undefined : [], pendingInterval: manual ? undefined : null,
      periodStart: expired ? subscription.periodStart : start, periodEnd: expired ? subscription.periodEnd : end,
      revision: { increment: 1 },
    },
  });
  // An empty array is the explicit cancellation marker only while a pending interval is set.
  if (!expired && !manual) {
    await ensureFinanceEntity(tx, key, accountName(session), catalog.rules, selected);
  }
  await tx.demoSubscriptionChange.create({ data: {
    accountKey: key, actor: customerActor(session), action: expired ? "expired" : "renewed",
    details: { catalogVersion: catalog.version, manualReview: manual, periodStart: start.toISOString() },
  } });
  return updated;
}

export function GET(request: Request) {
  return demoEndpoint(request, (session) => {
    requireAccountOwner(session);
    return demoTransaction((tx) => state(tx, session));
  });
}

export function POST(request: Request) {
  return demoEndpoint(request, async (session) => {
    requireAccountOwner(session);
    const body = await request.json();
    const key = session.activeVenture;
    if (body?.action === "preview") {
      const input = configurationSchema.parse(body);
      return demoTransaction(async (tx) => {
        const view = await state(tx, session);
        return { ...view, preview: getPreview(view, input) };
      });
    }
    const input = changeSchema.parse(body);
    return demoTransaction(async (tx) => {
      const view = await state(tx, session);
      const { subscription, now, catalog } = view;
      if ((subscription?.revision ?? 0) !== input.revision) throw new DemoError("The subscription changed. Reload and preview again.", 409);
      if (input.action === "renew") return state(tx, session, true);
      if (input.action === "cancel" || input.action === "resume") {
        if (subscription?.status !== "active") throw new DemoError("There is no active subscription.");
        await tx.demoSubscription.update({
          where: { accountKey: key },
          data: {
            pending: [], pendingInterval: input.action === "cancel" ? subscription.interval : null,
            revision: { increment: 1 },
          },
        });
        await tx.demoSubscriptionChange.create({ data: { accountKey: key, actor: customerActor(session), action: input.action, details: {} } });
        return state(tx, session);
      }
      if (input.action !== "apply") throw new DemoError("Unknown subscription action.");
      if (input.catalogVersion !== catalog.version) throw new DemoError("Rates changed. Preview again.", 409);
      const preview = getPreview(view, input);
      if (preview.manualQuote) throw new DemoError("This configuration requires a negotiated quote.");
      const continuing = subscription?.status === "active";
      await tx.demoCommercialAccount.upsert({ where: { key }, create: { key }, update: {} });
      const data = {
        status: "active", catalogVersion: catalog.version, interval: preview.interval,
        effective: preview.effective, pending: preview.pending ? preview.desired : [],
        pendingInterval: preview.pending ? input.interval : null,
        periodStart: continuing ? subscription.periodStart : now,
        periodEnd: continuing ? subscription.periodEnd : nextPeriod(now, preview.interval),
      };
      await tx.demoSubscription.upsert({
        where: { accountKey: key }, create: { accountKey: key, ...data }, update: { ...data, revision: { increment: 1 } },
      });
      await ensureFinanceEntity(tx, key, accountName(session), catalog.rules, preview.effective);
      await tx.demoSubscriptionChange.create({ data: {
        accountKey: key, actor: customerActor(session), action: continuing ? "changed" : "activated",
        details: { dueNowCents: preview.dueNowCents, interval: preview.interval, catalogVersion: catalog.version },
      } });
      return state(tx, session);
    });
  });
}

function getPreview(view: Awaited<ReturnType<typeof state>>, input: { ventures: Parameters<typeof priceConfiguration>[0]; interval: "monthly" | "annual" }) {
  const { catalog, subscription, now } = view;
  for (const venture of input.ventures) {
    if (venture.blocks.some((id) => !catalog.rules.blocks.some((block) => block.key === id && block.available))) {
      throw new DemoError("A selected block is not available in this catalog.");
    }
  }
  const existing = [
    ...currentVentures(subscription?.effective),
    ...currentVentures(subscription?.pending),
  ];
  const proposed = priceConfiguration(input.ventures, existing, now);
  const preview = previewConfiguration(catalog.rules, subscription, proposed, input.interval, now);
  return { ...preview, renewalQuote: calculateQuote(view.renewalCatalog.rules, proposed) };
}
