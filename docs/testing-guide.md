# Testing

Use a disposable PostgreSQL database. Apply migrations, seed with `SEED_DEMO=true` and set `ENABLE_PAYMENT_SIMULATOR=true`. Keep the test database separate from production. For a local stack, run the storefront, console and API before Playwright. Set its app URLs to match the origins used by the API configuration. Supply the seed's owner credentials to the test process so it can exercise the console.

`pnpm test` runs domain checks. Set `TEST_DATABASE=1` along with database and auth variables for contention, batch eligibility, and repeated signed webhook checks. `pnpm test:e2e` exercises browser retail checkout and admin creation, then drives the remaining integrated workflows through Playwright's REST client.

Provider tests in this repo exercise integration boundaries without calling real accounts. With test accounts, run Razorpay capture and refunds, Shiprocket booking and webhook callbacks, Cloudinary uploads and ZeptoMail email delivery before launch.
