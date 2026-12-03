# Nani’s Nuskha

Traditional Indian snack storefront and owner console, backed by a NestJS API and PostgreSQL. The storefront, owner console, and API deploy together as a Vercel Services project. The background worker runs separately.

## Run locally

Requirements are Node.js 22.13 or later, pnpm 11.25, PostgreSQL, and Redis for the worker. The Compose file supplies local PostgreSQL and Redis. If you already have services available, skip Compose and use their endpoints in `.env`.

```powershell
Copy-Item .env.example .env
# Edit .env before continuing.
docker compose up -d postgres redis
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

After copying the example, set `POSTGRES_PASSWORD` and put the same password in `DATABASE_URL` before starting Compose. Also set two independent JWT secrets of at least 32 characters and the owner’s email and password. Set `SEED_DEMO=true` on a fresh development database to seed sample packs, stock, the `DEMO10` coupon and COD. Set `ENABLE_PAYMENT_SIMULATOR=true` for local online payment tests. Demo products and imagery illustrate the site. Supply approved product photos, ingredient and allergen information, verified product facts, and business policies before accepting live orders.

Open the storefront at [localhost:3000](http://localhost:3000), the owner console at [localhost:3001/admin](http://localhost:3001/admin), and development Swagger at [localhost:4000/api/docs](http://localhost:4000/api/docs). Sign in to the owner console with the account created by the seed. Run the worker in a separate terminal after building.

```powershell
pnpm --filter @nani/api build
pnpm --filter @nani/api worker
```

In development, the worker performs payment reservation expiry and sends queued mail when both Redis and ZeptoMail are configured. For a production deployment use the [deployment guide](docs/deployment-guide.md).

## Verification

```powershell
pnpm db:generate
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Run Playwright only against a seeded test environment. Its tests create records. Set `TEST_DATABASE=1` and pass isolated database and auth environment variables to enable the PostgreSQL integration test. See the [testing guide](docs/testing-guide.md).

## Documentation

- [Architecture](docs/architecture.md), [database](docs/database-design.md), [API](docs/api-documentation.md), and [authentication](docs/authentication.md)
- [Payment](docs/payment-integration.md), [shipping](docs/shipping-integration.md), [manufacturing](docs/manufacturing-workflow.md), [inventory](docs/inventory-workflow.md), and [wholesale](docs/wholesale-workflow.md)
- [Owner guide](docs/admin-guide.md), [deployment](docs/deployment-guide.md), [environment variables](docs/environment-variables.md), and [testing](docs/testing-guide.md)
- [Implementation and verification progress](PROJECT_PROGRESS.md)
