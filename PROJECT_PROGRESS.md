# Nani’s Nuskha project progress

## Implemented

- pnpm/Turborepo workspace with Next.js storefront and owner console, NestJS domain modules and a Redis/BullMQ worker entry point.
- PostgreSQL/Prisma schema, migrations, owner and role seed, development-only catalog and stock seed.
- Storefront catalog, collections, search, adjustable cart, COD and online checkout, order history, printable invoices, address book, profile, account recovery, verification and tracking.
- Owner overview from database records, catalog/pack management, CMS, coupons, customers, orders, reports, inventory, manufacturing, wholesale, staff and audit.
- Procurement, lot receipts and supplier payments, versioned recipes, FEFO material allocation, quality approval, packaging consumption and batch-level finished inventory.
- Wholesale applications, eligibility and terms, separate persisted quote basket and pricing, offers and conversion to orders.
- Razorpay order creation, signature and amount checks, webhook deduplication, attempt records, reconciliation and full cancelled-order refunds.
- Shiprocket booking, AWB, label and tracking adapter, signed-token webhook, and manual shipment management.
- Cloudinary signed image upload, ZeptoMail notification worker and optional Sentry reporting.

## Files and commands

- Applications live under `apps/`. Database operations are under `apps/api/prisma/`. Browser and API workflow suites are under `e2e/`.
- Core dependencies installed with the bundled pnpm runtime. Prisma client generated from the schema. Migrations and seed were applied to a disposable PostgreSQL cluster bound to loopback.
- Backend checks use the Prisma validation CLI, TypeScript, ESLint and Node's test runner. Frontend checks use TypeScript, ESLint, Next.js production builds and Playwright. Refer to the verification record at the end of this file.

## Remaining launch work

1. Provision production PostgreSQL and Redis, set secrets and origins, and configure the external providers. Run migrations and seed the owner against that database.
2. Inspect launch configuration in the owner console. Publish owner-approved policy pages, replace illustrative imagery where product accuracy is needed, enter actual ingredients and allergens, and review the invoice layout and GST treatment.
3. Run live-provider acceptance tests for a verified Razorpay capture and refund, Shiprocket booking and webhook, Cloudinary upload, ZeptoMail delivery, Redis worker scheduling and deployment.
4. Remaining development gaps include live Shiprocket rate/serviceability at checkout, partial refunds and accounting for returns after dispatch, automated reconciliation for ambiguous shipping bookings, and full GST filing/report semantics. Current reporting uses CSV data and a recorded-revenue overview.

## Resuming work

Use a disposable database for test fixtures. Consult the test and deployment guides before changing the environment or creating provider records. The local QA servers were temporary.

## Verification result

- Applied all three committed migrations and ran the seed against an isolated PostgreSQL database. Repeated the seed to verify that existing owner credentials and demo stock were preserved.
- Ran Prisma schema validation and client generation. Verified 83 documented Swagger paths and an HTTP 200 database health check.
- Verified the frozen pnpm lockfile offline. Workspace `pnpm lint` and `pnpm typecheck` both passed across the API, storefront and owner console. The NestJS API and worker compiled, and both Next.js production builds passed.
- Backend test runner passed eight tests. The database case covered concurrent checkout, exclusion of rejected and expired stock, duplicate signed callbacks, and refund failure/retry with one idempotency key and one queued refund notification.
- Playwright passed four scenarios against the production-mode storefront and owner console over the isolated API. Tests covered shopper registration, login, search, cart quantity, coupons, COD, invoice, owner sign-in and product creation, access restrictions, procurement, inventory adjustment, FEFO consumption, batch approval, persisted wholesale quote cart, quotation conversion, simulator failure/retry, and delivery transitions.
- Inspected the mobile storefront in the browser and corrected hero headline word spacing. Test data, build output, development keys and Playwright artifacts are excluded from source.
- Production provider calls, Redis scheduling against a configured Redis deployment, and external hosting are pending.
