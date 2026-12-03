# Architecture

The pnpm workspace has Next.js App Router applications in `apps/storefront` and `apps/admin`. Vercel routes `/admin` and its descendants to the owner console, `/api/v1/*` to NestJS, and the remaining paths to the storefront. Browser requests use same-origin Next.js handlers at `/api/shop/*` or `/admin/api/shop/*`. Both handlers and the server-rendered catalog and CMS read the internal API binding at request time. TanStack Query manages authenticated browser reads and refreshes. Tailwind and local CSS provide the design systems, Radix handles the storefront drawers, quick view, and owner record dialogs. React Hook Form powers the public forms.

The API separates identity, commerce, payments, fulfillment, wholesale, manufacturing, owner access and administration by domain. Controllers validate input through Zod and delegate transactional operations to services. Swagger exposes the HTTP routes in development.

PostgreSQL is the system of record. Prisma manages relations and transactions. The BullMQ worker polls the notification outbox and expires unpaid orders. Keep web, API, database and worker credentials scoped to their deployments.

The generated hero image is stored as `apps/storefront/public/heritage-snacks.webp`. The built-in image tool generated an editorial photograph of aloo papad on a cream ceramic dish, potato chips in a brass bowl, terracotta, cumin and chillies in warm natural light, with no text or packaging. The primary hero captions it as serving inspiration.

The storefront uses shared CSS timing, a single intersection observer for section reveals, and a lazily loaded Motion feature bundle for gallery, pack, and cart transitions. Scroll-linked media uses native CSS on compatible desktop browsers with a fine pointer. Touch devices, browsers without scroll-timeline support, and reduced-motion users receive stable imagery. Quick-view product controls load when the dialog opens.

The built-in image tool also generated two illustrative WebP assets in `apps/storefront/public`. The brief for `family-recipes.webp` was a close view of hands laying raw rounds of aloo papad on a woven tray in a warmly lit Indian kitchen. The brief for `golden-potato-chips.webp` was a brass bowl of golden chips on a dark green table with woven linen and a red chilli accent.
