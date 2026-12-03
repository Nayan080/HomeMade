import { Body, ConflictException, Controller, ForbiddenException, Get, Inject, Injectable, Param, Post, Put, Query } from "@nestjs/common";
import { z } from "zod";
import { Current, RequirePermission, type Actor } from "./auth";
import { audit, Database } from "./db";
import { date, id, money, name, pagination, text, units, validate } from "./validation";

@Injectable()
export class Wholesale {
  constructor(@Inject(Database) private db: Database) {}

  async apply(actor: Actor, input: unknown) {
    const details = validate(z.object({ businessName: name, address: text.min(10), gstin: z.string().toUpperCase().regex(/^[0-9A-Z]{15}$/).optional() }).strict(), input);
    return this.db.serial(async tx => {
      const profile = await tx.wholesaleProfile.findUnique({ where: { userId: actor.id } });
      if (profile && profile.status !== "REJECTED") throw new ConflictException("You already have an active wholesale profile or application.");
      const current = await tx.wholesaleProfile.upsert({ where: { userId: actor.id }, create: { ...details, userId: actor.id }, update: { ...details, status: "PENDING", termId: null } });
      return tx.wholesaleApplication.create({ data: { profileId: current.id, details } });
    });
  }

  profile(userId: string) {
    return this.db.wholesaleProfile.findUnique({ where: { userId }, include: { term: true, applications: { select: { status: true, createdAt: true }, orderBy: { createdAt: "desc" } } } });
  }

  async prices(userId: string, query: unknown) {
    const { q, page } = validate(pagination, query);
    const profile = await this.db.wholesaleProfile.findUnique({ where: { userId, status: "APPROVED" } });
    if (!profile) throw new ForbiddenException("Your wholesale account needs approval.");
    const rows = await this.db.productVariant.findMany({
      where: { active: true, product: { published: true, archivedAt: null, ...(q && { name: { contains: q, mode: "insensitive" } }) }, OR: [{ wholesale: { not: null } }, { prices: { some: { profileId: profile.id } } }] },
      include: { product: { select: { name: true, slug: true } }, prices: { where: { profileId: profile.id } } }, orderBy: { sku: "asc" }, skip: (page - 1) * 30, take: 30,
    });
    return rows.map(row => ({ id: row.id, sku: row.sku, label: row.label, grams: row.grams, product: row.product.name, price: row.prices[0]?.price ?? row.wholesale, minimum: row.prices[0]?.minimum ?? row.wholesaleMoq }));
  }

  async cart(actor: Actor) {
    const profile = await this.db.wholesaleProfile.findUnique({ where: { userId: actor.id, status: "APPROVED" } });
    if (!profile) throw new ForbiddenException("Your wholesale account needs approval.");
    const rows = await this.db.wholesaleCartItem.findMany({ where: { profileId: profile.id }, orderBy: { updatedAt: "asc" }, include: {
      variant: { include: { product: { select: { name: true, published: true, archivedAt: true } }, prices: { where: { profileId: profile.id } } } },
    } });
    return rows.map(({ variant, quantity }) => ({ quantity, pack: { id: variant.id, sku: variant.sku, label: variant.label, product: variant.product.name,
      price: variant.prices[0]?.price ?? variant.wholesale, minimum: variant.prices[0]?.minimum ?? variant.wholesaleMoq,
      active: variant.active && variant.product.published && !variant.product.archivedAt,
    } }));
  }

  async updateCart(actor: Actor, input: unknown) {
    const { variantId, quantity } = validate(z.object({ variantId: id, quantity: units.or(z.literal(0)) }).strict(), input);
    return this.db.serial(async tx => {
      const profile = await tx.wholesaleProfile.findUnique({ where: { userId: actor.id, status: "APPROVED" } });
      if (!profile) throw new ForbiddenException("Your wholesale account needs approval.");
      const pair = { profileId: profile.id, variantId };
      if (quantity === 0) await tx.wholesaleCartItem.deleteMany({ where: pair });
      else {
        const pack = await tx.productVariant.findUniqueOrThrow({ where: { id: variantId, active: true, product: { published: true, archivedAt: null } }, include: { prices: { where: { profileId: profile.id } } } });
        if (!(pack.prices[0]?.price ?? pack.wholesale) || quantity < (pack.prices[0]?.minimum ?? pack.wholesaleMoq)) throw new ConflictException("This pack is unavailable or below its wholesale minimum.");
        const count = await tx.wholesaleCartItem.count({ where: { profileId: profile.id, variantId: { not: variantId } } });
        if (count >= 50) throw new ConflictException("A quotation can contain up to 50 pack types.");
        await tx.wholesaleCartItem.upsert({ where: { profileId_variantId: pair }, create: { ...pair, quantity }, update: { quantity } });
      }
      return { ok: true };
    });
  }

  async request(actor: Actor, input: unknown) {
    const data = validate(z.object({ notes: text.default(""), items: z.array(z.object({ variantId: id, quantity: units }).strict()).min(1).max(50).optional() }).strict(), input);
    return this.db.serial(async tx => {
      const profile = await tx.wholesaleProfile.findUnique({ where: { userId: actor.id, status: "APPROVED" } });
      if (!profile) throw new ForbiddenException("Your wholesale account needs approval.");
      const requested = data.items ?? await tx.wholesaleCartItem.findMany({ where: { profileId: profile.id }, select: { variantId: true, quantity: true } });
      if (!requested.length) throw new ConflictException("Add packs to the quotation basket first.");
      if (new Set(requested.map(item => item.variantId)).size !== requested.length) throw new ConflictException("Combine duplicate packs before submitting.");
      const variants = await tx.productVariant.findMany({ where: { id: { in: requested.map(item => item.variantId) }, active: true, product: { published: true, archivedAt: null } }, include: { prices: { where: { profileId: profile.id } } } });
      const items = requested.map(item => {
        const variant = variants.find(row => row.id === item.variantId);
        const price = variant?.prices[0]?.price ?? variant?.wholesale;
        const moq = variant?.prices[0]?.minimum ?? variant?.wholesaleMoq ?? Infinity;
        if (!price || item.quantity < moq) throw new ConflictException("A selected pack is unavailable or below its wholesale minimum.");
        return { ...item, price };
      });
      const quote = await tx.quote.create({ data: { profileId: profile.id, notes: data.notes, items: { create: items } }, include: { items: true } });
      if (!data.items) await tx.wholesaleCartItem.deleteMany({ where: { profileId: profile.id } });
      return quote;
    });
  }

  async review(actor: Actor, key: string, input: unknown) {
    const data = validate(z.object({ approved: z.boolean(), termId: id.nullable().default(null), notes: text.default("") }).strict(), input);
    return this.db.serial(async tx => {
      const application = await tx.wholesaleApplication.findUniqueOrThrow({ where: { id: key, status: "PENDING" } });
      const status = data.approved ? "APPROVED" : "REJECTED";
      await tx.wholesaleProfile.update({ where: { id: application.profileId }, data: { status, termId: data.approved ? data.termId : null } });
      await audit(tx, actor.id, "wholesale.review", key, { status });
      return tx.wholesaleApplication.update({ where: { id: key }, data: { status, notes: data.notes } });
    });
  }

  async offer(actor: Actor, key: string, input: unknown) {
    const data = validate(z.object({ expiresAt: date, notes: text.default(""), prices: z.array(z.object({ itemId: id, price: money.refine(value => Number(value) > 0) }).strict()).max(50).default([]) }).strict(), input);
    if (data.expiresAt <= new Date()) throw new ConflictException("Offer expiry must be in the future.");
    return this.db.serial(async tx => {
      await tx.quote.findUniqueOrThrow({ where: { id: key, status: { in: ["REQUESTED", "OFFERED"] }, profile: { status: "APPROVED" } } });
      for (const item of data.prices) await tx.quoteItem.update({ where: { id: item.itemId, quoteId: key }, data: { price: item.price } });
      await audit(tx, actor.id, "wholesale.offer", key);
      return tx.quote.update({ where: { id: key }, data: { status: "OFFERED", expiresAt: data.expiresAt, notes: data.notes }, include: { items: true } });
    });
  }

  async customPrice(actor: Actor, profileId: string, input: unknown) {
    const data = validate(z.object({ variantId: id, price: money.refine(value => Number(value) > 0), minimum: units }).strict(), input);
    return this.db.serial(async tx => {
      await tx.wholesaleProfile.findUniqueOrThrow({ where: { id: profileId, status: "APPROVED" } });
      const row = await tx.wholesalePrice.upsert({ where: { profileId_variantId: { profileId, variantId: data.variantId } }, create: { profileId, ...data }, update: { price: data.price, minimum: data.minimum } });
      await audit(tx, actor.id, "wholesale.price", profileId, { variantId: data.variantId });
      return row;
    });
  }
}

@Controller("wholesale")
export class WholesaleController {
  constructor(@Inject(Wholesale) private wholesale: Wholesale, @Inject(Database) private db: Database) {}
  @Get("profile") profile(@Current() a: Actor) { return this.wholesale.profile(a.id); }
  @Post("applications") apply(@Current() a: Actor, @Body() input: unknown) { return this.wholesale.apply(a, input); }
  @Get("prices") prices(@Current() a: Actor, @Query() query: unknown) { return this.wholesale.prices(a.id, query); }
  @Get("cart") cart(@Current() a: Actor) { return this.wholesale.cart(a); }
  @Put("cart") updateCart(@Current() a: Actor, @Body() input: unknown) { return this.wholesale.updateCart(a, input); }
  @Post("quotes") request(@Current() a: Actor, @Body() input: unknown) { return this.wholesale.request(a, input); }
  @Get("quotes") list(@Current() a: Actor) {
    return this.db.quote.findMany({
      where: { profile: { userId: a.id, status: "APPROVED" } },
      include: { items: { include: { variant: { select: { sku: true, label: true, product: { select: { name: true } } } } } } },
      orderBy: { createdAt: "desc" }, take: 50,
    });
  }
}

@Controller("admin/wholesale")
@RequirePermission("wholesale.manage")
export class AdminWholesaleController {
  constructor(@Inject(Wholesale) private wholesale: Wholesale, @Inject(Database) private db: Database) {}
  @Get("applications") applications() { return this.db.wholesaleApplication.findMany({ include: { profile: true }, orderBy: { createdAt: "desc" }, take: 100 }); }
  @Get("quotes") quotes() { return this.db.quote.findMany({ include: { profile: true, items: true }, orderBy: { createdAt: "desc" }, take: 100 }); }
  @Post("applications/:id/review") review(@Current() a: Actor, @Param("id") key: string, @Body() b: unknown) { return this.wholesale.review(a, key, b); }
  @Put("profiles/:id/price") price(@Current() a: Actor, @Param("id") key: string, @Body() b: unknown) { return this.wholesale.customPrice(a, key, b); }
  @Post("quotes/:id/offer") offer(@Current() a: Actor, @Param("id") key: string, @Body() b: unknown) { return this.wholesale.offer(a, key, b); }
}
