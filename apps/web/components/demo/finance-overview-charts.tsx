/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import type { PropsWithChildren, ReactNode } from "react";
import {
  barPercent, cashFlowView, formatBasisPoints, marginView, profitLossBars, revenueBreakdown, type ReportFigures,
} from "@/lib/demo/finance-overview";
import { cn } from "@/lib/utils";
import { money, panel } from "./demo-ui";

// Validated with the dataviz palette checker on the white panel surface: positive/negative is a
// blue-red diverging pair; the revenue breakdown uses categorical slots 1-3 with visible labels.
const positive = "bg-[#2a78d6]";
const negative = "bg-[#e34948]";
const segmentColors: Record<string, string> = { cogs: "bg-[#2a78d6]", expenses: "bg-[#eb6834]", netIncome: "bg-[#1baf7a]" };

function ChartCard({ title, description, children, table }: PropsWithChildren<{ title: string; description: string; table: ReactNode }>) {
  return <figure className={cn(panel, "min-w-0")}>
    <figcaption className="space-y-1">
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="text-sm text-stone-600">{description}</p>
    </figcaption>
    {children}
    <details className="text-sm"><summary className="cursor-pointer text-stone-600">View as table</summary>
      <table className="mt-2 w-full text-left text-sm tabular-nums">{table}</table>
    </details>
  </figure>;
}

function Empty({ children }: PropsWithChildren) {
  return <p className="rounded-xl border border-dashed border-stone-300 p-4 text-center text-sm text-stone-600">{children}</p>;
}

function Swatch({ className }: { className: string }) {
  return <span aria-hidden className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-sm", className)} />;
}

/** One labeled bar on a zero baseline. With negatives present the baseline sits in the middle. */
function BarRow({ label, cents, scaleCents, diverging, note }: { label: string; cents: number; scaleCents: number; diverging: boolean; note?: string }) {
  const width = `${barPercent(cents, scaleCents)}%`;
  const bar = (side: "left" | "right") => <div className={cn("flex h-4 flex-1", side === "left" ? "justify-end" : "justify-start")}>
    {((side === "right" && cents > 0) || (side === "left" && cents < 0)) &&
      <div className={cn("h-full", cents > 0 ? cn(positive, "rounded-r-[4px]") : cn(negative, "rounded-l-[4px]"))} style={{ width }} />}
  </div>;
  return <div className="grid grid-cols-[minmax(7rem,9rem)_minmax(0,1fr)_minmax(6.5rem,auto)] items-center gap-3 rounded-md px-1 py-1 text-sm hover:bg-stone-50">
    <span className="text-stone-700">{label}</span>
    <div aria-hidden className="flex items-center">
      {diverging && bar("left")}
      <div className="h-6 w-px shrink-0 bg-[#c3c2b7]" />
      {bar("right")}
    </div>
    <span className="text-right font-medium tabular-nums">{money(cents)}{note && <span className="block text-xs font-normal text-stone-500">{note}</span>}</span>
  </div>;
}

export function ProfitLossChart({ report }: { report: ReportFigures }) {
  const { bars, scaleCents, hasActivity } = profitLossBars(report);
  const diverging = bars.some((bar) => bar.cents < 0);
  return <ChartCard title="Revenue, expenses and net income" description="Posted totals for the selected period and basis."
    table={<><thead><tr className="border-b"><th className="py-1">Line</th><th className="py-1 text-right">Amount</th></tr></thead>
      <tbody>{bars.map((bar) => <tr key={bar.key} className="border-b last:border-0"><td className="py-1">{bar.label}</td><td className="py-1 text-right">{money(bar.cents)}</td></tr>)}</tbody></>}>
    {!hasActivity ? <Empty>No posted revenue or expenses in this period.</Empty> : <div className="space-y-1">
      {bars.map((bar) => <BarRow key={bar.key} label={bar.label} cents={bar.cents} scaleCents={scaleCents} diverging={diverging}
        note={bar.key === "netIncome" && bar.cents < 0 ? "Net loss" : undefined} />)}
      {diverging && <p className="flex flex-wrap gap-4 pt-1 text-xs text-stone-600">
        <span className="inline-flex items-center gap-1.5"><Swatch className={positive} />Positive</span>
        <span className="inline-flex items-center gap-1.5"><Swatch className={negative} />Negative (left of zero)</span>
      </p>}
    </div>}
  </ChartCard>;
}

export function ProfitabilityChart({ report }: { report: ReportFigures }) {
  const view = marginView(report);
  const breakdown = revenueBreakdown(report);
  return <ChartCard title="Profitability" description="Margins as a share of net revenue, from the report's own calculations."
    table={<><thead><tr className="border-b"><th className="py-1">Measure</th><th className="py-1 text-right">Value</th></tr></thead>
      <tbody>
        <tr className="border-b"><td className="py-1">Gross margin</td><td className="py-1 text-right">{report.grossMarginBasisPoints === null ? "N/A" : formatBasisPoints(report.grossMarginBasisPoints)}</td></tr>
        <tr className="border-b"><td className="py-1">Net margin</td><td className="py-1 text-right">{report.netMarginBasisPoints === null ? "N/A" : formatBasisPoints(report.netMarginBasisPoints)}</td></tr>
        <tr><td className="py-1">Gross profit</td><td className="py-1 text-right">{money(report.grossProfitCents)}</td></tr>
      </tbody></>}>
    {!view.meaningful ? <Empty>{view.reason}</Empty> : <div className="space-y-4">
      <div className="space-y-1">
        {view.margins.map((margin) => <div key={margin.key} className="grid grid-cols-[minmax(7rem,9rem)_minmax(0,1fr)_minmax(6.5rem,auto)] items-center gap-3 rounded-md px-1 py-1 text-sm hover:bg-stone-50">
          <span className="text-stone-700">{margin.label}</span>
          <div aria-hidden className="flex items-center">
            <div className="flex h-4 flex-1 justify-end">{margin.basisPoints < 0 && <div className={cn("h-full rounded-l-[4px]", negative)} style={{ width: `${margin.barPercent}%` }} />}</div>
            <div className="h-6 w-px shrink-0 bg-[#c3c2b7]" />
            <div className="flex h-4 flex-1">{margin.basisPoints > 0 && <div className={cn("h-full rounded-r-[4px]", positive)} style={{ width: `${margin.barPercent}%` }} />}</div>
          </div>
          <span className="text-right font-medium tabular-nums">{margin.percentLabel}
            {margin.scaleNote && <span className="block text-xs font-normal text-stone-500">{margin.scaleNote}</span>}</span>
        </div>)}
        <div aria-hidden className="grid grid-cols-[minmax(7rem,9rem)_minmax(0,1fr)_minmax(6.5rem,auto)] gap-3 px-1 text-xs text-stone-500">
          <span /><span className="flex justify-between"><span>−100%</span><span>0%</span><span>100%</span></span><span />
        </div>
      </div>
      {breakdown ? <div className="space-y-2">
        <p className="text-sm font-medium">Where net revenue went</p>
        <div className="flex h-8 w-full gap-[2px]" role="img" aria-label={breakdown.map((part) => `${part.label} ${money(part.cents)}, ${formatBasisPoints(part.shareBasisPoints)}`).join("; ")}>
          {breakdown.filter((part) => part.cents > 0).map((part) => <div key={part.key} tabIndex={0}
            className={cn("group relative h-full first:rounded-l-[4px] last:rounded-r-[4px] outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-stone-900", segmentColors[part.key])}
            style={{ width: `${part.shareBasisPoints / 100}%` }}>
            <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md border bg-white px-2 py-1 text-xs shadow-sm group-hover:block group-focus:block">
              <strong className="block text-sm tabular-nums">{money(part.cents)} · {formatBasisPoints(part.shareBasisPoints)}</strong>{part.label}
            </span>
          </div>)}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
          {breakdown.map((part) => <li key={part.key} className="inline-flex items-center gap-1.5"><Swatch className={segmentColors[part.key]} />
            {part.label} <span className="font-medium text-stone-800">{money(part.cents)} ({formatBasisPoints(part.shareBasisPoints)})</span></li>)}
        </ul>
      </div> : <p className="text-xs text-stone-500">The revenue breakdown appears when costs and expenses do not exceed net revenue.</p>}
    </div>}
  </ChartCard>;
}

export function CashFlowChart({ report }: { report: ReportFigures }) {
  const view = cashFlowView(report);
  return <ChartCard title="Cash inflows and outflows" description="Posted cash movement by activity. Outflows extend left of zero."
    table={<><thead><tr className="border-b"><th className="py-1">Activity</th><th className="py-1 text-right">Inflows</th><th className="py-1 text-right">Outflows</th><th className="py-1 text-right">Net</th></tr></thead>
      <tbody>{view.sections.map((section) => <tr key={section.key} className="border-b"><td className="py-1">{section.label}</td>
        <td className="py-1 text-right">{money(section.inflowsCents)}</td><td className="py-1 text-right">{money(section.outflowsCents)}</td><td className="py-1 text-right">{money(section.netCents)}</td></tr>)}
        <tr><td className="py-1 font-medium">Net cash change</td><td /><td /><td className="py-1 text-right font-medium">{money(view.changeCents)}</td></tr>
      </tbody></>}>
    {!view.hasActivity ? <Empty>No cash movement in this period.</Empty> : <div className="space-y-1">
      {view.sections.map((section) => <div key={section.key} className="grid grid-cols-[minmax(5.5rem,7rem)_minmax(5rem,auto)_minmax(0,1fr)_minmax(5rem,auto)] items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-stone-50">
        <span className="text-stone-700">{section.label}</span>
        <span className="text-right tabular-nums text-stone-700">{section.outflowsCents ? `−${money(section.outflowsCents)}` : "—"}</span>
        <div aria-hidden className="flex items-center">
          <div className="flex h-4 flex-1 justify-end">{section.outflowsCents > 0 && <div className={cn("h-full rounded-l-[4px]", negative)} style={{ width: `${barPercent(section.outflowsCents, view.scaleCents)}%` }} />}</div>
          <div className="h-6 w-px shrink-0 bg-[#c3c2b7]" />
          <div className="flex h-4 flex-1">{section.inflowsCents > 0 && <div className={cn("h-full rounded-r-[4px]", positive)} style={{ width: `${barPercent(section.inflowsCents, view.scaleCents)}%` }} />}</div>
        </div>
        <span className="tabular-nums text-stone-700">{section.inflowsCents ? `+${money(section.inflowsCents)}` : "—"}</span>
      </div>)}
      <p className="flex flex-wrap gap-4 pt-1 text-xs text-stone-600">
        <span className="inline-flex items-center gap-1.5"><Swatch className={positive} />Inflows</span>
        <span className="inline-flex items-center gap-1.5"><Swatch className={negative} />Outflows</span>
      </p>
    </div>}
    <dl className="grid grid-cols-3 gap-2 border-t pt-3 text-sm">
      <div><dt className="text-stone-600">Beginning cash</dt><dd className="font-semibold">{money(view.beginningCents)}</dd></div>
      <div><dt className="text-stone-600">Net change</dt><dd className={cn("font-semibold", view.changeCents < 0 && "text-red-700")}>{view.changeCents > 0 ? "+" : ""}{money(view.changeCents)}{view.changeCents < 0 && <span className="sr-only"> (decrease)</span>}</dd></div>
      <div><dt className="text-stone-600">Ending cash</dt><dd className="font-semibold">{money(view.endingCents)}</dd></div>
    </dl>
  </ChartCard>;
}
