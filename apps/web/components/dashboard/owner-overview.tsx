import { Building2, CalendarRange, CircleDollarSign, Layers3 } from "lucide-react";
import type { OwnerOverview as Overview } from "@/lib/demo/owner-overview";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

const panel = "min-w-0 rounded-2xl border border-stone-900/10 bg-white/90 p-5";
const title = "font-display text-2xl text-stone-950";

export function OwnerOverview({ overview }: { overview: Overview | null }) {
  if (!overview) return <p role="status" className={panel}>
    Subscription statistics are unavailable. You can still open a business below.
  </p>;
  const { accounts, ventures, monthlyPlans, renewals, cancellations, mrr, arr, atRisk } = overview;
  const metrics = [
    { label: "Active ventures", value: ventures.length, icon: Building2 },
    { label: "Active subscriptions", value: accounts.length, icon: Layers3 },
    { label: "Monthly recurring revenue", value: formatMoney(mrr), icon: CircleDollarSign },
    { label: "Annual recurring revenue", value: formatMoney(arr), icon: CalendarRange },
  ];
  return <section aria-label="Subscription overview" className="space-y-4">
    <dl className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {metrics.map(({ label, value, icon: Icon }) => <div key={label} className="flex min-w-0 flex-col justify-between rounded-2xl border border-stone-900/10 bg-white/90 p-3 sm:p-5">
        <dt className="flex items-center gap-2 text-xs font-medium text-stone-600 sm:text-sm">
          <Icon aria-hidden className="hidden size-4 shrink-0 text-emerald-800 sm:block" />{label}
        </dt>
        <dd className="mt-3 break-words font-display text-2xl tabular-nums sm:text-4xl">{value}</dd>
      </div>)}
    </dl>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr]">
      <section className={`${panel} md:col-span-2 xl:col-span-1`}>
        <h2 className={title}>Monthly revenue by venture</h2>
        {!ventures.length ? <p className="mt-3 text-sm text-stone-600">
          Revenue will appear here when a business activates a subscription.
        </p> : <>
          <ul className="mt-4 max-h-56 space-y-4 overflow-y-auto pr-2">
            {ventures.map(v => <li key={`${v.key}:${v.id}`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="break-words [overflow-wrap:anywhere]">{v.name}
                  {v.name !== v.account && <span className="text-stone-500"> · {v.account}</span>}
                </span>
                <span className="font-medium tabular-nums">{formatMoney(v.cents)}</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-stone-100" aria-hidden>
                <div className="h-full rounded-full bg-emerald-700" style={{ width: `${mrr ? 100 * v.cents / mrr : 0}%` }} />
              </div>
            </li>)}
          </ul>
          <p className="mt-3 text-xs text-stone-500">Shared fees are split evenly among participating ventures.</p>
        </>}
      </section>
      <section className={panel}>
        <h2 className={title}>Billing cycles</h2>
        <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-stone-100" aria-hidden>
          {accounts.length > 0 && <>
            <div className="bg-emerald-700" style={{ width: `${100 * monthlyPlans / accounts.length}%` }} />
            <div className="flex-1 bg-slate-700" />
          </>}
        </div>
        <dl className="mt-4 space-y-3 text-sm">
          <div className="flex justify-between">
            <dt><span className="mr-2 inline-block size-2.5 rounded-full bg-emerald-700" />Monthly</dt><dd>{monthlyPlans}</dd>
          </div>
          <div className="flex justify-between">
            <dt><span className="mr-2 inline-block size-2.5 rounded-full bg-slate-700" />Annual</dt><dd>{accounts.length - monthlyPlans}</dd>
          </div>
        </dl>
      </section>
      <section className={`${panel} space-y-4`}>
        <h2 className={title}>Renewals &amp; cancellations</h2>
        <Schedule label="Renewals in the next 30 days" entries={renewals} />
        <Schedule label="Pending cancellations" entries={cancellations} />
        <p className="flex flex-wrap justify-between gap-2 border-t pt-3 text-sm text-stone-600">
          Monthly revenue at risk <strong className="text-stone-950">{formatMoney(atRisk)}</strong>
        </p>
      </section>
    </div>
    <p className="text-xs leading-5 text-stone-600">
      Revenue estimates use active subscriptions after discounts, with annual plans spread over 12 months.
      Cancellations count until the period ends. Payments collected may differ.
    </p>
  </section>;
}

function Schedule({ label, entries }: { label: string; entries: Overview["accounts"] }) {
  return <div className="text-sm">
    <h3 className="flex justify-between gap-2 font-medium">{label}<span>{entries.length}</span></h3>
    {entries.length > 0 && <ul className="mt-2 space-y-1.5 text-stone-600">
      {entries.map(a => <li key={a.key} className="flex flex-wrap justify-between gap-x-3">
        <span>{a.name}</span><time dateTime={a.end}>{formatDate(a.end)}</time>
      </li>)}
    </ul>}
  </div>;
}
