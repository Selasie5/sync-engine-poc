# POS Mapping

How each part of a POS should sync. Fill this in as you go; the "Policy" column is a starting hypothesis, not a decision. Confirm each one with a test in `apps/pos-demo` and, where it matters, an ADR.

## Entities

| Entity | Who writes it | Synced to | Conflict policy (hypothesis) | Stage |
|---|---|---|---|---|
| Product catalog | Back office | Every terminal in the tenant | Server wins; terminals read-only | 5, 7 |
| Price | Back office | Every terminal in the tenant | Server wins; sale records the price *at time of sale* | 5 |
| Stock level | Sales on any terminal, receiving | Terminals in that store | Not LWW. Sales are decrement *operations*; server enforces the oversell policy | 5 |
| Cart (open) | One terminal | That terminal only (maybe not synced) | Single writer, no conflict | 2, 7 |
| Sale (completed) | One terminal | Server, then managers | Append-only and immutable; never conflicts, only dedupes | 2, 6 |
| Payment | One terminal + payment provider | Server | Idempotent by payment ID; never applied twice | 6 |
| Refund / void | Terminal with manager role | Server | A new record referencing the sale, never an edit of it | 5, 7 |
| Receipt number | One terminal | Server | Per-terminal prefix + local counter, so no coordination needed offline | 2 |
| Shift / cash drawer | One terminal | Server | Single writer per shift | 7 |
| Customer | Any terminal | Tenant | Field-level LWW is probably fine | 5 |
| User / role | Back office | Terminals in that store | Server wins; revocation must remove local data | 7 |

## Scenarios to test

Each of these becomes a scripted scenario in `apps/pos-demo/src/scenarios.ts`.

1. **Last unit, two terminals offline.** Both sell it. What does each cashier see when they reconnect? What does the stock report show?
2. **Terminal dies mid-sale.** Power cut after payment, before the sale syncs. On reboot, the sale must still be there and must sync exactly once.
3. **Lost push response.** Server applies the sale, the response is lost, the terminal retries. Exactly one sale on the server.
4. **Price change while offline.** Back office changes a price; an offline terminal keeps selling at the old price. Which price is correct on the receipt and in revenue reports?
5. **Long outage.** Terminal offline for a full day with 300 sales. Reconnect: how long does it take, and is the UI usable meanwhile?
6. **Revoked cashier.** A cashier is removed while their terminal is offline. What can they still do, and what happens on reconnect?
7. **Clock wrong.** Terminal clock set a day ahead. Are sale order and reports still right?
8. **Old app version.** A terminal on last month's version pushes sales to the current server.
9. **End-of-day rush.** Every terminal in 500 shops syncs within the same 10 minutes.

## Principles worth holding onto

- **Sales are facts, not state.** Record what happened (append-only). Derive totals and stock from facts.
- **Corrections are new records.** Refunds and voids reference the original sale; they never edit it.
- **Never let the network block a sale.** Validation that needs the server happens after the fact, with a clear way to handle exceptions.
- **Money operations are idempotent.** Every payment and refund carries an ID the server dedupes on.
