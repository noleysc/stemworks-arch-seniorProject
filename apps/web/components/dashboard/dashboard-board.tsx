/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { DashboardTodoList } from "@/components/dashboard/todo-list";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import type { DashboardPayload } from "@/lib/dashboard/types";
import { formatDate, formatTimeZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { RequestError, requestErrorMessage, requestJson } from "@/lib/http";

const tokenClass: Record<string, string> = {
  rooms: "bg-stone-950",
  dining: "bg-amber-800",
  gatherings: "bg-stone-400",
  jade: "bg-emerald-800",
  experiences: "bg-teal-800",
  haven: "bg-stone-600",
  stemworks: "bg-stone-800",
};

export function DashboardBoard({
  tenantKey,
  ventureOptions,
  financeSummary,
}: {
  tenantKey: string;
  ventureOptions: { key: string; name: string }[];
  /** Optional account-wide posted financials, rendered below the Command board header card. */
  financeSummary?: React.ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const venture = searchParams.get("venture") ?? "";
  const horizon = searchParams.get("horizon") === "12m" ? "12m" : "90d";
  const [payload, setPayload] = useState<DashboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(true);
  const requestId = useRef(0);

  async function load() {
    const currentRequest = ++requestId.current;
    setPending(true);
    setError(null);
    const query = new URLSearchParams({ tenant: tenantKey });
    if (venture) query.set("venture", venture);
    if (horizon === "12m") query.set("horizon", "12m");
    try {
      const body = await requestJson<DashboardPayload>(`/api/v1/dashboard?${query.toString()}`, {}, "We couldn’t load the dashboard. Refresh the page or choose another section.");
      if (!body.header || !Array.isArray(body.ventures)) throw new RequestError("We couldn’t load the dashboard. Please try again.");
      if (currentRequest !== requestId.current) return;
      setPayload(body);
    } catch (error) {
      if (currentRequest !== requestId.current) return;
      setPayload(null);
      setError(requestErrorMessage(error, "We couldn’t load the dashboard. Please try again."));
    } finally {
      if (currentRequest === requestId.current) setPending(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantKey, venture, horizon]);

  function setQuery(next: { venture?: string; horizon?: string }) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tenant", tenantKey);
    if ("venture" in next) {
      if (next.venture) params.set("venture", next.venture);
      else params.delete("venture");
    }
    if ("horizon" in next) {
      if (next.horizon === "12m") params.set("horizon", "12m");
      else params.delete("horizon");
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  }

  if (pending && !payload) {
    return <p className="text-sm text-stone-500">Loading the board.</p>;
  }

  if (error && !payload) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-6">
        <p role="alert" className="text-sm text-stone-700">{error}</p>
        <Button className="mt-4" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    );
  }

  if (!payload) return null;

  const gap = payload.header.potentialCents - payload.header.confirmedCents;
  const countdown = payload.header.nextMilestone
    ? countdownLabel(payload.businessDate, payload.header.nextMilestone.dueOn)
    : null;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2 min-[2200px]:grid-cols-[2fr_1fr_1.25fr]">
      <section className="col-span-full min-w-0 space-y-5 rounded-2xl border border-stone-200 bg-white p-5 min-[2200px]:col-span-1">
        <PageHeader
          title="Command board"
          eyebrow={payload.tenant.name}
          description={`Business date ${formatDate(payload.businessDate)} · ${formatTimeZone(payload.timezone)}`}
          actions={(
            <>
              <FilterChip active={!venture} onClick={() => setQuery({ venture: "" })}>
                All ventures
              </FilterChip>
              {ventureOptions.map((item) => (
                <FilterChip key={item.key} active={venture === item.key} onClick={() => setQuery({ venture: item.key })}>
                  {item.name}
                </FilterChip>
              ))}
            </>
          )}
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <Metric label="Confirmed" value={formatMoney(payload.header.confirmedCents)} />
          <Metric label="Potential" value={formatMoney(payload.header.potentialCents)} />
          <Metric label="Gap" value={formatMoney(gap)} detail="execution target" />
        </div>

        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-sm text-stone-700">
          <p>
            {payload.header.nextMilestone ? (
              <>
                Next: <span className="font-medium text-stone-950">{payload.header.nextMilestone.title}</span>
                {countdown ? <span className="text-stone-500"> · {countdown}</span> : null}
              </>
            ) : (
              "No open milestone in this view."
            )}
          </p>
          {payload.header.topAlert ? <p className="text-amber-900">{payload.header.topAlert.body}</p> : null}
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="font-display text-2xl">Attention</h2>
        {payload.attention.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">Nothing due in the next 3 days.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {payload.attention.map((item, index) => (
              <li key={`${item.body}-${index}`} className="text-sm text-stone-700">
                {item.body}
              </li>
            ))}
          </ul>
        )}
      </section>

      <DashboardTodoList tenantKey={tenantKey} />

      {financeSummary && <div className="col-span-full min-w-0">{financeSummary}</div>}

      <section className={cn(
        "col-span-full grid min-w-0 gap-4",
        payload.ventures.length === 1 && "xl:col-span-1",
        // Keep four cards in balanced rows until all four fit together.
        payload.ventures.length === 4
          ? "lg:grid-cols-2 min-[1744px]:grid-cols-4"
          : "lg:grid-cols-[repeat(auto-fit,minmax(21rem,1fr))]",
      )}>
        {payload.ventures.map((card) => (
          <article
            key={card.key}
            className={cn(
              "rounded-2xl border border-stone-200 bg-white p-5",
              !card.expanded && "opacity-90",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className={cn("h-2.5 w-2.5 rounded-full", tokenClass[card.colorToken] ?? "bg-stone-500")} />
                  <h3 className="font-display text-2xl text-stone-950">{card.name}</h3>
                </div>
                <p className="mt-1 text-sm text-stone-500">{card.statusLabel}</p>
              </div>
              <Link href={card.detailHref} className="text-sm underline underline-offset-4">
                Open
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-stone-500">Confirmed</p>
                <p className="font-medium">{formatMoney(card.confirmedCents)}</p>
              </div>
              <div>
                <p className="text-stone-500">Potential</p>
                <p className="font-medium">{formatMoney(card.potentialCents)}</p>
              </div>
            </div>
            {card.openCount > 0 && card.confirmedCents === 0 && card.potentialCents === 0 ? (
              <p className="mt-3 text-sm text-stone-600">Open stays have no amount yet.</p>
            ) : null}
            {card.topItems.length === 0 ? (
              <p className="mt-4 text-sm text-stone-600">No deals in motion.</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {card.topItems.map((item) => (
                  <li key={`${item.label}-${item.kind}`} className="flex justify-between gap-3 text-sm">
                    <span>
                      <span className="font-medium">{item.label}</span>
                      <span className="text-stone-500"> · {item.stage}</span>
                    </span>
                    <span>{formatMoney(item.valueCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </section>

      <section className={cn(
        "col-span-full min-w-0 rounded-2xl border border-stone-200 bg-white p-5",
        payload.ventures.length === 1 && "xl:col-span-1 min-[2200px]:col-span-2",
      )}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-2xl">Timeline</h2>
          <div className="flex gap-2">
            <FilterChip active={horizon === "90d"} onClick={() => setQuery({ horizon: "90d" })}>
              90 days
            </FilterChip>
            <FilterChip active={horizon === "12m"} onClick={() => setQuery({ horizon: "12m" })}>
              12 months
            </FilterChip>
          </div>
        </div>
        {payload.milestones.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">No open milestones in this horizon.</p>
        ) : (
          <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3">
            {payload.milestones.map((item) => (
              <div key={item.id} className="min-w-0 break-words rounded-xl border border-stone-200 p-3">
                <span className={cn("mb-2 inline-block h-1.5 w-10 rounded-full", tokenClass[item.colorToken] ?? "bg-stone-500")} />
                <p className="text-sm font-medium text-stone-950">{item.title}</p>
                <p className="mt-1 text-xs text-stone-500">{formatDate(item.dueOn)}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-stone-200 bg-stone-50 p-4">
      <p className="text-xs uppercase tracking-[0.16em] text-stone-500">{label}</p>
      <p className="mt-2 break-words font-display text-3xl">{value}</p>
      {detail ? <p className="text-sm text-stone-500">{detail}</p> : null}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full px-3 py-1.5 text-sm",
        active ? "bg-stone-950 text-white" : "bg-stone-50 text-stone-600 ring-1 ring-stone-200",
      )}
    >
      {children}
    </button>
  );
}

function countdownLabel(businessDate: string, dueOn: string) {
  const start = Date.parse(`${businessDate}T00:00:00Z`);
  const end = Date.parse(`${dueOn}T00:00:00Z`);
  const delta = Math.round((end - start) / 86_400_000);
  if (delta <= 0) return "Today";
  if (delta === 1) return "Tomorrow";
  return `In ${delta} days`;
}
