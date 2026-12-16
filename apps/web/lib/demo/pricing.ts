/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { z } from "zod";

export const financialBlock = "financial-management";
export const sizeLabels = ["Micro", "Small", "Mid-market", "Enterprise"] as const;
export const industries = [
  "Agriculture, Extraction & Utilities", "Manufacturing & Physical Goods",
  "Construction & Real Estate", "Transportation & Logistics", "Technology, Software & Media",
  "Finance & Insurance", "Professional & Business Services",
  "Hospitality, Food & Consumer Experiences", "Private Healthcare & Wellness",
  "Franchises & Subscription Models",
] as const;

const cents = z.number().int().min(0).max(10_000_000);
const percentage = z.number().int().min(0).max(10_000);
const rates = z.tuple([cents, cents, cents, cents]);
const key = z.string().regex(/^[a-z0-9-]{1,64}$/);

export const catalogSchema = z.object({
  account: rates,
  venture: rates,
  location: rates,
  includedLocations: z.number().int().min(0).max(100),
  thresholds: z.tuple([z.literal(0), z.number().int().positive(), z.number().int().positive(), z.number().int().positive()]),
  annualDiscount: percentage,
  discounts: z.array(z.object({ first: z.number().int().positive(), basisPoints: percentage })).min(1).max(25),
  negotiatedFrom: z.number().int().min(2).max(50),
  enterpriseManual: z.boolean(),
  blocks: z.array(z.object({
    key, label: z.string().trim().min(1).max(80), rates, shareable: z.boolean(), available: z.boolean(),
  })).max(30),
  recommendations: z.array(z.object({
    industry: z.enum(industries), operatingType: z.string().trim().min(1).max(80), blocks: z.array(key).max(30),
  })).max(100),
}).refine((catalog) =>
  catalog.thresholds.every((min, index, all) => index === 0 || min > all[index - 1]) &&
  catalog.discounts[0].first === 1 && catalog.discounts[0].basisPoints === 0 &&
  catalog.discounts.every((band, index, all) => index === 0 || band.first > all[index - 1].first) &&
  new Set(catalog.blocks.map((block) => block.key)).size === catalog.blocks.length &&
  catalog.recommendations.every((item) => item.blocks.every((id) => catalog.blocks.some((block) => block.key === id))),
{ message: "Use ascending tiers and discounts, unique block identifiers, and valid recommendation references." });

export type Catalog = z.infer<typeof catalogSchema>;
const dollars = (micro: number, small: number, mid: number, enterprise: number): Catalog["account"] =>
  [micro * 100, small * 100, mid * 100, enterprise * 100];

export const demoCatalog: Catalog = {
  account: dollars(19, 49, 149, 499),
  venture: dollars(15, 45, 125, 350),
  location: dollars(10, 25, 75, 200),
  includedLocations: 1,
  thresholds: [0, 10, 50, 250],
  annualDiscount: 1500,
  discounts: [
    { first: 1, basisPoints: 0 }, { first: 2, basisPoints: 1000 }, { first: 3, basisPoints: 1500 },
    { first: 6, basisPoints: 2000 }, { first: 11, basisPoints: 2500 },
  ],
  negotiatedFrom: 26,
  enterpriseManual: true,
  blocks: [
    { key: "catalog", label: "Products & Catalog", rates: dollars(10, 25, 60, 150) },
    { key: "inventory", label: "Inventory & Stock", rates: dollars(10, 30, 75, 175) },
    { key: "purchasing", label: "Purchasing & Suppliers", rates: dollars(5, 20, 50, 125) },
    { key: "production", label: "Production & Manufacturing", rates: dollars(15, 40, 100, 250) },
    { key: "sales", label: "Sales & Orders", rates: dollars(10, 25, 60, 150) },
    { key: "services", label: "Service Delivery", rates: dollars(10, 30, 75, 175) },
    { key: "booking", label: "Appointments & Booking", rates: dollars(10, 25, 60, 150) },
    { key: "projects", label: "Projects & Work Orders", rates: dollars(10, 30, 75, 175) },
    { key: "customers", label: "Customer Management", rates: dollars(10, 25, 60, 150) },
    { key: "workforce", label: "Workforce & Scheduling", rates: dollars(10, 30, 75, 175) },
    { key: financialBlock, label: "Financial Management", rates: dollars(15, 40, 100, 250) },
    { key: "analytics", label: "Analytics & Reporting", rates: dollars(10, 25, 75, 200) },
  ].map((block) => ({ ...block, shareable: block.key === financialBlock, available: true })),
  recommendations: [
    { industry: industries[0], operatingType: "Field operations", blocks: ["inventory", "purchasing", "projects", financialBlock] },
    { industry: industries[1], operatingType: "Handmade / artisan products", blocks: ["catalog", "inventory", "purchasing", "sales", financialBlock] },
    { industry: industries[1], operatingType: "Manufacturer", blocks: ["catalog", "inventory", "purchasing", "production", "sales", financialBlock] },
    { industry: industries[1], operatingType: "Retail or ecommerce", blocks: ["catalog", "inventory", "sales", financialBlock] },
    { industry: industries[2], operatingType: "Contractor or property operator", blocks: ["projects", "services", financialBlock] },
    { industry: industries[3], operatingType: "Logistics operator", blocks: ["projects", "services", "workforce", financialBlock] },
    { industry: industries[4], operatingType: "Software or media", blocks: ["sales", "projects", "customers", financialBlock] },
    { industry: industries[5], operatingType: "Financial or insurance services", blocks: ["customers", "services", financialBlock] },
    { industry: industries[6], operatingType: "Consulting", blocks: ["services", "booking", "customers", financialBlock] },
    { industry: industries[6], operatingType: "Agency or contractor", blocks: ["services", "projects", "customers", financialBlock] },
    { industry: industries[7], operatingType: "Hospitality or venue", blocks: ["booking", "sales", "workforce", financialBlock] },
    { industry: industries[8], operatingType: "Wellness services", blocks: ["services", "booking", "customers", financialBlock] },
    { industry: industries[9], operatingType: "Franchise or membership", blocks: ["customers", "sales", "analytics", financialBlock] },
  ],
};

export const ventureInput = z.object({
  id: key,
  name: z.string().trim().min(1).max(80),
  industry: z.enum(industries),
  operatingType: z.string().trim().max(80),
  employees: z.number().int().min(0).max(1_000_000),
  locations: z.number().int().min(0).max(100),
  blocks: z.array(key).max(30).transform((ids) => Array.from(new Set(ids))),
});
export const ventureList = z.array(ventureInput).min(1).max(50)
  .refine((ventures) => new Set(ventures.map((venture) => venture.id)).size === ventures.length, "Venture identifiers must be unique.");
export const intervalSchema = z.enum(["monthly", "annual"]);
export type Interval = z.infer<typeof intervalSchema>;
export type VentureInput = z.infer<typeof ventureInput>;
export type PricedVenture = VentureInput & { createdAt: string };
export type QuoteLine = {
  label: string; monthlyCents: number; ventureIds: string[]; discountCents?: number;
};

export function multiplyAndRound(amount: number, numerator: number, denominator: number) {
  const product = BigInt(amount) * BigInt(numerator);
  const divisor = BigInt(denominator);
  const negative = product < BigInt(0);
  const twice = BigInt(2);
  const rounded = ((negative ? -product : product) * twice + divisor) / (twice * divisor);
  return Number(negative ? -rounded : rounded);
}

export function ventureSize(employeeCount: number, catalog: Catalog) {
  return catalog.thresholds.reduce((tier, threshold, index) => employeeCount >= threshold ? index : tier, 0);
}

export function calculateQuote(catalog: Catalog, ventures: PricedVenture[]) {
  const ordered = [...ventures].sort((left, right) =>
    left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
  const size = Math.max(0, ...ordered.map((venture) => ventureSize(venture.employees, catalog)));
  const lines: QuoteLine[] = ordered.length ? [{
    label: `${sizeLabels[size]} account infrastructure`, monthlyCents: catalog.account[size], ventureIds: [],
  }] : [];
  const shared = new Map<string, { tier: number; ids: string[] }>();
  ordered.forEach((venture, index) => {
    const tier = ventureSize(venture.employees, catalog);
    const discount = catalog.discounts.reduce((applied, band) => band.first <= index + 1 ? band.basisPoints : applied, 0);
    const base = catalog.venture[tier];
    const discountCents = multiplyAndRound(base, discount, 10_000);
    lines.push({ label: `${venture.name} · ${sizeLabels[tier]} venture`, monthlyCents: base - discountCents, discountCents, ventureIds: [venture.id] });
    const extras = Math.max(0, venture.locations - catalog.includedLocations);
    if (extras) lines.push({ label: `${venture.name} · ${extras} additional location(s)`, monthlyCents: extras * catalog.location[tier], ventureIds: [venture.id] });
    for (const block of catalog.blocks) {
      if (!block.available || !venture.blocks.includes(block.key)) continue;
      if (!block.shareable) {
        lines.push({ label: `${venture.name} · ${block.label}`, monthlyCents: block.rates[tier], ventureIds: [venture.id] });
        continue;
      }
      const participants = shared.get(block.key) ?? { tier, ids: [] };
      participants.tier = Math.max(tier, participants.tier);
      participants.ids.push(venture.id);
      shared.set(block.key, participants);
    }
  });
  for (const block of catalog.blocks) {
    const participants = shared.get(block.key);
    if (participants) lines.push({
      label: `${block.label} · shared (${participants.ids.length} venture(s))`,
      monthlyCents: block.rates[participants.tier],
      ventureIds: participants.ids,
    });
  }
  const monthlyCents = lines.reduce((sum, line) => sum + line.monthlyCents, 0);
  const annualCents = multiplyAndRound(monthlyCents * 12, 10_000 - catalog.annualDiscount, 10_000);
  return {
    lines, monthlyCents, annualCents, annualSavingsCents: monthlyCents * 12 - annualCents,
    annualMonthlyEquivalentCents: multiplyAndRound(annualCents, 1, 12),
    manualQuote: ordered.length >= catalog.negotiatedFrom || (size === 3 && catalog.enterpriseManual),
  };
}

export function hasBlock(catalog: Catalog, ventures: PricedVenture[], blockId: string, ventureId?: string) {
  return catalog.blocks.some((block) => block.available && block.key === blockId) &&
    ventures.some((venture) => (!ventureId || venture.id === ventureId) && venture.blocks.includes(blockId));
}

const productBlocks = ["catalog", "inventory", "purchasing", "sales"];
const serviceBlocks = ["services", "booking", "customers"];

export const pricingExamples: { label: string; ventures: VentureInput[]; expectedCents: number }[] = [
  { label: "1 · Products only", ventures: [example("candle", "Candle company", 1, [...productBlocks, financialBlock])], expectedCents: 8400 },
  { label: "2 · Service and product", ventures: [
    example("mixed-business", "Service and product business", 6, [...productBlocks, ...serviceBlocks, financialBlock]),
  ], expectedCents: 11400 },
  { label: "3 · Two mixed ventures", ventures: ["studio-a", "studio-b"].map((id, index) =>
    example(id, `Studio ${index + 1}`, 1, ["catalog", "inventory", "sales", "services", "booking", financialBlock])), expectedCents: 16250 },
  { label: "4 · Separate service and product ventures", ventures: [
    example("consulting", "Consulting", 6, [...serviceBlocks, financialBlock]),
    example("retail", "Retail", 1, [...productBlocks, financialBlock]),
  ], expectedCents: 12750 },
];

function example(id: string, name: string, industry: number, blocks: string[]): VentureInput {
  return { id, name, industry: industries[industry], operatingType: "", employees: 3, locations: 1, blocks };
}
