import { Body, ConflictException, Controller, Delete, ForbiddenException, Get, Inject, Param, Patch, Post, Put, Query, Res } from "@nestjs/common";
import { OrderStatus, Prisma } from "@prisma/client";
import type { Response } from "express";
import { z } from "zod";
import { Current, RequirePermission, type Actor } from "./auth";
import { businessSettings, Commerce, getSettings } from "./commerce";
import { audit, Database } from "./db";
import { date, email, https, id, money, name, pagination, slug, text, units, validate } from "./validation";

const image = https.or(z.string().regex(/^\/[\w./-]+\.(png|jpg|webp|avif)$/i).refine(value => !value.startsWith("//") && !value.includes("..")));
const link = https.or(z.string().regex(/^\/[\w/-]*$/).refine(value => !value.startsWith("//")));
const catalogSchema = z.object({
  categoryId: id, slug, name, description: text.min(1), ingredients: text.default(""), allergens: text.default(""), nutrition: text.default(""),
  storage: text.default(""), manufacturing: text.default(""), shelfDays: z.number().int().min(1).max(1500).default(90),
  published: z.boolean().default(false), featured: z.boolean().default(false), seoTitle: name.nullable().default(null), seoDescription: z.string().max(300).nullable().default(null),
  images: z.array(z.object({ url: image, alt: name }).strict()).max(12).default([]),
  attributes: z.array(z.object({ name, value: name }).strict()).max(20).default([]),
}).strict();
const variantSchema = z.object({
  productId: id, sku: name, label: name, grams: units, mrp: money, retail: money, wholesale: money.nullable().default(null),
  wholesaleMoq: units.default(1), taxRate: money.refine(value => Number(value) <= 100).default("0"),
  hsn: z.string().regex(/^\d{4,8}$/).nullable().default(null), active: z.boolean().default(true), lowStock: z.number().int().min(0).max(100000).default(10),
}).strict().superRefine((data, ctx) => {
  if (new Prisma.Decimal(data.retail).gt(data.mrp) || Number(data.retail) <= 0 || (data.wholesale !== null && Number(data.wholesale) <= 0)) ctx.addIssue({ code: "custom", path: ["retail"], message: "Use positive prices and retail at or below MRP." });
});
const couponSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,40}$/), percentage: z.boolean(), value: money.refine(value => Number(value) > 0), minimum: money.default("0"),
  startsAt: date, endsAt: date, limit: units.nullable().default(null), perCustomer: units.default(1), active: z.boolean().default(true),
  wholesale: z.boolean().default(false), eligibleEmail: email.nullable().default(null), productIds: z.array(id).max(100).default([]), categoryIds: z.array(id).max(100).default([]),
}).strict().refine(data => data.endsAt > data.startsAt && (!data.percentage || Number(data.value) <= 100), "Check the date range and discount.");

const resources = {
  products: "catalog.manage", categories: "catalog.manage", variants: "catalog.manage",
  banners: "content.manage", pages: "content.manage", faqs: "content.manage", testimonials: "content.manage", coupons: "content.manage",
  warehouses: "operations.manage", suppliers: "operations.manage", materials: "operations.manage", "material-categories": "operations.manage", packaging: "operations.manage",
  "payment-terms": "wholesale.manage",
} as const;
type Resource = keyof typeof resources;

@Controller("admin")
export class AdminController {
  constructor(@Inject(Database) private db: Database, @Inject(Commerce) private commerce: Commerce) {}

  @Get("overview")
  @RequirePermission("reports.read")
  async overview() {
    const now = new Date();
    const indiaOffset = 330 * 60_000;
    const india = new Date(now.getTime() + indiaOffset);
    const day = new Date(Date.UTC(india.getUTCFullYear(), india.getUTCMonth(), india.getUTCDate()) - indiaOffset);
    const month = new Date(Date.UTC(india.getUTCFullYear(), india.getUTCMonth(), 1) - indiaOffset);
    const [totals, today, monthSales, statuses, customers, products, wholesale, inventory, recentOrders, activity, captures] = await Promise.all([
      this.db.payment.aggregate({ where: { status: "CAPTURED" }, _sum: { amount: true } }),
      this.db.payment.aggregate({ where: { status: "CAPTURED", capturedAt: { gte: day } }, _sum: { amount: true } }),
      this.db.payment.aggregate({ where: { status: "CAPTURED", capturedAt: { gte: month } }, _sum: { amount: true } }),
      this.db.order.groupBy({ by: ["status"], _count: { _all: true } }),
      this.db.user.count({ where: { roles: { some: { role: { name: "CUSTOMER" } } } } }),
      this.db.product.count({ where: { archivedAt: null } }),
      this.db.order.count({ where: { wholesale: true } }),
      this.db.productVariant.findMany({ where: { active: true, product: { archivedAt: null } }, select: { id: true, sku: true, lowStock: true, batches: { where: { status: "APPROVED", expiresAt: { gt: now } }, select: { unitCost: true, inventory: { where: { warehouse: { active: true } }, select: { available: true } } } } } }),
      this.db.order.findMany({ orderBy: { number: "desc" }, take: 8, select: { id: true, number: true, status: true, total: true, createdAt: true } }),
      this.db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 10, select: { action: true, entityId: true, createdAt: true } }),
      this.db.payment.findMany({ where: { status: "CAPTURED", capturedAt: { gte: new Date(day.getTime() - 13 * 86400_000) } }, select: { amount: true, capturedAt: true } }),
    ]);
    const d = (value: Prisma.Decimal | null) => value ?? new Prisma.Decimal(0);
    const byDay = new Map<string, Prisma.Decimal>();
    for (let ago = 13; ago >= 0; ago--) byDay.set(new Date(india.getTime() - ago * 86400_000).toISOString().slice(0, 10), d(null));
    for (const capture of captures) {
      const key = new Date(capture.capturedAt!.getTime() + indiaOffset).toISOString().slice(0, 10);
      if (byDay.has(key)) byDay.set(key, byDay.get(key)!.plus(capture.amount));
    }
    let valuation = d(null);
    const lowStock = inventory.flatMap(variant => {
      let available = 0;
      for (const batch of variant.batches) {
        const quantity = batch.inventory.reduce((sum, row) => sum + row.available, 0);
        available += quantity;
        valuation = valuation.plus(batch.unitCost.mul(quantity));
      }
      return available <= variant.lowStock ? [{ id: variant.id, sku: variant.sku, available, threshold: variant.lowStock }] : [];
    });
    return { sales: d(totals._sum.amount), today: d(today._sum.amount), month: d(monthSales._sum.amount),
      orderCount: statuses.reduce((sum, status) => sum + status._count._all, 0), statuses, customerCount: customers, productCount: products,
      wholesale, lowStock, valuation, recentOrders, activity, revenue: [...byDay].map(([day, amount]) => ({ day, amount })) };
  }

  private allow(actor: Actor, key: string): Resource {
    if (!Object.hasOwn(resources, key)) throw new ConflictException("Unknown admin section.");
    const resource = key as Resource;
    if (!actor.permissions.includes(resources[resource])) throw new ForbiddenException();
    return resource;
  }

  @Get("records/:resource")
  records(@Current() actor: Actor, @Param("resource") raw: string, @Query() input: unknown) {
    const resource = this.allow(actor, raw);
    const { page, q } = validate(pagination, input);
    const range = { take: 30, skip: (page - 1) * 30, orderBy: { id: "desc" as const } };
    switch (resource) {
      case "products": return this.db.product.findMany({ ...range, where: { archivedAt: null, ...(q && { name: { contains: q, mode: "insensitive" } }) }, include: { images: true, attributes: true, variants: true, category: true } });
      case "variants": return this.db.productVariant.findMany({ ...range });
      case "categories": return this.db.productCategory.findMany({ ...range });
      case "banners": return this.db.banner.findMany({ ...range });
      case "pages": return this.db.page.findMany({ ...range });
      case "faqs": return this.db.fAQ.findMany({ ...range });
      case "testimonials": return this.db.testimonial.findMany({ ...range });
      case "coupons": return this.db.coupon.findMany({ ...range, include: { categories: true, products: true } });
      case "warehouses": return this.db.warehouse.findMany({ ...range });
      case "suppliers": return this.db.supplier.findMany({ ...range, include: { _count: { select: { orders: true } } } });
      case "materials": return this.db.rawMaterial.findMany({ ...range, include: { category: true, packaging: true } });
      case "material-categories": return this.db.rawMaterialCategory.findMany({ ...range });
      case "packaging": return this.db.packagingMaterial.findMany({ ...range, include: { material: true } });
      case "payment-terms": return this.db.wholesalePaymentTerm.findMany({ ...range });
    }
  }

  private async save(actor: Actor, resource: Resource, input: unknown, recordId?: string) {
    return this.db.serial(async tx => {
      const where = { id: recordId ?? "" };
      let result: { id: string };
      switch (resource) {
        case "products": {
          const { images, attributes, ...base } = validate(catalogSchema, input);
          const ordered = images.map((entry, position) => ({ ...entry, position }));
          result = recordId
            ? await tx.product.update({ where: { ...where, archivedAt: null }, data: { ...base, images: { deleteMany: {}, create: ordered }, attributes: { deleteMany: {}, create: attributes } } })
            : await tx.product.create({ data: { ...base, images: { create: ordered }, attributes: { create: attributes } } });
          break;
        }
        case "variants": {
          const data = validate(variantSchema, input);
          if (recordId) {
            const { productId, ...editable } = data;
            result = await tx.productVariant.update({ where: { ...where, productId }, data: editable });
          } else result = await tx.productVariant.create({ data });
          break;
        }
        case "categories": {
          const data = validate(z.object({ slug, name, description: text.default(""), imageUrl: image.nullable().default(null) }).strict(), input);
          result = recordId ? await tx.productCategory.update({ where, data }) : await tx.productCategory.create({ data });
          break;
        }
        case "banners": {
          const data = validate(z.object({ slot: slug, title: name, body: text.default(""), imageUrl: image.nullable().default(null), link: link.nullable().default(null), active: z.boolean().default(true) }).strict(), input);
          result = recordId ? await tx.banner.update({ where, data }) : await tx.banner.create({ data });
          break;
        }
        case "pages": {
          const data = validate(z.object({ slug, title: name, body: text, published: z.boolean().default(false), seoTitle: name.nullable().default(null), seoDescription: z.string().max(300).nullable().default(null) }).strict(), input);
          result = recordId ? await tx.page.update({ where, data }) : await tx.page.create({ data });
          break;
        }
        case "faqs": {
          const data = validate(z.object({ question: name, answer: text, position: z.number().int().min(0).default(0), published: z.boolean().default(true) }).strict(), input);
          result = recordId ? await tx.fAQ.update({ where, data }) : await tx.fAQ.create({ data });
          break;
        }
        case "testimonials": {
          const data = validate(z.object({ name, body: text, published: z.boolean().default(false) }).strict(), input);
          result = recordId ? await tx.testimonial.update({ where, data }) : await tx.testimonial.create({ data });
          break;
        }
        case "coupons": {
          const { productIds, categoryIds, ...data } = validate(couponSchema, input);
          const products = productIds.map(productId => ({ productId }));
          const categories = categoryIds.map(categoryId => ({ categoryId }));
          result = recordId
            ? await tx.coupon.update({ where, data: { ...data, products: { deleteMany: {}, create: products }, categories: { deleteMany: {}, create: categories } } })
            : await tx.coupon.create({ data: { ...data, products: { create: products }, categories: { create: categories } } });
          break;
        }
        case "warehouses": {
          const data = validate(z.object({ code: name, name, active: z.boolean().default(true) }).strict(), input);
          result = recordId ? await tx.warehouse.update({ where, data }) : await tx.warehouse.create({ data });
          break;
        }
        case "suppliers": {
          const data = validate(z.object({ name, email: email.nullable().default(null), phone: name.nullable().default(null), address: text.nullable().default(null), gstin: name.nullable().default(null) }).strict(), input);
          result = recordId ? await tx.supplier.update({ where, data }) : await tx.supplier.create({ data });
          break;
        }
        case "materials": {
          const data = validate(z.object({ name, sku: name, unit: name, categoryId: id.nullable().default(null), active: z.boolean().default(true) }).strict(), input);
          result = recordId ? await tx.rawMaterial.update({ where, data }) : await tx.rawMaterial.create({ data });
          break;
        }
        case "material-categories": {
          const data = validate(z.object({ name }).strict(), input);
          result = recordId ? await tx.rawMaterialCategory.update({ where, data }) : await tx.rawMaterialCategory.create({ data });
          break;
        }
        case "packaging": {
          const data = validate(z.object({ materialId: id }).strict(), input);
          if (recordId) throw new ConflictException("Add a new packaging material to change its source.");
          result = await tx.packagingMaterial.create({ data });
          break;
        }
        case "payment-terms": {
          const data = validate(z.object({ name, days: z.number().int().min(0).max(365) }).strict(), input);
          result = recordId ? await tx.wholesalePaymentTerm.update({ where, data }) : await tx.wholesalePaymentTerm.create({ data });
          break;
        }
      }
      await audit(tx, actor.id, resource + (recordId ? ".update" : ".create"), result.id);
      return result;
    });
  }

  @Post("records/:resource")
  create(@Current() actor: Actor, @Param("resource") resource: string, @Body() input: unknown) {
    return this.save(actor, this.allow(actor, resource), input);
  }

  @Put("records/:resource/:id")
  update(@Current() actor: Actor, @Param("resource") resource: string, @Param("id") key: string, @Body() input: unknown) {
    return this.save(actor, this.allow(actor, resource), input, validate(id, key));
  }

  @Delete("records/products/:id")
  @RequirePermission("catalog.manage")
  archive(@Current() actor: Actor, @Param("id") key: string) {
    return this.db.serial(async tx => {
      await tx.product.update({ where: { id: key }, data: { archivedAt: new Date(), published: false, featured: false } });
      await audit(tx, actor.id, "products.archive", key);
      return { ok: true };
    });
  }

  @Get("settings")
  @RequirePermission("settings.manage")
  settings() { return getSettings(this.db); }

  @Put("settings")
  @RequirePermission("settings.manage")
  saveSettings(@Current() actor: Actor, @Body() input: unknown) {
    const value = validate(businessSettings, input);
    return this.db.serial(async tx => {
      await tx.systemSetting.upsert({ where: { key: "business" }, create: { key: "business", value }, update: { value } });
      await audit(tx, actor.id, "settings.update", "business");
      return value;
    });
  }

  @Get("orders")
  @RequirePermission("orders.manage")
  orders(@Query() raw: unknown) {
    const { page, q, status } = validate(pagination.extend({ status: z.nativeEnum(OrderStatus).optional() }), raw);
    return this.db.order.findMany({
      where: { status, ...(q && { OR: [{ user: { email: { contains: q, mode: "insensitive" } } }, { user: { name: { contains: q, mode: "insensitive" } } }, ...(/^\d{1,9}$/.test(q) ? [{ number: Number(q) }] : [])] }) },
      select: { id: true, number: true, numberPrefix: true, total: true, status: true, method: true, createdAt: true, cancellationRequestedAt: true, user: { select: { email: true, name: true } } },
      orderBy: { number: "desc" }, take: 30, skip: (page - 1) * 30,
    });
  }

  @Get("orders/:id")
  @RequirePermission("orders.manage")
  order(@Param("id") key: string) {
    return this.db.order.findUniqueOrThrow({ where: { id: key }, include: {
      user: { select: { name: true, email: true, phone: true } },
      items: { include: { batches: { include: { batch: { select: { code: true, expiresAt: true, status: true } } } } } },
      history: { orderBy: { createdAt: "asc" } }, payment: { include: { refunds: true, attempts: { orderBy: { updatedAt: "desc" } } } }, shipment: { include: { events: true } }, invoice: true,
    } });
  }

  @Patch("orders/:id")
  @RequirePermission("orders.manage")
  orderUpdate(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) {
    const data = validate(z.object({ status: z.nativeEnum(OrderStatus).optional(), internalNotes: text.optional() }).strict(), input);
    return this.db.serial(async tx => {
      if (data.status) await this.commerce.changeStatus(tx, key, data.status, actor.id);
      if (data.internalNotes !== undefined) {
        await tx.order.update({ where: { id: key }, data: { internalNotes: data.internalNotes } });
        await audit(tx, actor.id, "order.note", key);
      }
      return { ok: true };
    });
  }

  @Get("customers")
  @RequirePermission("customers.manage")
  customers(@Query() raw: unknown) {
    const { q, page } = validate(pagination, raw);
    return this.db.user.findMany({
      where: { roles: { some: { role: { name: "CUSTOMER" } } }, ...(q && { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] }) },
      select: { id: true, email: true, name: true, blocked: true, verifiedAt: true, createdAt: true, wholesale: { select: { status: true } } },
      take: 30, skip: (page - 1) * 30, orderBy: { createdAt: "desc" },
    });
  }

  @Get("customers/:id")
  @RequirePermission("customers.manage")
  customer(@Param("id") key: string) {
    return this.db.user.findFirstOrThrow({ where: { id: key, roles: { some: { role: { name: "CUSTOMER" } } } }, select: { id: true, email: true, name: true, blocked: true, internalNotes: true, verifiedAt: true, addresses: true, wholesale: true, orders: { take: 30, orderBy: { number: "desc" }, select: { id: true, number: true, total: true, status: true } } } });
  }

  @Patch("customers/:id")
  @RequirePermission("customers.manage")
  updateCustomer(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) {
    const data = validate(z.object({ blocked: z.boolean().optional(), internalNotes: text.optional() }).strict(), input);
    return this.db.serial(async tx => {
      await tx.user.findFirstOrThrow({ where: { id: key, roles: { some: { role: { name: "CUSTOMER" } }, none: { role: { permissions: { some: { permissionKey: "admin.access" } } } } } } });
      await tx.user.update({ where: { id: key }, data, select: { id: true } });
      if (data.blocked) await tx.refreshToken.updateMany({ where: { userId: key, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(tx, actor.id, "customer.update", key, { blocked: data.blocked ?? null });
      return { ok: true };
    });
  }

  @Get("inventory")
  @RequirePermission("operations.manage")
  inventory(@Query() raw: unknown) {
    const { page, q } = validate(pagination, raw);
    return this.db.inventory.findMany({ where: q ? { batch: { OR: [{ code: { contains: q, mode: "insensitive" } }, { variant: { sku: { contains: q, mode: "insensitive" } } }] } } : {},
      include: { warehouse: true, batch: { include: { variant: { select: { sku: true, label: true, lowStock: true } } } } }, orderBy: [{ batch: { expiresAt: "asc" } }, { id: "asc" }], take: 30, skip: (page - 1) * 30 });
  }

  @Get("inventory/:id/movements")
  @RequirePermission("operations.manage")
  movements(@Param("id") key: string, @Query() raw: unknown) {
    const { page } = validate(pagination, raw);
    return this.db.stockMovement.findMany({ where: { inventoryId: key }, orderBy: { createdAt: "desc" }, take: 30, skip: (page - 1) * 30 });
  }

  @Post("inventory/:id/adjust")
  @RequirePermission("operations.manage")
  adjust(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) {
    const { delta, reason } = validate(z.object({ delta: z.number().int().min(-100000).max(100000).refine(value => value !== 0), reason: name }).strict(), input);
    return this.db.serial(async tx => {
      const current = await tx.inventory.findUniqueOrThrow({ where: { id: key }, include: { batch: true, warehouse: true } });
      if (current.available + delta < 0) throw new ConflictException("The adjustment would make stock negative.");
      if (delta > 0 && (current.batch.status !== "APPROVED" || current.batch.expiresAt <= new Date() || !current.warehouse.active)) throw new ConflictException("Only eligible stock can be increased.");
      const row = await tx.inventory.update({ where: { id: key }, data: { available: { increment: delta } } });
      const detail = await tx.inventoryAdjustment.create({ data: { inventoryId: key, quantity: delta, reason, actorId: actor.id } });
      await tx.stockMovement.create({ data: { inventoryId: key, delta, kind: "ADJUSTMENT", reason, reference: detail.id, actorId: actor.id } });
      await audit(tx, actor.id, "inventory.adjust", key, { delta });
      return row;
    });
  }

  @Post("inventory/:id/transfer")
  @RequirePermission("operations.manage")
  transfer(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) {
    const { warehouseId, quantity } = validate(z.object({ warehouseId: id, quantity: units }).strict(), input);
    return this.db.serial(async tx => {
      const source = await tx.inventory.findUniqueOrThrow({ where: { id: key } });
      await tx.warehouse.findUniqueOrThrow({ where: { id: warehouseId, active: true } });
      if (source.warehouseId === warehouseId || source.available < quantity) throw new ConflictException("Choose another warehouse and a quantity in stock.");
      const destination = await tx.inventory.upsert({ where: { warehouseId_batchId: { warehouseId, batchId: source.batchId } }, create: { warehouseId, batchId: source.batchId, available: quantity }, update: { available: { increment: quantity } } });
      await tx.inventory.update({ where: { id: key }, data: { available: { decrement: quantity } } });
      const transfer = await tx.inventoryTransfer.create({ data: { sourceId: key, destinationId: destination.id, quantity, actorId: actor.id } });
      await tx.stockMovement.createMany({ data: [
        { inventoryId: key, kind: "TRANSFER_OUT", delta: -quantity, reference: transfer.id, reason: "Warehouse transfer", actorId: actor.id },
        { inventoryId: destination.id, kind: "TRANSFER_IN", delta: quantity, reference: transfer.id, reason: "Warehouse transfer", actorId: actor.id },
      ] });
      await audit(tx, actor.id, "inventory.transfer", key, { transferId: transfer.id });
      return transfer;
    });
  }

  @Post("operations/batches/:id/block")
  @RequirePermission("operations.manage")
  blockBatch(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) {
    const data = validate(z.object({ reason: name }).strict(), input);
    return this.db.serial(async tx => {
      await tx.productBatch.update({ where: { id: key, status: "APPROVED" }, data: { status: "BLOCKED" } });
      await audit(tx, actor.id, "inventory.batch-block", key, data);
      return { ok: true };
    });
  }

  @Get("reports/:kind")
  @RequirePermission("reports.read")
  async report(@Param("kind") kind: string, @Res() response: Response) {
    const rows = await this.reportRows(kind);
    const headers = Object.keys(rows[0] ?? {});
    const csv = [headers.map(csvCell).join(","), ...rows.map(row => headers.map(header => csvCell(row[header])).join(","))].join("\r\n");
    response.type("text/csv").attachment(kind + ".csv").send(csv);
  }

  private async reportRows(kind: string): Promise<Record<string, unknown>[]> {
    switch (kind) {
      case "orders": case "wholesale": return this.db.order.findMany({ where: kind === "wholesale" ? { wholesale: true } : {}, orderBy: { number: "asc" }, select: { number: true, status: true, method: true, subtotal: true, shipping: true, tax: true, discount: true, total: true, createdAt: true } });
      case "payments": case "sales": return this.db.payment.findMany({ where: kind === "sales" ? { status: "CAPTURED" } : {}, select: { orderId: true, method: true, status: true, amount: true, capturedAt: true }, orderBy: { updatedAt: "desc" } });
      case "inventory": return (await this.db.inventory.findMany({ include: { batch: { include: { variant: true } }, warehouse: true } })).map(row => ({ warehouse: row.warehouse.code, batch: row.batch.code, sku: row.batch.variant.sku, expiresAt: row.batch.expiresAt, status: row.batch.status, available: row.available, valuation: row.batch.unitCost.mul(row.available) }));
      case "manufacturing": return this.db.productionOrder.findMany({ select: { id: true, recipeId: true, status: true, plannedUnits: true, actualUnits: true, materialCost: true, otherCost: true, createdAt: true } });
      case "customers": return this.db.user.findMany({ where: { roles: { some: { role: { name: "CUSTOMER" } } } }, select: { name: true, email: true, blocked: true, createdAt: true } });
      case "gst": case "products": return (await this.db.orderItem.findMany({ where: { order: { invoice: { isNot: null }, status: { not: "CANCELLED" } } }, select: { sku: true, hsn: true, productName: true, quantity: true, taxRate: true, tax: true, total: true, order: { select: { number: true, createdAt: true, invoice: { select: { number: true } } } } } })).map(({ order, ...row }) => ({ ...row, orderNumber: order.number, invoice: order.invoice?.number, createdAt: order.createdAt }));
      default: throw new ConflictException("Unknown report.");
    }
  }
}

export function csvCell(value: unknown) {
  const plain = value instanceof Date ? value.toISOString() : String(value ?? "");
  const escaped = typeof value === "string" && /^[\s\u0000-\u001f]*[=+@-]/.test(plain) ? "'" + plain : plain;
  return '"' + escaped.replaceAll('"', '""') + '"';
}
