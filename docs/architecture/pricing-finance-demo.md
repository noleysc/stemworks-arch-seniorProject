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
- The examples are $84.00, $127.50 and $162.50 monthly using their listed line items. The examples add no unlisted locations. Annual billing applies 15% to eligible recurring charges; expenses such as implementation, processing and overages are separate. Calculations use integer cents, with half-up rounding at the discount or charge boundary.
- Financial Management is shared at the largest **participating** venture's tier. Other blocks are scoped to each venture unless explicitly marked shareable. Basic contacts, standard dashboards, ordinary sales/expense records, access management and core platform connectivity are included. Advanced customer management, analytics, workforce scheduling and the accounting engine are separate paid blocks. Specialized external integrations can be quoted separately.
- New ventures, added blocks and upgrades take effect immediately. Removals, downgrades, interval changes and cancellation take effect at renewal. Proration uses the remaining UTC calendar days divided by the current period's UTC calendar days. Catalog versions are held until renewal. The demo has an account-local **Simulate next renewal** control.
- Enterprise and negotiated configurations need a manual quote; saved negotiated quotes are demo records and do not activate a subscription. Live subscriptions, payment collection, metered charges, and specialty industry blocks are deferred.

## Financial rules

- USD integer cents, posted balanced journals and financial statements scoped to the legal entity. Cash is the default reporting basis; accrual derives from the same ledger. Payments reduce AR when applied to invoices, including partial payments. Approved refunds link to the original payment and reduce sales without reopening the invoice.
- A common payment reference identifies a payment across operational event types and simulated import. An import matches the existing payment instead of creating new money movement. Posted records are immutable and corrected with linked reversals. Financial changes and period controls are audited.
- Opening balances use a selected opening date. Outstanding opening invoices represent AR exactly once: the opening entry excludes separately imported invoice receivables.
- No live bank connections, payroll, tax estimates, or access to real accounting data in this demo.
