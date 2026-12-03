import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, Injectable, Param, Post, Put, Query } from "@nestjs/common";
import { Method, OrderStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { Current, Public, type Actor } from "./auth";
import { CONFIG, type Config } from "./config";
import { audit, Database } from "./db";
import { email, id, name, pagination, slug, text, units, validate } from "./validation";

const D = Prisma.Decimal;
const zero = new D(0);
export const stockEligibility = (now: Date) => ({ status: "APPROVED" as const, expiresAt: { gt: now } });
export const transitions: Partial<Record<OrderStatus, OrderStatus[]>> = {
  CONFIRMED: ["PROCESSING", "CANCELLED"], PROCESSING: ["READY", "CANCELLED"],
  READY: ["DISPATCHED", "CANCELLED"], DISPATCHED: ["DELIVERED"], PENDING_PAYMENT: ["CANCELLED"],
};

const variantSelect = {
  id: true, sku: true, label: true, grams: true, mrp: true, retail: true, taxRate: true,
  batches: { where: stockEligibility(new Date(0)), select: { expiresAt: true, inventory: { where: { warehouse: { active: true } }, select: { available: true } } } },
} satisfies Prisma.ProductVariantSelect;
const productInclude = {
  category: true, images: { orderBy: { position: "asc" as const } }, attributes: true,
  variants: { where: { active: true }, orderBy: { grams: "asc" as const }, select: variantSelect },
} satisfies Prisma.ProductInclude;
function publicProduct(product: Prisma.ProductGetPayload<{ include: typeof productInclude }>) {
  return { ...product, variants: product.variants.map(({ batches, ...variant }) => ({
    ...variant, available: batches.filter(batch => batch.expiresAt > new Date()).flatMap(batch => batch.inventory).reduce((total, row) => total + row.available, 0),
  })) };
}

@Controller("catalog")
@Public()
export class CatalogController {
  constructor(@Inject(Database) private db: Database) {}
  @Get("products") async products(@Query() raw: unknown) {
    const query = validate(pagination.extend({ category: slug.optional(), featured: z.enum(["true","false"]).optional(), sort: z.enum(["new", "name"]).default("new") }), raw);
    const where: Prisma.ProductWhereInput = {
      published: true, archivedAt: null, ...(query.featured === "true" && { featured: true }),
      ...(query.category && { category: { slug: query.category } }),
      ...(query.q && { OR: [{ name: { contains: query.q, mode: "insensitive" } }, { description: { contains: query.q, mode: "insensitive" } }, { variants: { some: { sku: { contains: query.q, mode: "insensitive" } } } }] }),
    };
    const [data, total] = await this.db.$transaction([
      this.db.product.findMany({ where, include: productInclude, orderBy: query.sort === "name" ? [{ name: "asc" }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "asc" }], skip: (query.page - 1) * 12, take: 12 }),
      this.db.product.count({ where }),
    ]);
    return { items: data.map(publicProduct), total, page: query.page, pageSize: 12 };
  }
  @Get("products/:slug") async product(@Param("slug") raw: string) {
    const row = await this.db.product.findUniqueOrThrow({ where: { slug: validate(slug, raw), published: true, archivedAt: null }, include: productInclude });
    return publicProduct(row);
  }
  @Get("categories") categories() { return this.db.productCategory.findMany({ orderBy: { name: "asc" } }); }
}

export const businessSettings = z.object({
  businessName: name.default("Nani's Nuskha"), address: text.default(""), contactEmail: email.or(z.literal("")).default(""),
  phone: z.string().max(40).default(""), gstin: z.string().max(20).default(""), fssai: z.string().max(30).default(""),
  currency: z.literal("INR").default("INR"), shippingFee: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/).default("0"),
  freeShippingAt: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/).default("0"),
  codEnabled: z.boolean().default(false), maintenance: z.boolean().default(false), instagram: z.string().url().startsWith("https://").or(z.literal("")).default(""),
  orderPrefix: z.string().regex(/^[A-Z0-9-]{1,12}$/).default("NN-"), invoicePrefix: z.string().regex(/^[A-Z0-9-]{1,12}$/).default("INV-"),
}).strict();
export async function getSettings(tx: Prisma.TransactionClient) {
  const row = await tx.systemSetting.findUnique({ where: { key: "business" } });
  return businessSettings.parse(row?.value ?? {});
}

const checkout = z.object({
  addressId: id, billingAddressId: id.optional(), method: z.nativeEnum(Method),
  requestKey: z.string().uuid(), coupon: z.string().trim().toUpperCase().max(40).optional(), quoteId: id.optional(),
}).strict();
const includeOrder = {
  items: true, history: { orderBy: { createdAt: "asc" as const } }, payment: true,
  invoice: true, shipment: { include: { events: { orderBy: { createdAt: "asc" as const } } } },
} satisfies Prisma.OrderInclude;
type Line = { variantId: string; quantity: number; name: string; sku: string; label: string; grams: number; price: Prisma.Decimal; mrp: Prisma.Decimal; taxRate: Prisma.Decimal; hsn: string | null; productId: string; categoryId: string; gross: Prisma.Decimal; discount: Prisma.Decimal };
export function inclusiveTax(amount: Prisma.Decimal, taxRate: Prisma.Decimal) {
  return amount.mul(taxRate).div(taxRate.plus(100)).toDecimalPlaces(2);
}
export function methods(settings: Awaited<ReturnType<typeof getSettings>>, env: Config): Method[] {
  return [...(settings.codEnabled ? [Method.COD] : []), ...(env.RAZORPAY_KEY_ID ? [Method.RAZORPAY] : []),
    ...(env.NODE_ENV !== "production" && env.ENABLE_PAYMENT_SIMULATOR === "true" ? [Method.SIMULATOR] : [])];
}

@Injectable()
export class Commerce {
  constructor(@Inject(Database) private db: Database, @Inject(CONFIG) private env: Config) {}

  cart(userId: string) {
    return this.db.cart.findUnique({ where: { userId }, include: { items: { orderBy: { id: "asc" }, include: {
      variant: { select: { id: true, retail: true, label: true, sku: true, active: true, product: { select: { name: true, slug: true, published: true, archivedAt: true } } } },
    } } } }).then(row => row?.items ?? []);
  }

  async setCart(userId: string, input: unknown) {
    const data = validate(z.object({ variantId: id, quantity: units.or(z.literal(0)) }).strict(), input);
    return this.db.serial(async tx => {
      const cart = await tx.cart.upsert({ where: { userId }, update: {}, create: { userId } });
      if (!data.quantity) {
        await tx.cartItem.deleteMany({ where: { cartId: cart.id, variantId: data.variantId } });
      } else {
        await tx.productVariant.findFirstOrThrow({ where: { id: data.variantId, active: true, product: { published: true, archivedAt: null } } });
        await tx.cartItem.upsert({ where: { cartId_variantId: { cartId: cart.id, variantId: data.variantId } }, create: { cartId: cart.id, ...data }, update: { quantity: data.quantity } });
      }
      return { ok: true };
    });
  }

  private async prices(tx: Prisma.TransactionClient, actor: Actor, data: z.output<typeof checkout>) {
    const settings = await getSettings(tx);
    const wholesale = !!data.quoteId;
    if (settings.maintenance) throw new ConflictException("Checkout is temporarily paused.");
    const quote = data.quoteId ? await tx.quote.findFirstOrThrow({
      where: { id: data.quoteId, profile: { userId: actor.id, status: "APPROVED" }, status: "OFFERED", expiresAt: { gt: new Date() } },
      include: { items: true, profile: { include: { term: true } } },
    }) : null;
    if (!methods(settings, this.env).includes(data.method) && !(data.method === "TERMS" && quote?.profile.term)) throw new BadRequestException("This payment method is unavailable.");
    const cart = quote ? null : await tx.cart.findUnique({ where: { userId: actor.id }, include: { items: true } });
    const input = quote?.items ?? cart?.items ?? [];
    if (!input.length || input.length > 50) throw new BadRequestException("Checkout requires between 1 and 50 different packs.");
    const variants = await tx.productVariant.findMany({ where: { id: { in: input.map(row => row.variantId) }, active: true, product: { published: true, archivedAt: null } }, include: { product: true } });
    const lines: Line[] = input.map(item => {
      const variant = variants.find(v => v.id === item.variantId);
      if (!variant) throw new ConflictException("A pack in your order is no longer available.");
      const price = "price" in item ? item.price : variant.retail;
      return { variantId: variant.id, quantity: item.quantity, name: variant.product.name, sku: variant.sku,
        label: variant.label, grams: variant.grams, price, mrp: variant.mrp, taxRate: variant.taxRate, hsn: variant.hsn,
        productId: variant.productId, categoryId: variant.product.categoryId, gross: price.mul(item.quantity), discount: zero };
    }).sort((a, b) => a.variantId.localeCompare(b.variantId));
    const subtotal = lines.reduce((total, line) => total.plus(line.gross), zero);
    const coupon = data.coupon && await tx.coupon.findUnique({ where: { code: data.coupon }, include: { products: true, categories: true } });
    if (data.coupon && !coupon) throw new BadRequestException("Coupon is invalid.");
    if (coupon) {
      const now = new Date();
      const usages = await tx.couponRedemption.findMany({ where: { couponId: coupon.id, releasedAt: null }, select: { userId: true } });
      if (!coupon.active || coupon.startsAt > now || coupon.endsAt <= now || (wholesale && !coupon.wholesale) ||
        (coupon.eligibleEmail && coupon.eligibleEmail !== actor.email) || subtotal.lt(coupon.minimum) ||
        (coupon.limit !== null && usages.length >= coupon.limit) || usages.filter(row => row.userId === actor.id).length >= coupon.perCustomer) {
        throw new BadRequestException("This coupon cannot be applied.");
      }
      const eligible = lines.filter(line => !coupon.products.length && !coupon.categories.length ||
        coupon.products.some(row => row.productId === line.productId) || coupon.categories.some(row => row.categoryId === line.categoryId));
      const eligibleTotal = eligible.reduce((sum, line) => sum.plus(line.gross), zero);
      if (eligibleTotal.lte(0)) throw new BadRequestException("No eligible items for this coupon.");
      const budget = D.min(eligibleTotal, coupon.percentage ? eligibleTotal.mul(coupon.value).div(100) : coupon.value).toDecimalPlaces(2);
      let remaining = budget;
      let cumulative = zero;
      eligible.forEach(line => {
        cumulative = cumulative.plus(line.gross);
        const target = budget.mul(cumulative).div(eligibleTotal).toDecimalPlaces(2);
        line.discount = budget.minus(remaining).neg().plus(target);
        remaining = budget.minus(target);
      });
    }
    const discount = lines.reduce((sum, line) => sum.plus(line.discount), zero);
    const shipping = new D(settings.freeShippingAt).gt(0) && subtotal.minus(discount).gte(settings.freeShippingAt) ? zero : new D(settings.shippingFee);
    const tax = lines.reduce((sum, line) => sum.plus(inclusiveTax(line.gross.minus(line.discount), line.taxRate)), zero);
    return { settings, quote, cart, lines, subtotal, discount, shipping, tax, total: subtotal.minus(discount).plus(shipping), coupon };
  }

  async preview(actor: Actor, input: unknown) {
    const data = validate(checkout, input);
    const priced = await this.db.serial(tx => this.prices(tx, actor, data));
    return { subtotal: priced.subtotal, discount: priced.discount, shipping: priced.shipping, tax: priced.tax, total: priced.total, currency: priced.settings.currency };
  }

  async place(actor: Actor, input: unknown) {
    const data = validate(checkout, input);
    if (!actor.verifiedAt && this.env.NODE_ENV === "production") throw new ForbiddenException("Verify your email to place an order.");
    return this.db.serial(async tx => {
      const duplicate = await tx.order.findUnique({ where: { userId_requestKey: { userId: actor.id, requestKey: data.requestKey } }, include: includeOrder });
      if (duplicate) return duplicate;
      const now = new Date();
      const priced = await this.prices(tx, actor, data);
      if (priced.total.lte(0) && [Method.RAZORPAY, Method.SIMULATOR].some(method => method === data.method)) throw new BadRequestException("Choose cash on delivery for this total.");
      const readAddress = async (addressId: string) => {
        const { name, phone, line1, line2, city, state, postalCode, country } = await tx.address.findUniqueOrThrow({ where: { id: addressId, userId: actor.id } });
        return { name, phone, line1, line2, city, state, postalCode, country };
      };
      const shippingAddress = await readAddress(data.addressId);
      const billingAddress = data.billingAddressId ? await readAddress(data.billingAddressId) : shippingAddress;
      const online = data.method === "RAZORPAY" || data.method === "SIMULATOR";
      const status = online ? "PENDING_PAYMENT" : "CONFIRMED";
      const order = await tx.order.create({ data: {
        userId: actor.id, requestKey: data.requestKey, numberPrefix: priced.settings.orderPrefix, method: data.method, status, wholesale: !!priced.quote,
        shippingAddress, billingAddress, subtotal: priced.subtotal, discount: priced.discount, shipping: priced.shipping,
        tax: priced.tax, total: priced.total, currency: priced.settings.currency,
        paymentDueAt: online ? new Date(now.getTime() + 30 * 60_000) : priced.quote?.profile.term && data.method === "TERMS" ? new Date(now.getTime() + priced.quote.profile.term.days * 86400_000) : null,
        history: { create: { status } }, payment: { create: { method: data.method, amount: priced.total } },
        ...(!online && { invoice: { create: { sellerSnapshot: priced.settings } } }),
      } });
      for (const line of priced.lines) {
        const total = line.gross.minus(line.discount);
        const item = await tx.orderItem.create({ data: {
          orderId: order.id, variantId: line.variantId, productName: line.name, sku: line.sku, label: line.label, grams: line.grams,
          quantity: line.quantity, unitPrice: line.price, mrp: line.mrp, discount: line.discount, taxRate: line.taxRate,
          tax: inclusiveTax(total, line.taxRate), total, hsn: line.hsn,
        } });
        const lots = await tx.inventory.findMany({
          where: { available: { gt: 0 }, warehouse: { active: true }, batch: { ...stockEligibility(now), variantId: line.variantId } },
          orderBy: [{ batch: { expiresAt: "asc" } }, { id: "asc" }],
        });
        let needed = line.quantity;
        for (const lot of lots) {
          if (!needed) break;
          const quantity = Math.min(needed, lot.available);
          const result = await tx.inventory.updateMany({ where: { id: lot.id, available: { gte: quantity } }, data: { available: { decrement: quantity } } });
          if (result.count !== 1) throw new ConflictException("Stock was updated. Please retry checkout.");
          await tx.orderItemBatch.create({ data: { itemId: item.id, batchId: lot.batchId, quantity, reservation: { create: { inventoryId: lot.id, quantity } } } });
          await tx.stockMovement.create({ data: { inventoryId: lot.id, kind: "ALLOCATION", delta: -quantity, reason: "Order allocation", reference: order.id } });
          needed -= quantity;
        }
        if (needed) throw new ConflictException("There is insufficient sellable stock for " + line.name + ".");
      }
      if (priced.coupon) await tx.couponRedemption.create({ data: { couponId: priced.coupon.id, userId: actor.id, orderId: order.id } });
      if (priced.quote) await tx.quote.update({ where: { id: priced.quote.id }, data: { orderId: order.id, status: "ACCEPTED" } });
      if (priced.cart) await tx.cartItem.deleteMany({ where: { cartId: priced.cart.id } });
      if (!online) await tx.notification.create({ data: { userId: actor.id, subject: "Your order is confirmed", body: "Order " + priced.settings.orderPrefix + order.number + " has been confirmed." } });
      return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: includeOrder });
    }).catch(async error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const duplicate = await this.db.order.findUnique({ where: { userId_requestKey: { userId: actor.id, requestKey: data.requestKey } }, include: includeOrder });
        if (duplicate) return duplicate;
      }
      throw error;
    });
  }

  list(userId: string, query: unknown) {
    const { page } = validate(pagination, query);
    return this.db.order.findMany({ where: { userId }, select: { id: true, number: true, numberPrefix: true, status: true, total: true, createdAt: true, payment: { select: { status: true } } }, skip: (page - 1) * 20, take: 20, orderBy: { number: "desc" } });
  }

  detail(userId: string, orderId: string) {
    return this.db.order.findUniqueOrThrow({ where: { id: validate(id, orderId), userId }, include: includeOrder, omit: { internalNotes: true, requestKey: true } });
  }

  async changeStatus(tx: Prisma.TransactionClient, orderId: string, status: OrderStatus, actorId?: string) {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { payment: true, shipment: true } });
    if (order.status === status) return order;
    if (!transitions[order.status]?.includes(status)) throw new ConflictException("This order status change is unavailable.");
    if (status === "DISPATCHED") {
      if (!order.shipment) throw new ConflictException("Record the shipment before dispatch.");
      const unsafe = await tx.orderItemBatch.findFirst({ where: { item: { orderId }, OR: [{ batch: { status: { not: "APPROVED" } } }, { batch: { expiresAt: { lte: new Date() } } }] } });
      if (unsafe) throw new ConflictException("An allocated batch is no longer eligible for dispatch.");
    }
    if (status === "CANCELLED") {
      const reservations = await tx.stockReservation.findMany({ where: { allocation: { item: { orderId } }, releasedAt: null }, orderBy: { inventoryId: "asc" } });
      for (const reservation of reservations) {
        await tx.stockReservation.update({ where: { id: reservation.id }, data: { releasedAt: new Date() } });
        await tx.inventory.update({ where: { id: reservation.inventoryId }, data: { available: { increment: reservation.quantity } } });
        await tx.stockMovement.create({ data: { inventoryId: reservation.inventoryId, kind: "RELEASE", delta: reservation.quantity, reason: "Order cancellation", reference: orderId, actorId } });
      }
      await tx.couponRedemption.updateMany({ where: { orderId, releasedAt: null }, data: { releasedAt: new Date() } });
    }
    await tx.orderStatusHistory.create({ data: { orderId, status, actorId } });
    if (actorId) await audit(tx, actorId, "order.status", orderId, { status });
    await tx.notification.create({ data: { userId: order.userId, subject: "Your order has been updated", body: "Order " + order.number + " is now " + status.toLowerCase().replaceAll("_", " ") + "." } });
    return tx.order.update({ where: { id: orderId }, data: { status } });
  }

  async cancelRequest(userId: string, orderId: string) {
    const result = await this.db.order.updateMany({
      where: { id: validate(id, orderId), userId, status: { in: ["PENDING_PAYMENT", "CONFIRMED", "PROCESSING", "READY"] } },
      data: { cancellationRequestedAt: new Date() },
    });
    if (!result.count) throw new ConflictException("This order is no longer eligible for cancellation.");
    return { ok: true };
  }

  async expire() {
    const pending = await this.db.order.findMany({ where: { status: "PENDING_PAYMENT", paymentDueAt: { lt: new Date() } }, select: { id: true }, take: 100 });
    for (const order of pending) await this.db.serial(async tx => {
      const latest = await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: { payment: true } });
      if (latest.status === "PENDING_PAYMENT" && latest.paymentDueAt && latest.paymentDueAt < new Date()) await this.changeStatus(tx, order.id, "CANCELLED");
    });
  }

  async options() {
    const settings = await getSettings(this.db);
    return { methods: methods(settings, this.env), currency: settings.currency };
  }
}

@Controller()
export class CommerceController {
  constructor(@Inject(Commerce) private commerce: Commerce) {}
  @Get("cart") cart(@Current() actor: Actor) { return this.commerce.cart(actor.id); }
  @Put("cart") set(@Current() actor: Actor, @Body() input: unknown) { return this.commerce.setCart(actor.id, input); }
  @Get("checkout/options") options() { return this.commerce.options(); }
  @Post("checkout/preview") preview(@Current() actor: Actor, @Body() input: unknown) { return this.commerce.preview(actor, input); }
  @Post("checkout") place(@Current() actor: Actor, @Body() input: unknown) { return this.commerce.place(actor, input); }
  @Get("orders") orders(@Current() actor: Actor, @Query() query: unknown) { return this.commerce.list(actor.id, query); }
  @Get("orders/:id") order(@Current() actor: Actor, @Param("id") key: string) { return this.commerce.detail(actor.id, key); }
  @Post("orders/:id/cancel-request") cancel(@Current() actor: Actor, @Param("id") key: string) { return this.commerce.cancelRequest(actor.id, key); }
}

@Controller("content")
@Public()
export class ContentController {
  constructor(@Inject(Database) private db: Database) {}
  @Get("home") async home() {
    const [banners, testimonials, faqs, settings] = await Promise.all([
      this.db.banner.findMany({ where: { active: true } }), this.db.testimonial.findMany({ where: { published: true } }),
      this.db.fAQ.findMany({ where: { published: true }, orderBy: { position: "asc" } }), getSettings(this.db),
    ]);
    const { businessName, contactEmail, phone, instagram, maintenance, fssai } = settings;
    return { banners, testimonials, faqs, settings: { businessName, contactEmail, phone, instagram, maintenance, fssai } };
  }
  @Get("pages/:slug") page(@Param("slug") key: string) {
    return this.db.page.findUniqueOrThrow({ where: { slug: validate(slug, key), published: true } });
  }
  @Post("newsletter") async subscribe(@Body() input: unknown) {
    const { email: value } = validate(z.object({ email }).strict(), input);
    await this.db.newsletterSubscriber.upsert({ where: { email: value }, create: { email: value }, update: {} });
    return { ok: true };
  }
  @Post("enquiries") async contact(@Body() input: unknown) {
    await this.db.contactEnquiry.create({ data: validate(z.object({ email, name, subject: name, body: text.min(10) }).strict(), input) });
    return { ok: true };
  }
}
