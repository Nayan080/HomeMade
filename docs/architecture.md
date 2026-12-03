# Architecture

The pnpm workspace has Next.js App Router applications in `apps/storefront` and `apps/admin`. Each uses a same-origin rewrite from `/api/shop/*` to the NestJS service. Public catalog and CMS pages fetch directly from the service when rendered. TanStack Query manages authenticated browser reads and refreshes. Tailwind and local CSS provide the design systems, Radix handles the storefront mobile drawer, and React Hook Form powers the public forms.

The API separates identity, commerce, payments, fulfillment, wholesale, manufacturing, owner access and administration by domain. Controllers validate input through Zod and delegate transactional operations to services. Swagger exposes the HTTP routes in development.

PostgreSQL is the system of record. Prisma manages relations and transactions. The BullMQ worker polls the notification outbox and expires unpaid orders. Keep web, API, database and worker credentials scoped to their deployments.

The generated hero image is stored as `apps/storefront/public/heritage-snacks.webp`. The built-in image tool generated an editorial photograph of aloo papad on a cream ceramic dish, potato chips in a brass bowl, terracotta, cumin and chillies in warm natural light, with no text or packaging. The primary hero captions it as serving inspiration.
