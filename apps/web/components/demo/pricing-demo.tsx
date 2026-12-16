/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { requestJson, requestErrorMessage } from "@/lib/http";
import {
  calculateQuote, catalogSchema, industries, pricingExamples, sizeLabels, ventureSize, type Catalog, type Interval,
  type PricedVenture, type VentureInput,
} from "@/lib/demo/pricing";
import { priceConfiguration, type previewConfiguration } from "@/lib/demo/subscription";
import { CatalogDescription, chargeDescriptions, describeTier } from "./catalog-description";
import { button, Field, input, money, panel, postJson, primary } from "./demo-ui";
import { QuoteBreakdown } from "./quote-breakdown";

type Version = { version: number; rules: Catalog };
type VersionRecord = { version: number; actor: string; createdAt: string | null; restoredFromVersion: number | null };
type CatalogChange = { action: "publish"; rules: Catalog } | { action: "restore"; sourceVersion: number };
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
  history?: VersionRecord[];
};

function initialSelection(view: PricingView) {
  const subscription = view.subscription;
  if (subscription?.status === "active") {
    return subscription.pending.length > 0 ? subscription.pending : subscription.effective;
  }
  return pricingExamples[0].ventures.map((venture) => ({ ...venture, name: view.name ?? venture.name }));
}

function initialInterval(subscription: PricingView["subscription"]): Interval {
  return subscription?.status === "active" ? subscription.pendingInterval ?? subscription.interval : "monthly";
}

function dollarsToCents(value: string) {
  const [dollars, fraction = ""] = value.trim().replace(/^\$/, "").split(".");
  return Number(`${dollars}${fraction.padEnd(2, "0")}`);
}

export function PricingDemo({ platform }: { platform: boolean }) {
  const url = `/api/v1/demo-pricing/${platform ? "platform" : "account"}`;
  const [view, setView] = useState<PricingView>();
  const [draftRules, setRules] = useState<Catalog>();
  const [historyPreview, setHistoryPreview] = useState<Version>();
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
        setInterval(initialInterval(data.subscription));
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
        setInterval(initialInterval(next.subscription));
        const scheduled = next.subscription?.pendingInterval;
        if (action === "renew") setNotice("Demo clock advanced to renewal.");
        else if (action === "apply" && scheduled && scheduled !== next.subscription?.interval) {
          setNotice(`${scheduled === "annual" ? "Annual" : "Monthly"} billing scheduled for ${next.subscription?.periodEnd.slice(0, 10)}.`);
        } else setNotice("Demo subscription updated.");
      }
    });
  }

  async function previewVersion(version: number) {
    if (version === view?.catalog.version) {
      setHistoryPreview(undefined);
      return;
    }
    await run(async () => {
      const { catalog } = await requestJson<{ catalog: Version }>(`${url}?version=${version}`, {}, "Could not load this catalog version.");
      setHistoryPreview(catalog);
    });
  }

  async function updateCatalog(change: CatalogChange) {
    if (!view) return;
    await run(async () => {
      const { catalog, history } = await postJson<{ catalog: Version; history: VersionRecord[] }>(url, { ...change, version: view.catalog.version });
      setView({ ...view, catalog, history });
      setRules(catalog.rules);
      setHistoryPreview(undefined);
      setNotice(change.action === "restore"
        ? `Restored catalog v${change.sourceVersion} as v${catalog.version}.`
        : `Published demo catalog version ${catalog.version}.`);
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
  const rules = historyPreview?.rules ?? draftRules;
  const active = subscription?.status === "active";
  const cancelled = active && subscription.pendingInterval && !subscription.pending.length;
  const renewalDate = active ? subscription.periodEnd.slice(0, 10) : undefined;
  const intervalChanging = active && interval !== subscription.interval;
  const renewalCatalog = intervalChanging ? view?.renewalCatalog : undefined;
  const quoteRules = renewalCatalog?.rules ?? rules;
  const estimate = quoteRules && calculateQuote(quoteRules, priceConfiguration(
    ventures, subscription?.effective ?? [], view?.now ? new Date(view.now) : new Date(),
  ));
  const preview = view?.preview;
  const intervalLabel = interval === "annual" ? "Annual" : "Monthly";
  const billingNote = intervalChanging
    ? `${intervalLabel} billing ${subscription.pendingInterval === interval && !cancelled ? "is scheduled for" : "would start at"} renewal on ${renewalDate}. Current ${subscription.interval} billing stays in effect until then.`
    : undefined;
  const intervalOnly = intervalChanging && preview && !preview.configurationChanged;
  const noChanges = active && preview && !preview.configurationChanged && !intervalChanging && !subscription.pendingInterval;
  const manualReview = preview && (preview.manualQuote || (intervalOnly && preview.renewalQuote.manualQuote));
  const feedback = <><p role="status" className="text-sm text-emerald-800">{notice}</p>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}</>;

  return (
    <div className="space-y-5">
      <PageHeader
        title={platform ? "Pricing calculator" : "Subscription & pricing"}
        eyebrow="Simulated billing · no real charges"
        description={platform ? "Manage platform rates and preview customer configurations." : view?.name}
      />
      {feedback}
      {!view || !rules || !estimate ? (!error && <p>Loading pricing…</p>) : (
        <fieldset disabled={busy} className="min-w-0 space-y-5">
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
          <QuoteBreakdown
            quote={estimate}
            interval={interval}
            version={historyPreview?.version ?? renewalCatalog?.version ?? view.catalog.version}
            historical={Boolean(historyPreview)}
            accountName={view.name}
            billingNote={billingNote}
            onIntervalChange={(next) => { clearPreview(); setInterval(next); }}
          />
          {!platform && <section className={panel}>
            <h2 className="text-lg font-semibold">{active ? "Change your subscription" : "Start a demo subscription"}</h2>
            {active && <div className="space-y-1 text-sm">
              <p><strong>Current billing:</strong> {subscription.interval === "annual" ? "Annual" : "Monthly"} · Renews {renewalDate}</p>
              {cancelled ? <p>Cancellation is scheduled for {renewalDate}.</p> : subscription.pendingInterval && (
                <p>{subscription.pendingInterval === subscription.interval ? "Changes" : `${subscription.pendingInterval === "annual" ? "Annual" : "Monthly"} billing`} scheduled for {renewalDate}.</p>
              )}
            </div>}
            {preview && <div className="space-y-2 rounded-xl border bg-stone-50 p-3 text-sm" aria-live="polite">
              <h3 className="font-semibold">Review {active ? "subscription changes" : `${interval} subscription`}</h3>
              {manualReview ? <p>Request a negotiated quote from the platform owner before proceeding.</p> : <>
                <p><strong>Due today (simulated): {money(preview.dueNowCents)}</strong>
                  {active && preview.dueNowCents > 0 ? ` · Prorated at your current ${preview.interval} rate.` : ""}
                </p>
                {active ? (
                  <p><strong>At renewal on {renewalDate}:</strong> {preview.renewalQuote.manualQuote
                    ? "A negotiated quote is required for the next period."
                    : `${money(interval === "annual" ? preview.renewalQuote.annualCents : preview.renewalQuote.monthlyCents)} per ${interval === "annual" ? "year" : "month"} at currently published rates.`}
                  </p>
                ) : <p>First {interval === "annual" ? "year, paid upfront" : "month of billing"}. No real payment will be collected.</p>}
                {active && preview.pending && !intervalOnly && <p>Removals and downgrades take effect at renewal.{intervalChanging ? ` ${intervalLabel} billing also starts at renewal.` : ""}</p>}
                {cancelled && <p>Confirming these changes replaces your scheduled cancellation.</p>}
                {noChanges && <p>No changes to confirm.</p>}
              </>}
            </div>}
            <div className="flex flex-wrap gap-2">
              {!preview ? <button type="button" className={primary} onClick={() => void subscriptionAction("preview")}>{active ? "Review changes" : "Review subscription"}</button>
                : <>
                  <button type="button" className={primary} disabled={Boolean(manualReview || noChanges)} onClick={() => void subscriptionAction("apply")}>
                    {!active ? "Activate demo subscription" : intervalOnly ? `Schedule ${interval} billing` : "Confirm changes"}
                  </button>
                  <button type="button" className={button} onClick={clearPreview}>Back to quote</button>
                </>}
            </div>
            {(active || view.financeAccess !== "none") && <div className="space-y-2 border-t pt-4">
              <h3 className="text-sm font-semibold">Manage subscription</h3>
              <div className="flex flex-wrap gap-2">
                {active && <>
                  <button type="button" className={button} onClick={() => void subscriptionAction(cancelled ? "resume" : "cancel")}>{cancelled ? "Undo scheduled cancellation" : "Cancel at period end"}</button>
                  <button type="button" className={button} onClick={() => void subscriptionAction("renew")}>Simulate next renewal</button>
                </>}
                {view.financeAccess !== "none" && <Link className={button} href="/account/finance">Open Financial Management</Link>}
              </div>
            </div>}
          </section>}
          {platform && <>
            <CatalogEditor
              key={view.catalog.version}
              rules={rules}
              setRules={setRules}
              updateCatalog={updateCatalog}
              version={view.catalog.version}
              history={view.history ?? []}
              historyPreview={historyPreview}
              previewVersion={previewVersion}
            />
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

function CatalogRateField({ label, cents, onChange, readOnly }: {
  label: string; cents: number; onChange: (cents: number) => void; readOnly: boolean;
}) {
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
        readOnly={readOnly}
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

function CatalogEditor({ rules, setRules, updateCatalog, version, history, historyPreview, previewVersion }: {
  rules: Catalog; setRules: (rules: Catalog) => void; updateCatalog: (change: CatalogChange) => Promise<void>; version: number;
  history: VersionRecord[]; historyPreview: Version | undefined; previewVersion: (version: number) => Promise<void>;
}) {
  const [advanced, setAdvanced] = useState("");
  const [advancedError, setAdvancedError] = useState("");
  const [confirmRestore, setConfirmRestore] = useState<number | null>(null);
  const readOnly = Boolean(historyPreview);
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
    <div className="space-y-2 rounded-xl border p-3">
      <h3 className="font-semibold">Version history</h3>
      <Field label="Preview a catalog version">
        <select className={`${input} max-w-lg`} value={historyPreview?.version ?? version} onChange={(event) => {
          setConfirmRestore(null);
          void previewVersion(Number(event.target.value));
        }}>
          {history.map((item) => <option key={item.version} value={item.version}>
            v{item.version}{item.version === version ? " (live)" : ""} — {item.actor}
            {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString()}` : ""}
            {item.restoredFromVersion !== null ? ` · restored from v${item.restoredFromVersion}` : ""}
          </option>)}
        </select>
      </Field>
      {historyPreview && <div className="space-y-2">
        <p className="text-sm" role="status">Previewing v{historyPreview.version}. Catalog v{version} is still live.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => {
            setConfirmRestore(null);
            void previewVersion(version);
          }}>Back to draft</button>
          {confirmRestore !== historyPreview.version && <button type="button" className={button} onClick={() =>
            setConfirmRestore(historyPreview.version)}>Restore as new version</button>}
        </div>
        {confirmRestore === historyPreview.version && <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm">Publish v{historyPreview.version} as v{version + 1}? New quotes will use the restored rules. Active subscriptions keep their rates until renewal. Any unsaved draft edits will be replaced.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => setConfirmRestore(null)}>Cancel restore</button>
            <button type="button" className={primary} onClick={() =>
              void updateCatalog({ action: "restore", sourceVersion: historyPreview.version })}>Confirm restore</button>
          </div>
        </div>}
      </div>}
    </div>
    <p className="text-sm text-stone-600">
      {readOnly ? "Viewing a published version. " : "Editing a draft. Publish creates a new version; existing subscribed accounts keep their rates through renewal. "}
      All rates are monthly U.S. dollar amounts.
    </p>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr>
            <th scope="col" className="pb-2 pr-3"><CatalogDescription text="The account, venture, location, or feature being priced.">Charge</CatalogDescription></th>
            {sizeLabels.map((size, index) => <th scope="col" key={size} className="whitespace-nowrap px-2 pb-2">
              <CatalogDescription text={describeTier(rules.thresholds, index)}>{size}</CatalogDescription>
            </th>)}
            <th scope="col" className="px-3 pb-2 text-center"><CatalogDescription text="When checked, customers can select this block in this catalog.">Available</CatalogDescription></th>
            <th scope="col" className="px-3 pb-2 text-center"><CatalogDescription text="When checked, participating ventures share one charge at the highest participating tier. Otherwise, each participating venture is charged separately.">Shareable</CatalogDescription></th>
          </tr>
        </thead>
        <tbody>
          {([["account", "Account infrastructure"], ["venture", "Venture base"], ["location", "Additional location"]] as const).map(([key, label]) =>
            <tr key={key}><th scope="row" className="pr-3">
              <CatalogDescription text={key === "location" ? `A monthly charge for each operational location beyond the ${rules.includedLocations} included per venture.` : chargeDescriptions[key]}>{label}</CatalogDescription>
            </th>{rules[key].map((value, index) =>
              <td key={index} className="px-2 py-1">
                <CatalogRateField label={`${label} ${sizeLabels[index]}`} cents={value} readOnly={readOnly} onChange={(cents) =>
                  setRules({ ...rules, [key]: setRate(rules[key], index, cents) })} />
              </td>)}</tr>)}
          {rules.blocks.map((block, position) => {
            const description = Object.hasOwn(chargeDescriptions, block.key) ? chargeDescriptions[block.key] : undefined;
            function edit(change: Partial<typeof block>) {
              setRules({ ...rules, blocks: rules.blocks.map((item, index) => index === position ? { ...item, ...change } : item) });
            }
            return <tr key={block.key}><th scope="row" className="pr-3">
              <CatalogDescription text={description ?? "An optional operational capability for ventures that select it."}>{block.label}</CatalogDescription>
            </th>
              {block.rates.map((value, index) => <td key={index} className="px-2 py-1">
                <CatalogRateField label={`${block.label} ${sizeLabels[index]}`} cents={value} readOnly={readOnly} onChange={(cents) =>
                  edit({ rates: setRate(block.rates, index, cents) })} />
              </td>)}
              <td className="px-3 text-center"><input type="checkbox" aria-label={`${block.label} available`} checked={block.available} disabled={readOnly} onChange={(e) => edit({ available: e.target.checked })} /></td>
              <td className="px-3 text-center"><input type="checkbox" aria-label={`${block.label} shareable`} checked={block.shareable} disabled={readOnly} onChange={(e) => edit({ shareable: e.target.checked })} /></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    {!readOnly && <><details className="text-sm">
      <summary className="cursor-pointer">Advanced catalog rules</summary>
      <form className="mt-2 space-y-2" onSubmit={loadRules}>
        <button type="button" className={button} onClick={() => {
          const { includedLocations, thresholds, annualDiscount, discounts, negotiatedFrom, enterpriseManual, recommendations } = rules;
          setAdvanced(JSON.stringify({
            includedLocations, thresholds, annualDiscount, discounts, negotiatedFrom, enterpriseManual, recommendations,
          }, null, 2));
        }}>Load current advanced rules</button>
        <Field label="Thresholds, included locations, discounts, manual quote rules and recommendations (JSON)"><textarea className={input} rows={8} value={advanced} onChange={(e) => setAdvanced(e.target.value)} /></Field>
        {advancedError && <p role="alert">{advancedError}</p>}
        <button type="submit" className={button}>Apply advanced rules to draft</button>
      </form>
    </details>
    <button className={primary} type="button" onClick={() => void updateCatalog({ action: "publish", rules })}>Publish catalog v{version + 1}</button></>}
  </section>;
}
