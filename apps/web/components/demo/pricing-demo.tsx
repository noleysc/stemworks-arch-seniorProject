/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { requestJson, requestErrorMessage } from "@/lib/http";
import {
  calculateQuote, catalogSchema, industries, pricingExamples, sizeLabels, ventureSize, type Catalog, type Interval,
  type PricedVenture, type VentureInput,
} from "@/lib/demo/pricing";
import { priceConfiguration, type previewConfiguration } from "@/lib/demo/subscription";
import { button, Field, input, money, panel, postJson, primary } from "./demo-ui";

type Version = { version: number; rules: Catalog };
type Estimate = ReturnType<typeof calculateQuote>;
type Preview = ReturnType<typeof previewConfiguration> & { renewalQuote: Estimate };
type Subscription = {
  status: string; interval: Interval; effective: PricedVenture[]; pending: PricedVenture[]; pendingInterval: Interval | null;
  revision: number; periodStart: string; periodEnd: string; catalogVersion: number;
};
type PricingView = {
  catalog: Version; renewalCatalog?: Version; name?: string; now?: string;
  subscription?: Subscription | null; financeAccess?: string; preview?: Preview;
  manualQuotes?: { id: string; accountName: string; amountCents: number; interval: Interval; notes: string }[];
};

function initialSelection(view: PricingView) {
  const subscription = view.subscription;
  if (subscription?.status === "active") {
    return subscription.pending.length > 0 ? subscription.pending : subscription.effective;
  }
  return pricingExamples[0].ventures.map((venture) => ({ ...venture, name: view.name ?? venture.name }));
}

function dollarsToCents(value: string) {
  const [dollars, fraction = ""] = value.trim().replace(/^\$/, "").split(".");
  return Number(`${dollars}${fraction.padEnd(2, "0")}`);
}

export function PricingDemo({ platform }: { platform: boolean }) {
  const url = `/api/v1/demo-pricing/${platform ? "platform" : "account"}`;
  const [view, setView] = useState<PricingView>();
  const [rules, setRules] = useState<Catalog>();
  const [ventures, setVentures] = useState<VentureInput[]>([]);
  const [interval, setInterval] = useState<Interval>("monthly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    requestJson<PricingView>(url, { signal: controller.signal }, "Could not load pricing.")
      .then((data) => {
        setView(data);
        setRules(data.catalog.rules);
        setVentures(initialSelection(data));
        setInterval(data.subscription?.pendingInterval ?? data.subscription?.interval ?? "monthly");
      })
      .catch((cause) => { if (!controller.signal.aborted) setError(requestErrorMessage(cause, "Could not load pricing.")); });
    return () => controller.abort();
  }, [url]);

  function clearPreview() {
    setView((current) => current && { ...current, preview: undefined });
    setNotice("");
  }

  function editVenture(index: number, change: Partial<VentureInput>) {
    clearPreview();
    setVentures((current) => current.map((venture, position) => position === index ? { ...venture, ...change } : venture));
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try { await work(); }
    catch (cause) { setError(requestErrorMessage(cause, "Could not save that change.")); }
    finally { setBusy(false); }
  }

  async function subscriptionAction(action: "preview" | "apply" | "cancel" | "resume" | "renew") {
    if (!view) return;
    await run(async () => {
      const next = await postJson<PricingView>(url, {
        action, ventures, interval, revision: view.subscription?.revision ?? 0, catalogVersion: view.catalog.version,
      });
      setView(next);
      setRules(next.catalog.rules);
      if (action !== "preview") {
        setVentures(initialSelection(next));
        setInterval(next.subscription?.pendingInterval ?? next.subscription?.interval ?? "monthly");
        setNotice(action === "renew" ? "Demo clock advanced to renewal." : "Simulated subscription updated.");
      }
    });
  }

  async function publish(published: Catalog) {
    if (!view) return;
    await run(async () => {
      const { catalog } = await postJson<{ catalog: Version }>(url, { action: "publish", rules: published, version: view.catalog.version });
      setView({ ...view, catalog });
      setRules(catalog.rules);
      setNotice(`Published demo catalog version ${catalog.version}.`);
    });
  }

  async function saveManualQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!view) return;
    await run(async () => {
      const { quote } = await postJson<{ quote: NonNullable<PricingView["manualQuotes"]>[number] }>(url, {
        action: "manualQuote", accountName: form.get("accountName"), amountCents: dollarsToCents(String(form.get("amountDollars"))),
        notes: form.get("notes"), interval: form.get("interval"),
      });
      setView({ ...view, manualQuotes: [quote, ...(view.manualQuotes ?? [])] });
      setNotice("Negotiated quote saved. No subscription was started.");
    });
  }

  const subscription = view?.subscription;
  const active = subscription?.status === "active";
  const cancelled = active && subscription.pendingInterval && !subscription.pending.length;
  const estimate = rules && calculateQuote(rules, priceConfiguration(
    ventures, subscription?.effective ?? [], view?.now ? new Date(view.now) : new Date(),
  ));
  const preview = view?.preview;
  const feedback = <><p role="status" className="text-sm text-emerald-800">{notice}</p>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}</>;

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs uppercase tracking-wider text-stone-500">Isolated demo · no real charges</p>
        <h1 className="font-display text-4xl">{platform ? "Pricing calculator" : "Subscription & pricing"}</h1>
        <p className="text-sm text-stone-600">{platform ? "Manage platform rates and preview customer configurations." : view?.name}</p>
      </header>
      {feedback}
      {!view || !rules || !estimate ? (!error && <p>Loading pricing…</p>) : (
        <fieldset disabled={busy} className="space-y-5">
          <section className={panel}>
            <h2 className="text-lg font-semibold">Venture configuration</h2>
            <p className="text-sm text-stone-600">Unlimited users. Basic contacts, dashboards and access management are included.</p>
            <div className="flex flex-wrap gap-2">
              {pricingExamples.map((example) => <button key={example.label} type="button" className={button} onClick={() => {
                clearPreview();
                setVentures(example.ventures.map((venture) => ({ ...venture })));
              }}>{example.label}</button>)}
              <button type="button" className={button} disabled={ventures.length >= 50} onClick={() => {
                clearPreview();
                setVentures([...ventures, { ...pricingExamples[0].ventures[0], id: crypto.randomUUID(), name: "New venture", blocks: [] }]);
              }}>Add venture</button>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              {ventures.map((venture, index) => {
                const types = rules.recommendations.filter((recommendation) => recommendation.industry === venture.industry);
                const recommended = types.find((item) => item.operatingType === venture.operatingType) ?? types[0];
                return <div key={venture.id} className="space-y-3 rounded-xl border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">Venture {index + 1} · {sizeLabels[ventureSize(venture.employees, rules)]}</span>
                    <button type="button" className={button} disabled={ventures.length < 2} onClick={() => {
                      clearPreview();
                      setVentures(ventures.filter((item) => item.id !== venture.id));
                    }}>Remove</button>
                  </div>
                  <Field label="Venture name"><input className={input} maxLength={80} value={venture.name} onChange={(e) => editVenture(index, { name: e.target.value })} /></Field>
                  <Field label="Industry"><select className={input} value={venture.industry} onChange={(e) => editVenture(index, {
                    industry: e.target.value as VentureInput["industry"], operatingType: "",
                  })}>{industries.map((industry) => <option key={industry}>{industry}</option>)}</select></Field>
                  <Field label="Operating model"><select className={input} value={venture.operatingType} onChange={(e) => editVenture(index, { operatingType: e.target.value })}>
                    <option value="">General</option>{types.map((type) => <option key={type.operatingType}>{type.operatingType}</option>)}
                  </select></Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Employees"><input className={input} type="number" min={0} max={1000000} value={venture.employees} onChange={(e) => editVenture(index, { employees: Math.max(0, Math.trunc(Number(e.target.value))) })} /></Field>
                    <Field label="Operational locations"><input className={input} type="number" min={0} max={100} value={venture.locations} onChange={(e) => editVenture(index, { locations: Math.max(0, Math.trunc(Number(e.target.value))) })} /></Field>
                  </div>
                  {recommended && <button type="button" className={button} onClick={() => editVenture(index, {
                    blocks: Array.from(new Set([...venture.blocks, ...recommended.blocks.filter((key) => rules.blocks.some((block) => block.key === key && block.available))])),
                  })}>Add recommended blocks</button>}
                  <div className="grid gap-1 sm:grid-cols-2">
                    {rules.blocks.filter((block) => block.available).map((block) => <label key={block.key} className="flex items-start gap-2 text-sm">
                      <input className="mt-1" type="checkbox" checked={venture.blocks.includes(block.key)} onChange={(e) => editVenture(index, {
                        blocks: e.target.checked ? [...venture.blocks, block.key] : venture.blocks.filter((selected) => selected !== block.key),
                      })} />
                      {block.label}{block.shareable ? " (shared)" : ""}
                    </label>)}
                  </div>
                </div>;
              })}
            </div>
          </section>
          <section className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Itemized quote · catalog v{view.catalog.version}</h2>
              <button type="button" className={`${button} print:hidden`} onClick={() => window.print()}>Print breakdown</button>
            </div>
            <ul className="divide-y text-sm">
              {estimate.lines.map((line, index) => <li key={index} className="flex justify-between gap-3 py-2">
                <span>{line.label}{line.discountCents ? ` · includes ${money(line.discountCents)} venture discount` : ""}</span>
                <span>{money(line.monthlyCents)}</span>
              </li>)}
            </ul>
            <div className="grid gap-2 sm:grid-cols-2">
              <p><strong>{money(estimate.monthlyCents)}/month</strong> billed monthly</p>
              <p><strong>{money(estimate.annualCents)}/year</strong> paid upfront · {money(estimate.annualMonthlyEquivalentCents)}/mo equivalent · saves {money(estimate.annualSavingsCents)}</p>
            </div>
            {estimate.manualQuote && <p className="text-amber-800">Estimate only. This configuration requires a manually negotiated quote.</p>}
          </section>
          {!platform && <section className={panel}>
            <h2 className="text-lg font-semibold">Simulated subscription</h2>
            {active && <p className="text-sm">Active through {subscription.periodEnd.slice(0, 10)} ({subscription.interval}).
              {cancelled ? " Cancellation is scheduled." : subscription.pendingInterval ? " Changes are queued for renewal." : ""}
            </p>}
            <Field label="Billing interval"><select className={input} value={interval} onChange={(event) => { clearPreview(); setInterval(event.target.value as Interval); }}>
              <option value="monthly">Monthly</option><option value="annual">Annual</option>
            </select></Field>
            {preview && <div className="text-sm" aria-live="polite">
              <p><strong>{money(preview.dueNowCents)} simulated due now.</strong> {active ? "Prorated for the remaining billing period." : "First billing period."}</p>
              <p>Recurring after changes: {money(interval === "annual" ? preview.renewalQuote.annualCents : preview.renewalQuote.monthlyCents)} per {interval === "annual" ? "year" : "month"} at currently published rates.</p>
              {preview.pending && <p>Removals, downgrades and billing interval changes take effect at renewal.</p>}
              {preview.manualQuote && <p>Request a negotiated quote from the platform owner.</p>}
            </div>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} onClick={() => void subscriptionAction("preview")}>Preview subscription change</button>
              <button type="button" className={primary} disabled={!preview || preview.manualQuote} onClick={() => void subscriptionAction("apply")}>{active ? "Apply simulated change" : "Activate simulated subscription"}</button>
              {active && <><button type="button" className={button} onClick={() => void subscriptionAction(cancelled ? "resume" : "cancel")}>{cancelled ? "Keep subscription" : "Cancel at period end"}</button>
                <button type="button" className={button} onClick={() => void subscriptionAction("renew")}>Simulate next renewal</button></>}
              {view.financeAccess !== "none" && <Link className={button} href="/account/finance">Open Financial Management</Link>}
            </div>
          </section>}
          {platform && <>
            <CatalogEditor rules={rules} setRules={setRules} publish={publish} version={view.catalog.version} />
            <section className={panel}>
              <h2 className="text-lg font-semibold">Manual negotiated quotes</h2>
              <form onSubmit={saveManualQuote} className="grid gap-3 sm:grid-cols-2">
                <Field label="Customer account name"><input className={input} name="accountName" maxLength={120} required /></Field>
                <Field label="Negotiated price (USD)">
                  <div className="relative">
                    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-stone-500">$</span>
                    <input
                      className={`${input} pl-5`}
                      name="amountDollars"
                      type="text"
                      inputMode="decimal"
                      pattern={String.raw`\$?([0-9]+(\.[0-9]{0,2})?|\.[0-9]{1,2})`}
                      placeholder="0.00"
                      title="Enter a dollar amount with up to two decimal places."
                      required
                    />
                  </div>
                </Field>
                <Field label="Interval"><select className={input} name="interval"><option value="monthly">Monthly</option><option value="annual">Annual</option></select></Field>
                <Field label="Terms or notes"><input className={input} name="notes" maxLength={1000} required /></Field>
                <button className={primary} type="submit">Save manual quote</button>
              </form>
              {view.manualQuotes?.map((quote) => <p key={quote.id} className="text-sm">{quote.accountName} · {money(quote.amountCents)} {quote.interval} · {quote.notes}</p>)}
            </section>
          </>}
        </fieldset>
      )}
    </div>
  );
}

function CatalogRateField({ label, cents, onChange }: { label: string; cents: number; onChange: (cents: number) => void }) {
  const [draft, setDraft] = useState<string>();
  const digits = String(cents).padStart(3, "0");
  const displayed = `${digits.slice(0, -2)}.${digits.slice(-2)}`;
  return (
    <div className="relative">
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-stone-500">$</span>
      <input
        className={`${input} pl-5`}
        aria-label={label}
        type="text"
        inputMode="decimal"
        value={draft ?? displayed}
        onChange={(event) => {
          const value = event.target.value.trim().replace(/^\$/, "");
          if (!/^\d{0,6}(\.\d{0,2})?$/.test(value)) return;
          setDraft(value);
          if (!/\d/.test(value)) return;
          onChange(dollarsToCents(value));
        }}
        onBlur={() => setDraft(undefined)}
      />
    </div>
  );
}

function CatalogEditor({ rules, setRules, publish, version }: {
  rules: Catalog; setRules: (rules: Catalog) => void; publish: (rules: Catalog) => Promise<void>; version: number;
}) {
  const [advanced, setAdvanced] = useState("");
  const [advancedError, setAdvancedError] = useState("");
  const setRate = (rates: Catalog["account"], index: number, value: number) => {
    const next = [...rates] as Catalog["account"];
    next[index] = value;
    return next;
  };
  function loadRules(event: FormEvent) {
    event.preventDefault();
    try {
      const parsed = JSON.parse(advanced);
      const updated = catalogSchema.safeParse({ ...rules, ...parsed });
      if (!updated.success) {
        setAdvancedError(updated.error.issues[0]?.message ?? "Invalid catalog rules.");
        return;
      }
      setRules(updated.data);
      setAdvancedError("");
    } catch {
      setAdvancedError("Enter valid JSON.");
    }
  }
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Demo catalog administration</h2>
    <p className="text-sm text-stone-600">Editing a draft. Publish creates a new version; existing subscribed accounts keep their rates through renewal. All rates are monthly U.S. dollar amounts.</p>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr>
            <th className="pb-2 pr-3">Charge</th>
            {sizeLabels.map((size) => <th key={size} className="whitespace-nowrap px-2 pb-2">{size}</th>)}
            <th className="px-3 pb-2 text-center">Available</th>
            <th className="px-3 pb-2 text-center">Shareable</th>
          </tr>
        </thead>
        <tbody>
          {([["account", "Account infrastructure"], ["venture", "Venture base"], ["location", "Additional location"]] as const).map(([key, label]) =>
            <tr key={key}><th className="pr-3">{label}</th>{rules[key].map((value, index) =>
              <td key={index} className="px-2 py-1">
                <CatalogRateField label={`${label} ${sizeLabels[index]}`} cents={value} onChange={(cents) =>
                  setRules({ ...rules, [key]: setRate(rules[key], index, cents) })} />
              </td>)}</tr>)}
          {rules.blocks.map((block, position) => {
            function edit(change: Partial<typeof block>) {
              setRules({ ...rules, blocks: rules.blocks.map((item, index) => index === position ? { ...item, ...change } : item) });
            }
            return <tr key={block.key}><th className="pr-3">{block.label}</th>
              {block.rates.map((value, index) => <td key={index} className="px-2 py-1">
                <CatalogRateField label={`${block.label} ${sizeLabels[index]}`} cents={value} onChange={(cents) =>
                  edit({ rates: setRate(block.rates, index, cents) })} />
              </td>)}
              <td className="px-3 text-center"><input type="checkbox" aria-label={`${block.label} available`} checked={block.available} onChange={(e) => edit({ available: e.target.checked })} /></td>
              <td className="px-3 text-center"><input type="checkbox" aria-label={`${block.label} shareable`} checked={block.shareable} onChange={(e) => edit({ shareable: e.target.checked })} /></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    <details className="text-sm">
      <summary className="cursor-pointer">Advanced catalog rules</summary>
      <form className="mt-2 space-y-2" onSubmit={loadRules}>
        <button type="button" className={button} onClick={() => {
          const { account: _account, venture: _venture, location: _location, blocks: _blocks, ...rest } = rules;
          setAdvanced(JSON.stringify(rest, null, 2));
        }}>Load current advanced rules</button>
        <Field label="Thresholds, included locations, discounts, manual quote rules and recommendations (JSON)"><textarea className={input} rows={8} value={advanced} onChange={(e) => setAdvanced(e.target.value)} /></Field>
        {advancedError && <p role="alert">{advancedError}</p>}
        <button type="submit" className={button}>Apply advanced rules to draft</button>
      </form>
    </details>
    <button className={primary} type="button" onClick={() => void publish(rules)}>Publish catalog v{version + 1}</button>
  </section>;
}
