import "reflect-metadata";
import { hash } from "bcryptjs";
import { z } from "zod";
import { loadConfig } from "../src/config";
import { businessSettings } from "../src/commerce";
import { Database } from "../src/db";
import { roles } from "../src/owner";

const config = loadConfig();
const demo = process.env.SEED_DEMO === "true";
if (demo && config.NODE_ENV === "production") throw new Error("Demo seeding is disabled in production.");
const ownerConfig = z.object({ OWNER_EMAIL: z.string().trim().email().toLowerCase(), OWNER_PASSWORD: z.string().min(12).max(72).refine(value => Buffer.byteLength(value) <= 72) }).safeParse(process.env);
if (!ownerConfig.success) throw new Error("Configure OWNER_EMAIL and OWNER_PASSWORD before running the seed.");
const owner = ownerConfig.data;
const db = new Database();

async function seed() {
  const existing = await db.user.findUnique({ where: { email: owner.OWNER_EMAIL }, include: { roles: { include: { role: true } } } });
  if (existing && !existing.roles.some(row => row.role.name === "OWNER")) throw new Error("The configured owner email already belongs to an existing non-owner account.");
  const passwordHash = existing ? undefined : await hash(owner.OWNER_PASSWORD, 12);
  await db.serial(async tx => {
    for (const [roleName, permissions] of Object.entries(roles)) {
      const role = await tx.role.upsert({ where: { name: roleName }, create: { name: roleName }, update: {} });
      for (const key of permissions) {
        await tx.permission.upsert({ where: { key }, create: { key }, update: {} });
        await tx.rolePermission.upsert({ where: { roleId_permissionKey: { roleId: role.id, permissionKey: key } }, create: { roleId: role.id, permissionKey: key }, update: {} });
      }
    }
    if (passwordHash) {
      const role = await tx.role.findUniqueOrThrow({ where: { name: "OWNER" } });
      await tx.user.create({ data: { name: "Store owner", email: owner.OWNER_EMAIL, passwordHash, verifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
    }
    const value = businessSettings.parse({ codEnabled: demo, shippingFee: demo ? "50" : "0", freeShippingAt: demo ? "499" : "0" });
    await tx.systemSetting.upsert({ where: { key: "business" }, create: { key: "business", value }, update: {} });
    for (const [slug, title, body] of [
      ["privacy-policy", "Privacy policy", "Draft. Explain the account, delivery and payment information this shop collects, who receives it, retention periods and how customers can contact you about their data."],
      ["terms", "Terms and conditions", "Draft. Enter the terms for purchases, trade accounts and use of the website. Include your legal business details and customer support contact."],
      ["shipping-policy", "Shipping policy", "Draft. Enter the regions you serve, how delivery charges are calculated, dispatch estimates and how customers receive tracking information."],
      ["refund-policy", "Cancellation and refund policy", "Draft. Enter your cancellation and return conditions, reporting windows, refund timing and the channels customers can use to ask for help."],
    ]) {
      await tx.page.upsert({ where: { slug }, create: { slug, title, body, published: false }, update: {} });
    }
    const warehouse = await tx.warehouse.upsert({ where: { code: "MAIN" }, create: { code: "MAIN", name: "Main kitchen warehouse" }, update: {} });
    const expiry = new Date(Date.now() + 60 * 86400_000);
    for (const item of [
      { name: "Aloo Papad", slug: "aloo-papad", sku: "DEMO-PAPAD-200", retail: "149", mrp: "179", wholesale: "95", grams: 200, description: "A delicate, familiar crunch." },
      { name: "Potato Chips", slug: "potato-chips", sku: "DEMO-CHIPS-100", retail: "99", mrp: "119", wholesale: "65", grams: 100, description: "Golden slices for every chai break." },
    ]) {
      const category = await tx.productCategory.upsert({ where: { slug: item.slug }, update: {}, create: { slug: item.slug, name: item.name, description: item.description } });
      if (!demo) continue;
      const product = await tx.product.upsert({
        where: { slug: item.slug }, update: {},
        create: { slug: item.slug, name: "Demo " + item.name, categoryId: category.id, description: item.description + " Sample listing for development.", published: true, featured: true,
          images: { create: { url: "/heritage-snacks.webp", alt: "Illustrative serving of aloo papad and potato chips" } } },
      });
      const variant = await tx.productVariant.upsert({
        where: { sku: item.sku }, update: {},
        create: { productId: product.id, sku: item.sku, label: item.grams + " g pack", grams: item.grams, retail: item.retail, mrp: item.mrp, wholesale: item.wholesale, wholesaleMoq: 10 },
      });
      const batch = await tx.productBatch.upsert({
        where: { code: item.sku + "-LOT" }, update: {},
        create: { code: item.sku + "-LOT", variantId: variant.id, expiresAt: expiry, status: "APPROVED", producedUnits: 100, unitCost: "35" },
      });
      const previous = await tx.inventory.findUnique({ where: { warehouseId_batchId: { warehouseId: warehouse.id, batchId: batch.id } } });
      if (!previous) {
        const row = await tx.inventory.create({ data: { warehouseId: warehouse.id, batchId: batch.id, available: 100 } });
        await tx.stockMovement.create({ data: { inventoryId: row.id, kind: "ADJUSTMENT", delta: 100, reason: "Development demo stock" } });
      }
    }
    if (demo) {
      await tx.coupon.upsert({ where: { code: "DEMO10" }, create: { code: "DEMO10", value: "10", percentage: true, startsAt: new Date(0), endsAt: expiry }, update: {} });
    }
  });
  console.log("Owner, roles, settings and collections initialized." + (demo ? " Demo catalog and stock are enabled." : ""));
}

void seed().then(() => db.$disconnect()).catch(async error => {
  console.error("Seed failed.", error instanceof Error ? error.name : "Unknown");
  await db.$disconnect();
  process.exitCode = 1;
});
