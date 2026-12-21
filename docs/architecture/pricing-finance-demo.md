# Pricing and Financial Management demo

These provisional decisions are for the client review. The proposed catalog is editable in the isolated demo and published as immutable versions.

## Who owns what

- Stemworks app owners publish rates, manage block availability and enter manual negotiated quotes. The app-owner role alone carries no access to a customer's books.
- Customer account owners manage the account subscription, the pricing configuration of its ventures, and finance grants. The existing venture owner login anchors the demo account; additional configured ventures are distinct billing workspaces inside that account and do not provision new production desks. Existing venture managers and employees continue to use the existing desk permissions.
- Finance administrators can create, post, approve, reverse and close periods. Finance staff can prepare and submit; finance viewers have read and export access only. Regular employees have no finance grant by default. Financial Management is an entitlement in addition to these permissions. Expired subscribers retain authorized historical read and export access.
- One legal entity per finance-enabled demo account. It owns its own ledger and subledgers via explicit entity identifiers. Sharing the price or including multiple operating ventures does not grant cross-account access or merge books.

## Commercial rules

- One consolidated subscription. The largest active venture determines the account tier. Venture tiers are independently calculated at 0, 10, 50 and 250 employees; logins are unlimited. Industry and operating model recommend blocks without an industry surcharge.
- Creation order, then stable identifier, determines the discount position. The bands are 0%, 10%, 15%, 20%, 25% and negotiated at positions 1, 2, 3–5, 6–10, 11–25 and 26+. Only venture bases are eligible for these discounts. The first operational location per venture is included; additional ones use the venture's size rate.
- At default rates, Products only is $84.00/month and Service and product is $114.00/month for one venture with both sets of tools. Two mixed ventures is $162.50/month. Separate service and product ventures is the $127.50/month example with separate Consulting and Retail ventures. The examples add no unlisted locations. Annual billing applies 15% to eligible recurring charges; expenses such as implementation, processing and overages are separate. Calculations use integer cents, with half-up rounding at the discount or charge boundary.
- Financial Management is shared at the largest **participating** venture's tier. Other blocks are scoped to each venture unless explicitly marked shareable. Basic contacts, standard dashboards, ordinary sales/expense records, access management and core platform connectivity are included. Advanced customer management, analytics, workforce scheduling and the accounting engine are separate paid blocks. Specialized external integrations can be quoted separately.
- New ventures, added blocks and upgrades take effect immediately. Removals, downgrades, interval changes and cancellation take effect at renewal. Proration uses the remaining UTC calendar days divided by the current period's UTC calendar days. Catalog versions are held until renewal. The demo has an account-local **Simulate next renewal** control.
- Enterprise and negotiated configurations need a manual quote; saved negotiated quotes are demo records and do not activate a subscription. Live subscriptions, payment collection, metered charges, and specialty industry blocks are deferred.

## Financial rules

- USD integer cents, posted balanced journals and financial statements scoped to the legal entity. Cash is the default reporting basis; accrual derives from the same ledger. Payments reduce AR when applied to invoices, including partial payments. Approved refunds link to the original payment and reduce sales without reopening the invoice.
- A common payment reference identifies a payment across operational event types and simulated import. An import matches the existing payment instead of creating new money movement. Posted records are immutable and corrected with linked reversals. Financial changes and period controls are audited.
- Opening balances use a selected opening date. Outstanding opening invoices represent AR exactly once: the opening entry excludes separately imported invoice receivables.
- No live bank connections, payroll, tax estimates, or access to real accounting data in this demo.

## Run locally

`npm run dev` serves the regular app at `http://localhost:43123`. Pricing and Financial Management use the app's `DATABASE_URL` in a separate Postgres schema. With a local database, the dev command applies the pricing and finance migrations before starting. With a hosted database, local startup leaves migration to the hosted build and requires email sign-in for pricing and finance.

### Isolated demo

The local demo uses a separate Prisma schema and local Postgres database named `stemworks_pricing_demo`. The setup command installs database guards for balanced posting and append-only journal, audit, and catalog history. The demo commands use a second database, `stemworks_pricing_demo_shell`, for the existing desks. For the hosted app, see [Vercel verification](vercel.md#verify-pricing-and-financial-management).

From `apps/web`, set `STEMWORKS_DEMO_DATABASE_URL` to the isolated database URL (for example, `postgresql://postgres@127.0.0.1:55439/stemworks_pricing_demo`). Use a local Postgres user that can create the two demo databases, or create those empty databases first. Then run:

```text
npm run demo:setup
npm run demo:dev
```

`npm run demo:dev` listens on `http://localhost:43124`, keeps staff email sign-in available when Supabase is configured, enables the local demo personas, and disables live Stripe keys for that process. Sign in with a configured app-owner email or use the local demo options:

1. **Stemworks app owner**: sign in at `/login`. Open **Pricing calculator** beside the **Every venture** account controls or above the account card in a desk sidebar. At `/platform/pricing`, load the three sample configurations, edit/publish rates or availability, and record a manual quote. In **Version history**, preview an older version or restore it as a new publication. New quotes use the restored rules; already active subscriptions retain their catalog until renewal.
2. **Venture Owner**: choose a desk at `/login`, then select **Owner**. Open **Subscription & pricing** at `/account/pricing`. Choose **Monthly** or **Annual** in the itemized quote; **Print breakdown** prints only the selected quote. Load a configuration that includes Financial Management, select **Review subscription**, then **Activate demo subscription**. Increase a location count and select **Review changes** to see proration. Switch the billing interval, review and schedule it, then use **Simulate next renewal** under **Manage subscription** to apply the change.
3. **Financial Management**: open `/account/finance` and select **Grant myself finance administrator** for the demo account. Before posting activity, optionally use **Settings → Opening balances** (amounts in cents). In **Transactions**, amounts are entered in dollars and stored as integer cents: create an invoice for `100.00`, record a `25.00` partial payment and `75.00` final payment, then refund part of an original receipt. The **Transactions** records table lists each posted invoice, bill, payment, expense and refund as its own row, with search, type and status filters, and date or amount sorting. To verify deduplication, submit **Invoice paid (same payment)** with the same payment reference, date, amount, and invoice but a different event identifier. Use **Overview** to compare January invoice recognition with February cash collection. Use **Journal** to post/reverse a manual entry or download the posted ledger CSV. In **Bank**, import a row referencing a payment and confirm the proposed match. Journal debit/credit, bank import and statement ending balance amounts are still entered in cents (for example, `2500` for $25.00). In **Settings** change accounting periods or grant `demo:employee` the staff or viewer role; test that role by signing in to the **same** venture as Employee and opening `/account/finance`.

Run calculator tests with `node --import tsx --test lib/demo/pricing.test.ts`. For database integration tests, point `STEMWORKS_DEMO_DATABASE_URL` at a separate schema in the isolated demo database (for example `?schema=integration_finance`), run `npm run demo:setup`, set `STEMWORKS_DEMO_TEST=true`, and run `node --import tsx --test lib/demo/finance.integration.test.ts lib/demo/catalog-history.integration.test.ts`.

## Demo limits

- Only Financial Management unlocks a new application surface in this demo. Other configured blocks are included in quote and entitlement calculations, but existing operational desks are not retroactively paywalled and creating a billable venture does not generate a new legacy desk.
- The source-event adapters are simulated. The initial ledger handles invoice and bill items, receipt/expense events, sales refunds, paid/unpaid reporting, and manually posted journals. The single simulated operating account supports same-amount payment matching, pending-to-posted imports, and statement reconciliation. There is no multicurrency, live payment settlement, automatic classification of unmatched bank transactions, automatic inventory costing, or expense/tax/discount allocation across invoice lines. Use a manual journal for other demo balancing scenarios; operational journals are corrected through their business workflow rather than edited or reversed in the general journal UI.
- Reports cover the posted trial data, standard statements, net/gross margins and transaction drill-down. Payroll, tax estimates, forecasting, budgets, automated financial alerts, and configurable production accounting/posting rules are outside the demo. Fiscal/time-zone settings are saved for future use; the demo uses explicit calendar date filters and monthly period controls. Until business time-zone support is integrated, the Transactions records table marks an invoice or bill **Overdue** by comparing its due date with the browser's local calendar date.
