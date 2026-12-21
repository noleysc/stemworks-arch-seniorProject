/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/*
 * Chart-ready views of the existing financial report (lib/demo/financial-reports.ts).
 * The report is the source of truth: these helpers only select and arrange figures it
 * already calculated. They never estimate, project or fill in missing periods, and the
 * report only provides totals for the selected range, so there is no trend data here.
 */

type Flow = { inflowsCents: number; outflowsCents: number };
export type ReportFigures = {
  netRevenueCents: number; cogsCents: number; expensesCents: number; grossProfitCents: number; netIncomeCents: number;
  grossMarginBasisPoints: number | null; netMarginBasisPoints: number | null;
  cashFlow: { operating: Flow; investing: Flow; financing: Flow; beginningCents: number; endingCents: number; changeCents: number };
};

export type Bar = { key: string; label: string; cents: number };

/** Revenue, costs and net income for the period, in the order they flow on an income statement. */
export function profitLossBars(report: ReportFigures) {
  const bars: Bar[] = [
    { key: "revenue", label: "Net revenue", cents: report.netRevenueCents },
    { key: "cogs", label: "Cost of goods sold", cents: report.cogsCents },
    { key: "expenses", label: "Operating expenses", cents: report.expensesCents },
    { key: "netIncome", label: "Net income", cents: report.netIncomeCents },
  ];
  return { bars, scaleCents: largestMagnitude(bars.map((bar) => bar.cents)), hasActivity: bars.some((bar) => bar.cents !== 0) };
}

export function largestMagnitude(values: number[]) {
  return values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
}

/**
 * Bar length as a percentage of one side of a zero-centered axis. Non-zero values get at
 * least 1% so they stay visible; the exact amount is always printed beside the bar.
 */
export function barPercent(cents: number, scaleCents: number) {
  if (cents === 0 || scaleCents <= 0) return 0;
  return Math.min(100, Math.max(1, (Math.abs(cents) / scaleCents) * 100));
}

/** `scaleNote` explains a margin drawn at the edge of the -100%..+100% axis, naming the edge it passed. */
export type Margin = {
  key: "gross" | "net"; label: string; basisPoints: number; percentLabel: string; barPercent: number;
  beyondScale: boolean; scaleNote: string | null;
};
export type MarginView =
  | { meaningful: true; margins: Margin[] }
  | { meaningful: false; reason: string };

export function formatBasisPoints(basisPoints: number) {
  return `${(basisPoints / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}

/**
 * Gross and net margin from the report's own basis-point ratios. A margin is only meaningful
 * when net revenue is positive: with zero revenue it is undefined, and with negative revenue
 * (returns exceeding sales) its sign would be inverted.
 */
export function marginView(report: ReportFigures): MarginView {
  if (report.netRevenueCents === 0) return { meaningful: false, reason: "Margins are not available because there is no net revenue in this period." };
  if (report.netRevenueCents < 0) return { meaningful: false, reason: "Margins are not meaningful because returns and discounts exceed sales in this period." };
  const margins: Margin[] = [];
  for (const [key, label, basisPoints] of [
    ["gross", "Gross margin", report.grossMarginBasisPoints], ["net", "Net margin", report.netMarginBasisPoints],
  ] as const) {
    if (basisPoints === null) continue;
    // The axis runs from -100% to +100%; margins past either edge are drawn at that edge and flagged.
    const scaleNote = basisPoints < -10000 ? "Below \u2212100% scale" : basisPoints > 10000 ? "Above +100% scale" : null;
    margins.push({ key, label, basisPoints, percentLabel: formatBasisPoints(basisPoints),
      barPercent: barPercent(basisPoints, 10000), beyondScale: scaleNote !== null, scaleNote });
  }
  return margins.length ? { meaningful: true, margins } : { meaningful: false, reason: "Margins are not available for this period." };
}

export type Segment = { key: string; label: string; cents: number; shareBasisPoints: number };

/**
 * Where each dollar of net revenue went: cost of goods sold, operating expenses and net income.
 * Shown only when it is a true part-to-whole split - positive revenue and no negative part -
 * so a loss is never drawn as a share of revenue. Returns null otherwise.
 */
export function revenueBreakdown(report: ReportFigures): Segment[] | null {
  const parts = [
    { key: "cogs", label: "Cost of goods sold", cents: report.cogsCents },
    { key: "expenses", label: "Operating expenses", cents: report.expensesCents },
    { key: "netIncome", label: "Net income", cents: report.netIncomeCents },
  ];
  const total = parts.reduce((sum, part) => sum + part.cents, 0);
  if (report.netRevenueCents <= 0 || parts.some((part) => part.cents < 0) || total !== report.netRevenueCents) return null;
  return parts.map((part) => ({ ...part, shareBasisPoints: Math.round((part.cents * 10000) / report.netRevenueCents) }));
}

export type CashSection = { key: "operating" | "investing" | "financing"; label: string; inflowsCents: number; outflowsCents: number; netCents: number };

/** Cash inflows and outflows per activity, plus the report's own beginning, ending and change. */
export function cashFlowView(report: ReportFigures) {
  const sections: CashSection[] = (["operating", "investing", "financing"] as const).map((key) => {
    const { inflowsCents, outflowsCents } = report.cashFlow[key];
    return { key, label: `${key[0].toUpperCase()}${key.slice(1)}`, inflowsCents, outflowsCents, netCents: inflowsCents - outflowsCents };
  });
  const inflowsCents = sections.reduce((sum, section) => sum + section.inflowsCents, 0);
  const outflowsCents = sections.reduce((sum, section) => sum + section.outflowsCents, 0);
  return {
    sections, inflowsCents, outflowsCents,
    beginningCents: report.cashFlow.beginningCents, endingCents: report.cashFlow.endingCents, changeCents: report.cashFlow.changeCents,
    scaleCents: largestMagnitude(sections.flatMap((section) => [section.inflowsCents, section.outflowsCents])),
    hasActivity: sections.some((section) => section.inflowsCents !== 0 || section.outflowsCents !== 0),
  };
}
