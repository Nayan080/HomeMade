# Environment variables

Use `.env.example` as the local reference. Set deployment secrets through the respective host. The frontend needs only the site URL and its backend routing URL.

| Variable | Use |
| --- | --- |
| NODE_ENV | development, test or production |
| DATABASE_URL | PostgreSQL connection for Prisma |
| POSTGRES_PASSWORD | Local Compose database password. Match the corresponding part of DATABASE_URL. |
| REDIS_URL | Redis connection for BullMQ worker |
| PORT | Nest API port, default 4000 |
| TRUST_PROXY_HOPS | Number of trusted HTTP proxies directly in front of the API. Keep zero for direct access. |
| JWT_ACCESS_SECRET / JWT_REFRESH_SECRET | Distinct JWT signing secrets, minimum 32 characters each |
| OWNER_EMAIL / OWNER_PASSWORD | Owner bootstrap, password at least 12 characters and at most 72 bytes |
| SEED_DEMO | Enables sample catalog, stock and coupon in development or test |
| ENABLE_PAYMENT_SIMULATOR | Enables development payment success/failure controls |
| RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET | Razorpay credentials and raw-body webhook signing secret |
| SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD / SHIPROCKET_WEBHOOK_SECRET / SHIPROCKET_PICKUP_LOCATION | Shiprocket API user, webhook token and warehouse pickup label |
| CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET | Signed product-image upload |
| ZOHO_MAIL_API_KEY / ZOHO_MAIL_FROM / ZOHO_MAIL_URL | ZeptoMail send token, verified sender and regional endpoint |
| NEXT_PUBLIC_SITE_URL / ADMIN_URL | Browser origins and storefront links |
| API_INTERNAL_URL / NEXT_PUBLIC_API_URL | Full API base including /api/v1. The internal URL drives same-origin routing. The public URL can supply server-side catalog fetches if the internal variable is absent. |
| SENTRY_DSN | Optional error reporting |
| TEST_DATABASE / E2E_STOREFRONT / E2E_ADMIN / E2E_API / E2E_BROWSER | Test database opt-in and Playwright app URLs or optional executable path |

Provider credentials are optional as a group. A partially supplied credential group fails startup so feature availability is explicit.
