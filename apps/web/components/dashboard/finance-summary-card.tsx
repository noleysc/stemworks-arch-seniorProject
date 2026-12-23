/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { money } from "@/components/demo/demo-ui";
import { Button } from "@/components/ui/button";
import {
  buildSummary, classifyFailure, financeRoute, isCurrentResponse, mismatchFailure, summaryPeriod, summaryUrl,
  type Figure, type SummaryFailure, type SummaryView,
} from "@/lib/demo/finance-summary";
import { RequestError, requestJson } from "@/lib/http";
import { cn } from "@/lib/utils";

type State = { status: "loading" } | { status: "ready"; view: SummaryView } | { status: "failure"; failure: SummaryFailure };

/**
 * Account-wide posted ledger actuals for the Command Board. Reads the existing finance overview
 * (server-side permissions and entitlements apply unchanged), keeps nothing outside component
 * state, and shows figures only for the account the dashboard is displaying.
 */
export function FinanceSummaryCard({ tenantKey, accountOwner }: { tenantKey: string; accountOwner: boolean }) {
  const venture = useSearchParams().get("venture");
  const [state, setState] = useState<State>({ status: "loading" });
  const [reload, setReload] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const requestId = ++latest.current;
    const controller = new AbortController();
    // Clear any figures immediately; nothing from a previous account or request is shown while loading.
    setState({ status: "loading" });
    requestJson<unknown>(summaryUrl(summaryPeriod()), { cache: "no-store", signal: controller.signal }, "We couldn't load posted financials.")
      .then((body) => {
        if (!isCurrentResponse(requestId, latest.current, controller.signal.aborted)) return;
        const result = buildSummary(body, tenantKey);
        if (result.kind === "ready") setState({ status: "ready", view: result.view });
        else setState({ status: "failure", failure: result.kind === "mismatch" ? mismatchFailure : classifyFailure({}, accountOwner) });
      })
      .catch((error: unknown) => {
        if (!isCurrentResponse(requestId, latest.current, controller.signal.aborted)) return;
        setState({ status: "failure", failure: classifyFailure(error instanceof RequestError ? { status: error.status, message: error.message } : {}, accountOwner) });
      });
    return () => controller.abort();
  }, [tenantKey, accountOwner, reload]);

  const view = state.status === "ready" ? state.view : null;
  return (
    <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5" aria-labelledby="posted-financials-title" aria-busy={state.status === "loading"}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id="posted-financials-title" className="font-display text-2xl">Posted financials</h2>
          {view ? (
            <p className="mt-1 text-sm text-stone-500">
              {view.entityName} · Posted ledger actuals · {view.period.basis === "cash" ? "Cash" : "Accrual"} basis · Month to date {view.period.from} to {view.period.to}
            </p>
          ) : null}
        </div>
        <Link href={financeRoute} className="shrink-0 text-sm underline underline-offset-4">Open Financial Management</Link>
      </div>

      {state.status === "loading" ? <p className="text-sm text-stone-500" aria-live="polite">Loading posted financials…</p> : null}

      {state.status === "failure" ? (
        <div className="rounded-xl border border-dashed border-stone-300 p-4 text-sm text-stone-700" role="status">
          <p>{state.failure.message}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {state.failure.link ? <Button asChild variant="outline" size="sm"><Link href={state.failure.link.href}>{state.failure.link.label}</Link></Button> : null}
            {state.failure.retry ? <Button variant="outline" size="sm" onClick={() => setReload((value) => value + 1)}>Retry</Button> : null}
          </div>
        </div>
      ) : null}

      {view ? (
        <>
          {(view.historical || view.pendingEvents > 0) ? (
            <div className="flex flex-wrap gap-2 text-xs">
              {view.historical ? <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-900">Read-only · subscription inactive (historical access)</span> : null}
              {view.pendingEvents > 0 ? (
                <span className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 font-medium text-stone-700">
                  {view.pendingEvents} awaiting approval · not included
                </span>
              ) : null}
            </div>
          ) : null}
          {/* Groups stack so each has the full card width for its figures. */}
          <div className="grid gap-4">
            <FigureGroup title="This period" subtitle={`${view.period.from} to ${view.period.to}`} figures={view.activity} />
            <FigureGroup title="Balances" subtitle={`As of ${view.period.to}`} figures={view.balances} />
          </div>
          <div className="space-y-1 text-xs text-stone-500">
            {view.cogsCents !== 0 ? <p>Net income is after cost of goods sold of {money(view.cogsCents)}, shown in Financial Management.</p> : null}
            <p>{view.periodEntries === 0
              ? "No posted cash-basis activity in this period yet. Balances still reflect earlier posted activity."
              : `${view.periodEntries} posted ${view.periodEntries === 1 ? "entry" : "entries"} in this period.`}</p>
            {venture ? <p>These figures cover {view.entityName} as a whole. The ledger is not split by venture, so the venture filter does not change them.</p> : null}
            <p>Posted actuals only. Pipeline amounts on this board and items awaiting approval are not included.</p>
          </div>
        </>
      ) : null}
    </section>
  );
}

function FigureGroup({ title, subtitle, figures }: { title: string; subtitle: string; figures: Figure[] }) {
  return (
    <div className="min-w-0 space-y-2">
      <h3 className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold text-stone-900">{title}<span className="text-xs font-normal text-stone-500">{subtitle}</span></h3>
      {/* Cards flow to the container width: at least 13rem each (room for amounts such as -$12,345,678.90),
          or the full width on very narrow screens. */}
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(13rem,100%),1fr))] gap-2">
        {figures.map((figure) => (
          <div key={figure.key} className="min-w-0 rounded-2xl border border-stone-200 bg-stone-50 p-3">
            <dt className="break-words text-xs uppercase tracking-[0.16em] text-stone-500">{figure.label}</dt>
            {/* Amounts stay on one line: no break at the minus sign or between digits. */}
            <dd className={cn("mt-1 overflow-x-auto whitespace-nowrap text-xl font-medium", figure.cents < 0 && "text-red-700")}>{money(figure.cents)}</dd>
            {figure.note ? <dd className="text-xs text-red-700">{figure.note}</dd> : null}
          </div>
        ))}
      </dl>
    </div>
  );
}
