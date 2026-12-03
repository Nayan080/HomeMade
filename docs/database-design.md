# Database design

The Prisma schema covers identities, roles, sessions, catalog, checkout, payments, refunds, shipment events, invoices, procurement, material lots, production, quality, finished inventory, wholesale, CMS and notifications. Apply committed SQL with `pnpm db:migrate`. The initial migration creates the schema. The second adds arithmetic and inventory constraints. The third adds persisted wholesale baskets, provider payment attempts and order-prefix snapshots.

Order items snapshot names, SKUs, pack labels, prices, tax rates and HSN. Orders snapshot both addresses, shipping, totals, discounts, payment method and currency. The invoice records seller settings when issued. Receipts, production usage, inventory movements and order item allocations preserve the trace from supplier lots through finished batches to sold units.

Checkout calculates prices and reserves stock in one serializable transaction. Allocations decrement sellable inventory and append a stock movement. Cancellation releases reservations once. Only approved, unexpired batches in active warehouses are eligible. Prisma `Decimal` represents money. GST amounts are extracted from tax-inclusive pack prices after discount. Shipping remains a separate flat charge under the current model.

Use a clean database or take a backup before introducing migrations to an existing environment. Never use `db push` for production.
