import { Body, ConflictException, Controller, Get, Inject, Injectable, Param, Post, Query } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { Current, RequirePermission, type Actor } from "./auth";
import { audit, Database } from "./db";
import { date, decimal, id, money, name, pagination, text, units, validate } from "./validation";

const D = Prisma.Decimal;

@Injectable()
export class Manufacturing {
  constructor(@Inject(Database) private db: Database) {}

  async purchase(actor: Actor, input: unknown) {
    const data = validate(z.object({ supplierId: id, reference: name, items: z.array(z.object({ materialId: id, quantity: decimal, unitCost: decimal }).strict()).min(1).max(50) }).strict(), input);
    return this.db.serial(async tx => {
      const row = await tx.purchaseOrder.create({ data: { supplierId: data.supplierId, reference: data.reference, items: { create: data.items } }, include: { items: true } });
      await audit(tx, actor.id, "procurement.purchase", row.id);
      return row;
    });
  }

  async receipt(actor: Actor, purchaseId: string, input: unknown) {
    const data = validate(z.object({ reference: name, warehouseId: id, lots: z.array(z.object({ purchaseItemId: id, code: name, quantity: decimal, expiresAt: date.optional() }).strict()).min(1).max(100) }).strict(), input);
    return this.db.serial(async tx => {
      const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: purchaseId, status: "OPEN" }, include: { items: { include: { lots: true } } } });
      await tx.warehouse.findUniqueOrThrow({ where: { id: data.warehouseId, active: true } });
      const received = new Map(order.items.map(item => [item.id, item.lots.reduce((sum, row) => sum.plus(row.initialQuantity), new D(0))]));
      const lots = data.lots.map(lot => {
        const item = order.items.find(item => item.id === lot.purchaseItemId);
        if (!item) throw new ConflictException("The receipt contains an item from another purchase.");
        const aggregate = received.get(item.id)!.plus(lot.quantity);
        if (aggregate.gt(item.quantity) || (lot.expiresAt && lot.expiresAt <= new Date())) throw new ConflictException("The receipt exceeds the ordered quantity or has an expired lot.");
        received.set(item.id, aggregate);
        return { code: lot.code, warehouseId: data.warehouseId, materialId: item.materialId, purchaseItemId: item.id, initialQuantity: lot.quantity, remaining: lot.quantity, unitCost: item.unitCost, expiresAt: lot.expiresAt };
      });
      const receipt = await tx.goodsReceipt.create({ data: { purchaseId, reference: data.reference, lots: { create: lots } }, include: { lots: true } });
      if (order.items.every(item => received.get(item.id)!.eq(item.quantity))) await tx.purchaseOrder.update({ where: { id: order.id }, data: { status: "RECEIVED" } });
      await audit(tx, actor.id, "procurement.receive", purchaseId, { receiptId: receipt.id });
      return receipt;
    });
  }

  async supplierPayment(actor: Actor, purchaseId: string, input: unknown) {
    const data = validate(z.object({ reference: name, amount: money.refine(value => Number(value) > 0) }).strict(), input);
    return this.db.serial(async tx => {
      const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: purchaseId, status: { not: "CANCELLED" } }, include: { payments: true, items: true } });
      const total = order.items.reduce((sum, row) => sum.plus(row.unitCost.mul(row.quantity)), new D(0)).toDecimalPlaces(2);
      const paid = order.payments.reduce((sum, row) => sum.plus(row.amount), new D(data.amount));
      if (paid.gt(total)) throw new ConflictException("The payment exceeds the purchase balance.");
      const payment = await tx.supplierPayment.create({ data: { ...data, purchaseId } });
      await audit(tx, actor.id, "procurement.payment", purchaseId, { paymentId: payment.id });
      return payment;
    });
  }

  async recipe(actor: Actor, input: unknown) {
    const data = validate(z.object({ variantId: id, name, version: units, yieldUnits: units, items: z.array(z.object({ materialId: id, quantity: decimal }).strict()).min(1).max(50) }).strict(), input);
    return this.db.serial(async tx => {
      const { items, ...fields } = data;
      const recipe = await tx.recipe.create({ data: { ...fields, items: { create: items } }, include: { items: true } });
      await audit(tx, actor.id, "production.recipe", recipe.id);
      return recipe;
    });
  }

  async plan(actor: Actor, input: unknown) {
    const data = validate(z.object({ recipeId: id, warehouseId: id, plannedUnits: units }).strict(), input);
    return this.db.serial(async tx => {
      const recipe = await tx.recipe.findUniqueOrThrow({ where: { id: data.recipeId }, include: { items: { include: { material: true } } } });
      await tx.warehouse.findUniqueOrThrow({ where: { id: data.warehouseId, active: true } });
      const items = recipe.items.map(item => ({
        materialId: item.materialId, sku: item.material.sku, name: item.material.name, unit: item.material.unit,
        required: item.quantity.mul(data.plannedUnits).div(recipe.yieldUnits).toDecimalPlaces(4, D.ROUND_UP).toFixed(4),
      }));
      const row = await tx.productionOrder.create({ data: { ...data, recipeSnapshot: { name: recipe.name, version: recipe.version, yieldUnits: recipe.yieldUnits, items } } });
      await audit(tx, actor.id, "production.plan", row.id);
      return row;
    });
  }

  private async consume(tx: Prisma.TransactionClient, warehouseId: string, materialId: string, required: Prisma.Decimal) {
    const now = new Date();
    const lots = await tx.rawMaterialLot.findMany({
      where: { materialId, warehouseId, blocked: false, remaining: { gt: 0 }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" }],
    });
    let remaining = required;
    const consumed: { lotId: string; quantity: Prisma.Decimal; unitCost: Prisma.Decimal }[] = [];
    for (const lot of lots) {
      if (remaining.isZero()) break;
      const quantity = D.min(remaining, lot.remaining);
      const updated = await tx.rawMaterialLot.updateMany({ where: { id: lot.id, remaining: { gte: quantity } }, data: { remaining: { decrement: quantity } } });
      if (!updated.count) throw new ConflictException("Material stock changed. Please retry.");
      consumed.push({ lotId: lot.id, quantity, unitCost: lot.unitCost });
      remaining = remaining.minus(quantity);
    }
    if (remaining.gt(0)) throw new ConflictException("Insufficient eligible raw material: " + materialId);
    return consumed;
  }

  async start(actor: Actor, productionId: string) {
    return this.db.serial(async tx => {
      const production = await tx.productionOrder.findUniqueOrThrow({ where: { id: productionId, status: "PLANNED" } });
      const { items } = validate(z.object({ items: z.array(z.object({ materialId: id, required: decimal })) }), production.recipeSnapshot);
      let cost = new D(0);
      for (const item of items.sort((a, b) => a.materialId.localeCompare(b.materialId))) {
        const consumed = await this.consume(tx, production.warehouseId, item.materialId, new D(item.required));
        for (const lot of consumed) cost = cost.plus(lot.quantity.mul(lot.unitCost));
        await tx.materialConsumption.createMany({ data: consumed.map(row => ({ ...row, productionId })) });
      }
      await audit(tx, actor.id, "production.consume", productionId);
      return tx.productionOrder.update({ where: { id: productionId }, data: { status: "IN_PROGRESS", materialCost: cost.toDecimalPlaces(2) } });
    });
  }

  async complete(actor: Actor, productionId: string, input: unknown) {
    const data = validate(z.object({ units, code: name, expiresAt: date, otherCost: money.default("0") }).strict(), input);
    return this.db.serial(async tx => {
      const production = await tx.productionOrder.findUniqueOrThrow({ where: { id: productionId, status: "IN_PROGRESS" }, include: { recipe: { include: { variant: { include: { product: true } } } } } });
      const now = new Date();
      if (data.expiresAt <= now || data.expiresAt.getTime() - now.getTime() > production.recipe.variant.product.shelfDays * 86400_000) throw new ConflictException("Expiry is outside the product's configured shelf life.");
      const batch = await tx.productBatch.create({ data: { productionId, variantId: production.recipe.variantId, code: data.code, expiresAt: data.expiresAt, producedUnits: data.units, unitCost: production.materialCost.plus(data.otherCost).div(data.units).toDecimalPlaces(4) } });
      await tx.productionOrder.update({ where: { id: productionId }, data: { actualUnits: data.units, otherCost: data.otherCost, status: "INSPECTION" } });
      await audit(tx, actor.id, "production.complete", productionId, { batchId: batch.id });
      return batch;
    });
  }

  async inspect(actor: Actor, batchId: string, input: unknown) {
    const data = validate(z.object({ passed: z.boolean(), notes: text.min(1), packaging: z.array(z.object({ packagingId: id, quantity: decimal }).strict()).max(30).default([]) }).strict(), input);
    return this.db.serial(async tx => {
      const batch = await tx.productBatch.findUniqueOrThrow({ where: { id: batchId, status: "PENDING" }, include: { production: true } });
      const production = batch.production;
      if (!production) throw new ConflictException("A production record is required.");
      if (data.passed && batch.expiresAt <= new Date()) throw new ConflictException("An expired batch cannot be approved.");
      let cost = production.materialCost.plus(production.otherCost);
      if (data.passed) {
        if (!data.packaging.length) throw new ConflictException("Record packaging consumption for an approved batch.");
        for (const entry of data.packaging) {
          const material = await tx.packagingMaterial.findUniqueOrThrow({ where: { id: entry.packagingId } });
          const consumed = await this.consume(tx, production.warehouseId, material.materialId, new D(entry.quantity));
          for (const row of consumed) cost = cost.plus(row.quantity.mul(row.unitCost));
          await tx.packagingConsumption.createMany({ data: consumed.map(row => ({ ...row, productionId: production.id, packagingId: material.id })) });
        }
        const inventory = await tx.inventory.create({ data: { batchId, warehouseId: production.warehouseId, available: batch.producedUnits } });
        await tx.stockMovement.create({ data: { inventoryId: inventory.id, delta: batch.producedUnits, kind: "PRODUCTION", reason: "Approved and packed production", reference: batchId, actorId: actor.id } });
      }
      await tx.qualityCheck.create({ data: { batchId, inspectorId: actor.id, passed: data.passed, notes: data.notes } });
      await tx.productionOrder.update({ where: { id: production.id }, data: { status: "CLOSED" } });
      await audit(tx, actor.id, "production.inspect", batchId, { passed: data.passed });
      return tx.productBatch.update({ where: { id: batchId }, data: { status: data.passed ? "APPROVED" : "REJECTED", unitCost: cost.div(batch.producedUnits).toDecimalPlaces(4) } });
    });
  }
}

@Controller("admin")
@RequirePermission("operations.manage")
export class ManufacturingController {
  constructor(@Inject(Manufacturing) private manufacturing: Manufacturing, @Inject(Database) private db: Database) {}
  @Get("operations/:section") list(@Param("section") section: string, @Query() query: unknown) {
    const { page } = validate(pagination, query);
    const range = { take: 30, skip: (page - 1) * 30 };
    switch (section) {
      case "suppliers": return this.db.supplier.findMany({ ...range, orderBy: { name: "asc" } });
      case "materials": return this.db.rawMaterial.findMany({ ...range, orderBy: { name: "asc" }, include: { category: true, packaging: true } });
      case "material-categories": return this.db.rawMaterialCategory.findMany({ ...range, orderBy: { name: "asc" } });
      case "packaging": return this.db.packagingMaterial.findMany({ ...range, orderBy: { id: "asc" }, include: { material: true } });
      case "purchases": return this.db.purchaseOrder.findMany({ ...range, orderBy: { createdAt: "desc" }, include: { supplier: true, items: { include: { material: true } }, receipts: true, payments: true } });
      case "lots": return this.db.rawMaterialLot.findMany({ ...range, orderBy: { createdAt: "desc" }, include: { material: true, receipt: { include: { purchase: { include: { supplier: true } } } } } });
      case "recipes": return this.db.recipe.findMany({ ...range, orderBy: { id: "desc" }, include: { items: true, variant: true } });
      case "production": return this.db.productionOrder.findMany({ ...range, orderBy: { createdAt: "desc" }, include: { consumption: true, packaging: true, batches: { include: { checks: true } } } });
      case "batches": return this.db.productBatch.findMany({ ...range, orderBy: { manufacturedAt: "desc" }, include: { inventory: true, checks: true, orderItems: true } });
      default: throw new ConflictException("Unknown operations section.");
    }
  }
  @Post("operations/purchases") purchase(@Current() a: Actor, @Body() b: unknown) { return this.manufacturing.purchase(a, b); }
  @Post("operations/purchases/:id/receipt") receipt(@Current() a: Actor, @Param("id") key: string, @Body() b: unknown) { return this.manufacturing.receipt(a, key, b); }
  @Post("operations/purchases/:id/payment") payment(@Current() a: Actor, @Param("id") key: string, @Body() b: unknown) { return this.manufacturing.supplierPayment(a, key, b); }
  @Post("operations/recipes") recipe(@Current() a: Actor, @Body() b: unknown) { return this.manufacturing.recipe(a, b); }
  @Post("operations/production") plan(@Current() a: Actor, @Body() b: unknown) { return this.manufacturing.plan(a, b); }
  @Post("operations/production/:id/start") start(@Current() a: Actor, @Param("id") key: string) { return this.manufacturing.start(a, key); }
  @Post("operations/production/:id/complete") complete(@Current() a: Actor, @Param("id") key: string, @Body() b: unknown) { return this.manufacturing.complete(a, key, b); }
  @Post("operations/batches/:id/inspect") inspect(@Current() a: Actor, @Param("id") key: string, @Body() b: unknown) { return this.manufacturing.inspect(a, key, b); }
}
