import type { DemoSubscription } from "@/generated/demo-client";
import { getVenture, isVentureKey } from "@/lib/auth/ventures";
import type { DemoSessionState } from "@/lib/auth/session";
import { calculateQuote, intervalSchema, multiplyAndRound, type Catalog, type PricedVenture } from "./pricing";
import { demoTransaction, hasPricingFinanceSession, requirePlatformOwner } from "./server";
import { currentVentures, getCatalog, renewalTerms, utcDay } from "./subscription";

type Subscription = DemoSubscription & { account: { clock: Date | null } };

// Split infrastructure across all ventures and shared modules across participants.
// Round cumulative shares so the displayed amounts sum to the subscription's MRR.
function contributions(ventures: PricedVenture[], quote: ReturnType<typeof calculateQuote>, monthly: number) {
  const weights = new Map(ventures.map(v => [v.id, 0]));
  for (const line of quote.lines) {
    const ids = line.ventureIds.length ? line.ventureIds : Array.from(weights.keys());
    ids.forEach((id, index) => {
      const share = Math.floor(line.monthlyCents / ids.length) + Number(index < line.monthlyCents % ids.length);
      weights.set(id, (weights.get(id) ?? 0) + share);
    });
  }
  let cumulative = 0;
  let allocated = 0;
  return ventures.map(({ id, name }) => {
    cumulative += weights.get(id) ?? 0;
    const target = quote.monthlyCents ? multiplyAndRound(monthly, cumulative, quote.monthlyCents) : 0;
    const cents = target - allocated;
    allocated = target;
    return { id, name, cents };
  });
}

export function summarizeSubscriptions(
  subscriptions: Subscription[], catalogs: Map<number, Catalog>, published: Catalog, today = new Date(),
) {
  const accounts = subscriptions.flatMap(subscription => {
    const now = utcDay(subscription.account.clock ?? today);
    if (subscription.status !== "active" || subscription.periodStart > now) return [];
    const renewal = now >= subscription.periodEnd ? renewalTerms(subscription, now, published) : null;
    if (renewal?.expired) return [];
    const ventures = renewal?.selected ?? currentVentures(subscription.effective);
    if (!ventures.length) return [];
    const catalog = renewal && !renewal.manual ? published : catalogs.get(subscription.catalogVersion);
    if (!catalog) throw new Error("Missing subscription catalog.");
    const interval = renewal?.interval ?? intervalSchema.parse(subscription.interval);
    const quote = calculateQuote(catalog, ventures);
    const monthly = interval === "annual" ? quote.annualMonthlyEquivalentCents : quote.monthlyCents;
    const end = renewal?.end ?? subscription.periodEnd;
    const cancelling = !renewal && Boolean(subscription.pendingInterval) && !currentVentures(subscription.pending).length;
    const key = subscription.accountKey;
    return [{
      key, name: isVentureKey(key) ? getVenture(key).name : key, interval, monthly,
      annual: interval === "annual" ? quote.annualCents : monthly * 12,
      modules: new Set(ventures.flatMap(v => v.blocks)).size,
      ventures: contributions(ventures, quote, monthly),
      end: end.toISOString().slice(0, 10), cancelling,
      renewing: !cancelling && end.getTime() - now.getTime() <= 30 * 86_400_000,
    }];
  }).sort((a, b) => a.end.localeCompare(b.end));
  const cancellations = accounts.filter(a => a.cancelling);
  return {
    accounts, cancellations, renewals: accounts.filter(a => a.renewing),
    ventures: accounts.flatMap(a => a.ventures.map(v => ({ ...v, account: a.name, key: a.key })))
      .sort((a, b) => b.cents - a.cents),
    monthlyPlans: accounts.filter(a => a.interval === "monthly").length,
    mrr: accounts.reduce((sum, a) => sum + a.monthly, 0),
    arr: accounts.reduce((sum, a) => sum + a.annual, 0),
    atRisk: cancellations.reduce((sum, a) => sum + a.monthly, 0),
  };
}

export type OwnerOverview = ReturnType<typeof summarizeSubscriptions>;

export async function loadOwnerOverview(session: DemoSessionState) {
  requirePlatformOwner(session);
  if (!hasPricingFinanceSession(session)) return null;
  return demoTransaction(async tx => {
    const subscriptions = await tx.demoSubscription.findMany({
      where: { status: "active" }, include: { account: { select: { clock: true } } },
    });
    const published = await getCatalog(tx);
    const catalogs = new Map([[published.version, published.rules]]);
    for (const { catalogVersion } of subscriptions) {
      if (!catalogs.has(catalogVersion)) catalogs.set(catalogVersion, (await getCatalog(tx, catalogVersion)).rules);
    }
    return summarizeSubscriptions(subscriptions, catalogs, published.rules);
  });
}
