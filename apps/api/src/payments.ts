import { BadGatewayException, BadRequestException, Body, ConflictException, Controller, ForbiddenException, Headers, Inject, Injectable, Param, Post, RawBodyRequest, Req, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { z } from "zod";
import { Current, Public, RequirePermission, type Actor } from "./auth";
import { CONFIG, type Config } from "./config";
import { getSettings } from "./commerce";
import { audit, Database } from "./db";
import { id, name, validate } from "./validation";

export function secretEquals(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export function signed(input: string | Buffer, signature: string, secret: string) {
  return !!secret && /^[a-f0-9]{64}$/.test(signature) && secretEquals(createHmac("sha256", secret).update(input).digest("hex"), signature);
}
const providerPayment = z.object({
  id, order_id: id, status: z.string(), amount: z.number().int().nonnegative(), currency: z.string(),
});
const callback = z.object({ razorpay_order_id: id, razorpay_payment_id: id, razorpay_signature: z.string().length(64) }).strict();
const minor = (amount: Prisma.Decimal) => amount.mul(100).toNumber();

@Injectable()
export class Payments {
  constructor(@Inject(Database) private db: Database, @Inject(CONFIG) private env: Config) {}

  private async request(route: string, body?: unknown, headers?: Record<string, string>): Promise<unknown> {
    if (!this.env.RAZORPAY_KEY_ID) throw new ServiceUnavailableException("Online payment is unavailable.");
    let response: Response;
    try {
      response = await fetch("https://api.razorpay.com/v1/" + route, {
        method: body === undefined ? "GET" : "POST",
        headers: { Authorization: "Basic " + Buffer.from(this.env.RAZORPAY_KEY_ID + ":" + this.env.RAZORPAY_KEY_SECRET).toString("base64"), "Content-Type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new BadGatewayException("The payment provider could not be reached.");
    }
    if (!response.ok) throw new BadGatewayException("The payment provider returned an error.");
    return response.json();
  }

  async start(actor: Actor, orderId: string) {
    const payment = await this.db.payment.findFirstOrThrow({ where: { orderId, method: "RAZORPAY", order: { userId: actor.id, status: "PENDING_PAYMENT", paymentDueAt: { gt: new Date() } } }, include: { order: true } });
    let providerOrderId = payment.providerOrderId;
    if (!providerOrderId) {
      const marker = "creating:" + Date.now();
      const claim = await this.db.payment.updateMany({
        where: { id: payment.id, providerOrderId: null, reference: null, order: { status: "PENDING_PAYMENT" } },
        data: { reference: marker },
      });
      if (!claim.count) throw new ConflictException("Payment setup is already in progress. Check this order again shortly.");
      const order = z.object({ id }).parse(await this.request("orders", { amount: minor(payment.amount), currency: payment.order.currency, receipt: orderId }));
      providerOrderId = order.id;
      await this.db.payment.update({ where: { id: payment.id }, data: { providerOrderId, reference: null } });
    }
    return { providerOrderId, key: this.env.RAZORPAY_KEY_ID, amount: minor(payment.amount), currency: payment.order.currency };
  }

  private async capture(tx: Prisma.TransactionClient, orderId: string, providerId?: string) {
    const payment = await tx.payment.findUniqueOrThrow({ where: { orderId }, include: { order: true } });
    if (["CAPTURED", "REFUND_PENDING", "REFUNDED"].includes(payment.status)) {
      if (providerId && payment.providerPaymentId !== providerId) throw new ConflictException("A different payment is already attached.");
      return;
    }
    if (!["PENDING_PAYMENT", "CANCELLED"].includes(payment.order.status)) throw new ConflictException("This order is not awaiting online payment.");
    await tx.payment.update({ where: { id: payment.id }, data: { status: "CAPTURED", providerPaymentId: providerId, capturedAt: new Date() } });
    const settings = await getSettings(tx);
    if (payment.order.status === "CANCELLED") {
      await tx.auditLog.create({ data: { action: "payment.late-capture", entityId: orderId } });
      return;
    }
    await tx.order.update({ where: { id: orderId }, data: { status: "CONFIRMED", history: { create: { status: "CONFIRMED" } }, invoice: { create: { sellerSnapshot: settings } } } });
    await tx.notification.create({ data: { userId: payment.order.userId, subject: "Your payment is confirmed", body: "We received payment for order " + payment.order.numberPrefix + payment.order.number + "." } });
  }

  private async applyProvider(tx: Prisma.TransactionClient, event: z.infer<typeof providerPayment>) {
    const payment = await tx.payment.findUnique({ where: { providerOrderId: event.order_id }, include: { order: true } });
    if (!payment || !payment.amount.mul(100).eq(event.amount) || payment.order.currency !== event.currency) throw new ConflictException("Payment details do not match a stored order.");
    const attempt = await tx.paymentAttempt.findUnique({ where: { providerId: event.id } });
    if (attempt && attempt.paymentId !== payment.id) throw new ConflictException("Payment attempt is linked to another order.");
    if (attempt?.status !== "captured") await tx.paymentAttempt.upsert({
      where: { providerId: event.id },
      create: { providerId: event.id, paymentId: payment.id, status: event.status, amount: payment.amount },
      update: { status: event.status },
    });
    if (event.status === "captured") await this.capture(tx, payment.orderId, event.id);
    else if (event.status === "failed") await tx.payment.updateMany({ where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "FAILED" } });
  }

  async verify(actor: Actor, orderId: string, input: unknown) {
    const data = validate(callback, input);
    const payment = await this.db.payment.findFirstOrThrow({ where: { orderId, method: "RAZORPAY", order: { userId: actor.id } } });
    if (payment.providerOrderId !== data.razorpay_order_id || !signed(data.razorpay_order_id + "|" + data.razorpay_payment_id, data.razorpay_signature, this.env.RAZORPAY_KEY_SECRET)) throw new ForbiddenException("Payment signature is invalid.");
    const provider = providerPayment.parse(await this.request("payments/" + encodeURIComponent(data.razorpay_payment_id)));
    if (provider.id !== data.razorpay_payment_id || provider.order_id !== payment.providerOrderId) throw new ConflictException("Payment details do not match.");
    await this.db.serial(tx => this.applyProvider(tx, provider));
    return { status: provider.status };
  }

  async reconcile(actor: Actor, orderId: string) {
    const payment = await this.db.payment.findFirstOrThrow({ where: { orderId, method: "RAZORPAY" } });
    let providerId = payment.providerOrderId;
    if (!providerId) {
      const found = z.object({ items: z.array(z.object({ id, receipt: z.string().nullable().optional() })) }).parse(await this.request("orders?receipt=" + encodeURIComponent(orderId)));
      providerId = found.items.find(row => row.receipt === orderId)?.id ?? null;
      if (!providerId) {
        if (payment.reference?.startsWith("creating:") && Date.now() - Number(payment.reference.slice(9)) > 120_000) {
          await this.db.payment.updateMany({ where: { id: payment.id, reference: payment.reference, providerOrderId: null }, data: { reference: null } });
        }
        return { reconciled: false };
      }
      await this.db.payment.update({ where: { id: payment.id }, data: { providerOrderId: providerId, reference: null } });
    }
    const found = z.object({ items: z.array(providerPayment) }).parse(await this.request("orders/" + encodeURIComponent(providerId) + "/payments"));
    const relevant = found.items.find(item => item.status === "captured") ?? found.items.find(item => item.status === "failed");
    await this.db.serial(async tx => {
      if (relevant?.order_id === providerId) await this.applyProvider(tx, relevant);
      await audit(tx, actor.id, "payment.reconcile", orderId);
    });
    return { reconciled: !!relevant };
  }

  async simulate(actor: Actor, orderId: string, input: unknown) {
    if (this.env.NODE_ENV === "production" || this.env.ENABLE_PAYMENT_SIMULATOR !== "true") throw new ForbiddenException();
    const { outcome } = validate(z.object({ outcome: z.enum(["success", "failure"]) }).strict(), input);
    await this.db.serial(async tx => {
      const payment = await tx.payment.findFirstOrThrow({ where: { orderId, method: "SIMULATOR", order: { userId: actor.id, status: "PENDING_PAYMENT", paymentDueAt: { gt: new Date() } } } });
      if (outcome === "success") await this.capture(tx, orderId);
      else await tx.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
    });
    return { ok: true };
  }

  async webhook(raw: Buffer | undefined, signature: string, eventId: string) {
    if (!raw || !signed(raw, signature ?? "", this.env.RAZORPAY_WEBHOOK_SECRET)) throw new ForbiddenException();
    const event = validate(z.object({ event: name, payload: z.record(z.unknown()) }), JSON.parse(raw.toString("utf8")));
    const key = validate(id, eventId);
    return this.db.serial(async tx => {
      const count = await tx.paymentWebhookEvent.createMany({ data: [{ id: key, type: event.event }], skipDuplicates: true });
      if (!count.count) return { ok: true };
      if (event.event === "payment.captured" || event.event === "payment.failed") {
        const entity = validate(z.object({ entity: providerPayment }), event.payload.payment).entity;
        const known = await tx.payment.findUnique({ where: { providerOrderId: entity.order_id }, select: { id: true } });
        if (known) await this.applyProvider(tx, entity);
        else throw new ConflictException("The provider order is not linked yet.");
      }
      if (event.event === "refund.processed" || event.event === "refund.failed") {
        const refund = validate(z.object({ entity: z.object({ id, payment_id: id, amount: z.number().int().positive() }) }), event.payload.refund).entity;
        const row = await tx.refund.findUnique({ where: { providerId: refund.id }, include: { payment: true } });
        if (!row || row.payment.providerPaymentId !== refund.payment_id || minor(row.amount) !== refund.amount) throw new ConflictException("The provider refund is not linked yet.");
        if (row.status !== "processed") {
          const processed = event.event === "refund.processed";
          await tx.refund.update({ where: { id: row.id }, data: { status: processed ? "processed" : "failed" } });
          await tx.payment.update({ where: { id: row.paymentId }, data: { status: processed ? "REFUNDED" : "CAPTURED" } });
          if (processed) {
            const order = await tx.order.findUniqueOrThrow({ where: { id: row.payment.orderId } });
            await tx.notification.create({ data: { userId: order.userId, subject: "Your refund was processed", body: "The refund for order " + order.number + " was processed." } });
          }
        }
      }
      return { ok: true };
    });
  }

  async refund(actor: Actor, orderId: string, input: unknown) {
    const { reason } = validate(z.object({ reason: name }).strict(), input);
    const pair = await this.db.serial(async tx => {
      const payment = await tx.payment.findFirstOrThrow({ where: { orderId, method: "RAZORPAY", order: { status: "CANCELLED" } } });
      if (!payment.providerPaymentId) throw new BadRequestException("No captured Razorpay payment is attached.");
      const pending = await tx.refund.findFirst({ where: { paymentId: payment.id, status: "requesting" } });
      if (pending) return { payment, refund: pending };
      if (payment.status !== "CAPTURED") throw new ConflictException("This payment cannot be refunded now.");
      const refund = await tx.refund.create({ data: { paymentId: payment.id, amount: payment.amount, status: "requesting", reason } });
      await tx.payment.update({ where: { id: payment.id }, data: { status: "REFUND_PENDING" } });
      await audit(tx, actor.id, "payment.refund", orderId, { refundId: refund.id });
      return { payment, refund };
    });
    const result = z.object({ id, status: z.string() }).parse(await this.request("payments/" + encodeURIComponent(pair.payment.providerPaymentId!) + "/refund", {
      amount: minor(pair.refund.amount), receipt: pair.refund.id, notes: { reason: pair.refund.reason },
    }, { "X-Refund-Idempotency": pair.refund.id }));
    return this.db.serial(async tx => {
      const current = await tx.refund.findUniqueOrThrow({ where: { id: pair.refund.id } });
      if (current.status === "processed") return current;
      const refund = await tx.refund.update({ where: { id: pair.refund.id }, data: { providerId: result.id, status: result.status } });
      if (result.status === "processed" || result.status === "failed") await tx.payment.update({ where: { id: pair.payment.id }, data: { status: result.status === "processed" ? "REFUNDED" : "CAPTURED" } });
      if (result.status === "processed") {
        const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
        await tx.notification.create({ data: { userId: order.userId, subject: "Your refund was processed", body: "The refund for order " + order.numberPrefix + order.number + " was processed." } });
      }
      return refund;
    });
  }

  async record(actor: Actor, orderId: string, input: unknown) {
    const { reference } = validate(z.object({ reference: name }).strict(), input);
    return this.db.serial(async tx => {
      const payment = await tx.payment.findFirstOrThrow({ where: { orderId, status: "PENDING", method: { in: ["COD", "TERMS"] }, order: { status: { notIn: ["PENDING_PAYMENT", "CANCELLED"] } } } });
      await audit(tx, actor.id, "payment.record", orderId);
      return tx.payment.update({ where: { id: payment.id }, data: { reference, status: "CAPTURED", capturedAt: new Date() } });
    });
  }
}

@Controller()
export class PaymentController {
  constructor(@Inject(Payments) private payments: Payments) {}
  @Post("orders/:id/payments/start") start(@Current() actor: Actor, @Param("id") key: string) { return this.payments.start(actor, key); }
  @Post("orders/:id/payments/verify") verify(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) { return this.payments.verify(actor, key, input); }
  @Post("orders/:id/payments/simulate") simulate(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) { return this.payments.simulate(actor, key, input); }
  @RequirePermission("orders.manage") @Post("admin/orders/:id/reconcile") reconcile(@Current() actor: Actor, @Param("id") key: string) { return this.payments.reconcile(actor, key); }
  @RequirePermission("orders.manage") @Post("admin/orders/:id/refund") refund(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) { return this.payments.refund(actor, key, input); }
  @RequirePermission("orders.manage") @Post("admin/orders/:id/payment") record(@Current() actor: Actor, @Param("id") key: string, @Body() input: unknown) { return this.payments.record(actor, key, input); }
  @Public() @Post("webhooks/razorpay") webhook(@Req() req: RawBodyRequest<Request>, @Headers("x-razorpay-signature") signature: string, @Headers("x-razorpay-event-id") event: string) { return this.payments.webhook(req.rawBody, signature, event); }
}
