# Deployment

## Vercel Services

Import the GitHub repository as one Vercel project with the repository root as the Root Directory. The root `vercel.json` declares all three HTTP services. Keep the shared pnpm workspace available to their builds. See [Vercel Services](https://vercel.com/docs/services).

The NestJS build command stages a hoisted install for the API using the workspace lockfile. This lets Vercel package regular dependency directories while the frontends use the shared workspace install. The command generates Prisma and runs the type checker before Vercel bundles `apps/api/src/main.ts`. The service's `outputDirectory` is `.` so Vercel uses the source entry point.

| Service | Public paths |
| --- | --- |
| `storefront` | `/` and all paths outside the admin and API rules |
| `admin` | `/admin` and `/admin/*`, including the sign-in page. Admin actions require the existing owner or staff permissions. |
| `api` | `/api/v1/*`, including `/api/v1/health` and the provider webhooks |

Configure Node.js 22 or 24 and set `ENABLE_EXPERIMENTAL_COREPACK=1` in the Vercel project to use the pinned pnpm 11.25.0 version. Set the API's database URL, distinct JWT secrets, and provider settings in the project environment. Set both `NEXT_PUBLIC_SITE_URL` and `ADMIN_URL` to the HTTPS origin of the project's default `vercel.app` hostname. The storefront and admin share session cookies on this hostname. Set both variables to the preview domain for preview login and checkout testing. Leave `API_SERVICE_URL` unset. Vercel injects it into both Next.js services at runtime. Leave `API_INTERNAL_URL`, `NEXT_PUBLIC_API_URL` and `PORT` unset on Vercel.

Apply migrations as a release step against the target database with `pnpm db:migrate`. Seed the owner account once using the target environment. After deploying, check `/api/v1/health` and test storefront and admin login through the same public domain. Set the Razorpay and Shiprocket callback URLs to that HTTPS domain with the paths `/api/v1/webhooks/razorpay` and `/api/v1/webhooks/shiprocket`.

## Local verification

Complete the [local setup](../README.md#run-locally) through `pnpm db:seed`, then set `NEXT_PUBLIC_SITE_URL` and `ADMIN_URL` to `http://localhost:3100` in your development environment. Leave `PORT` unset so Vercel can allocate service ports. Run from the repo root with a current Vercel CLI.

```powershell
vercel dev --local --listen 3100
```

Open `http://localhost:3100/` and `http://localhost:3100/admin`. Check `/api/v1/health`, `/api/shop/health`, and `/admin/api/shop/health` on that origin. Use `pnpm dev` with the original `.env.example` origins for standalone development.

## Background worker

Run the BullMQ worker as a long-lived Node process on separate compute. Build with `pnpm --filter @nani/api build` and start with `pnpm --filter @nani/api worker`. Give it the same database and Redis connectivity and its runtime configuration through the host's secret store. Set `NEXT_PUBLIC_SITE_URL` to the storefront origin for links in queued email.

Before opening the shop, publish `privacy-policy`, `terms`, `shipping-policy` and `refund-policy` under Pages using owner-approved text. Configure business details, currency, applicable GST rates per pack, GSTIN/FSSAI where applicable, dispatch settings and payment methods. Verify the sample invoices with your accountant before using them as GST invoices. Provision backups and set alerts for API errors, worker failures and payment discrepancies. Live deployment and provider acceptance testing require the corresponding accounts.
