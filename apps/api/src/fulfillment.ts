import { BadGatewayException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, Inject, Injectable, Param, Post, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { Current, Public, RequirePermission, type Actor } from "./auth";
import { CONFIG, type Config } from "./config";
import { Commerce } from "./commerce";
import { audit, Database } from "./db";
import { secretEquals } from "./payments";
import { address, https, id, name, validate } from "./validation";

@Injectable()
export class Shipping {
  private token?: { value: string; expiresAt: number };
  constructor(@Inject(Database) private db: Database, @Inject(Commerce) private commerce: Commerce, @Inject(CONFIG) private config: Config) {}

  private async request(route: string, body?: unknown, authorization?: string): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch("https://apiv2.shiprocket.in/v1/external/" + route, {
        method: body === undefined ? "GET" : "POST",
        headers: { "Content-Type": "application/json", ...(authorization && { Authorization: "Bearer " + authorization }) },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw new BadGatewayException("Shiprocket could not be reached.");
    }
    if (response.status === 401) this.token = undefined;
    if (!response.ok) throw new BadGatewayException("Shiprocket returned an error.");
    return response.json();
  }
  private async authenticate() {
    if (!this.config.SHIPROCKET_EMAIL) throw new ServiceUnavailableException("Shiprocket is unavailable. Record a manual shipment.");
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    const result = z.object({ token: z.string().min(1) }).parse(await this.request("auth/login", { email: this.config.SHIPROCKET_EMAIL, password: this.config.SHIPROCKET_PASSWORD }));
    this.token = { value: result.token, expiresAt: Date.now() + 3600_000 };
    return result.token;
  }

  async manual(actor: Actor, orderId: string, input: unknown) {
    const data = validate(z.object({ carrier: name, awb: id, trackingUrl: https.optional() }).strict(), input);
    return this.db.serial(async tx => {
      await tx.order.findUniqueOrThrow({ where: { id: orderId, status: { in: ["READY", "DISPATCHED"] } } });
      const existing = await tx.shipment.findUnique({ where: { orderId } });
      if (existing && existing.provider !== "MANUAL") throw new ConflictException("This order already has a provider shipment.");
      const row = await tx.shipment.upsert({ where: { orderId }, update: data, create: { ...data, orderId, status: "CREATED", provider: "MANUAL" } });
      await audit(tx, actor.id, "shipment.manual", orderId);
      return row;
    });
  }

  async book(actor: Actor, orderId: string, input: unknown) {
    const dimensions = validate(z.object({ length: z.number().positive().max(150), breadth: z.number().positive().max(150), height: z.number().positive().max(150), weight: z.number().positive().max(50) }).strict(), input);
    const auth = await this.authenticate();
    const order = await this.db.order.findUniqueOrThrow({ where: { id: orderId, status: "READY" }, include: { user: { select: { email: true } }, shipment: true, payment: true, items: true } });
    if (order.shipment?.providerShipmentId) return order.shipment;
    if (order.shipment) throw new ConflictException("A shipment is already recorded or awaiting provider reconciliation.");
    const delivery = address.parse(order.shippingAddress);
    const billing = address.parse(order.billingAddress);
    if (order.method === "TERMS" && order.payment?.status !== "CAPTURED") throw new ConflictException("Use a manual shipment for unpaid payment terms.");
    await this.db.shipment.create({ data: { orderId, provider: "SHIPROCKET", carrier: "Shiprocket", status: "BOOKING" } });
    const result = z.object({ shipment_id: z.union([z.number(), z.string()]), awb_code: z.union([z.string(), z.number()]).nullable().optional(), courier_name: z.string().nullable().optional() }).parse(await this.request("orders/create/adhoc", {
      order_id: orderId, order_date: order.createdAt.toISOString().slice(0,16).replace("T"," "), pickup_location: this.config.SHIPROCKET_PICKUP_LOCATION,
      billing_customer_name: billing.name, billing_last_name: "", billing_address: billing.line1, billing_address_2: billing.line2, billing_city: billing.city,
      billing_pincode: billing.postalCode, billing_state: billing.state, billing_country: "India", billing_email: order.user.email, billing_phone: billing.phone.replace(/\D/g, "").slice(-10),
      shipping_is_billing: JSON.stringify(delivery) === JSON.stringify(billing), shipping_customer_name: delivery.name, shipping_last_name: "", shipping_address: delivery.line1,
      shipping_address_2: delivery.line2, shipping_city: delivery.city, shipping_pincode: delivery.postalCode, shipping_state: delivery.state, shipping_country: "India",
      shipping_email: order.user.email, shipping_phone: delivery.phone.replace(/\D/g, "").slice(-10),
      order_items: order.items.map(item => ({ name: item.productName, sku: item.sku, units: item.quantity, selling_price: item.unitPrice.toFixed(2), hsn: item.hsn })),
      payment_method: order.method === "COD" && order.payment?.status !== "CAPTURED" ? "COD" : "Prepaid",
      sub_total: order.subtotal.toFixed(2), total_discount: order.discount.toFixed(2), shipping_charges: order.shipping.toFixed(2), ...dimensions,
    }, auth));
    const awb = result.awb_code ? String(result.awb_code) : undefined;
    return this.db.serial(async tx => {
      const row = await tx.shipment.update({ where: { orderId }, data: { providerShipmentId: String(result.shipment_id), awb, carrier: result.courier_name ?? "Shiprocket", status: "CREATED" } });
      await audit(tx, actor.id, "shipment.book", orderId);
      return row;
    });
  }

  async providerAction(actor: Actor, key: string, action: "label" | "tracking" | "awb", input?: unknown) {
    const shipment = await this.db.shipment.findFirstOrThrow({ where: { orderId: key, provider: "SHIPROCKET", providerShipmentId: { not: null } } });
    const auth = await this.authenticate();
    const shipmentId = Number(shipment.providerShipmentId);
    if (!Number.isSafeInteger(shipmentId) || shipmentId <= 0) throw new ConflictException("Invalid Shiprocket shipment ID.");
    if (action === "tracking") return this.request("courier/track/shipment/" + shipmentId, undefined, auth);
    if (action === "label") {
      if (!shipment.awb) throw new ConflictException("Assign an airway bill before generating a label.");
      return this.request("courier/generate/label", { shipment_id: [shipmentId] }, auth);
    }
    const { courierId } = validate(z.object({ courierId: z.number().int().positive().optional() }).strict(), input);
    const result = z.object({ response: z.object({ data: z.object({ awb_code: z.union([z.string(), z.number()]), courier_name: z.string().optional() }) }) }).parse(
      await this.request("courier/assign/awb", { shipment_id: shipmentId, courier_id: courierId }, auth));
    return this.db.serial(async tx => {
      await audit(tx, actor.id, "shipment.awb", key);
      return tx.shipment.update({ where: { id: shipment.id }, data: { awb: String(result.response.data.awb_code), carrier: result.response.data.courier_name ?? shipment.carrier } });
    });
  }

  async webhook(secret: string, input: unknown) {
    if (!this.config.SHIPROCKET_WEBHOOK_SECRET || !secretEquals(secret ?? "", this.config.SHIPROCKET_WEBHOOK_SECRET)) throw new ForbiddenException();
    const event = validate(z.object({ awb: z.union([z.string().min(1).max(80), z.number()]), current_status: name, current_timestamp: z.string().max(100).optional(), shipment_status: name.optional(), shipment_status_id: z.coerce.number().optional() }), input);
    const eventKey = createHash("sha256").update(JSON.stringify(event)).digest("hex");
    return this.db.serial(async tx => {
      const shipment = await tx.shipment.findFirst({ where: { awb: String(event.awb), provider: "SHIPROCKET" }, include: { order: true } });
      if (!shipment) throw new ConflictException("The tracking number is not linked yet.");
      const status = (event.shipment_status ?? event.current_status).toUpperCase().replace(/[ -]/g, "_");
      const result = await tx.shipmentEvent.createMany({ skipDuplicates: true, data: [{ shipmentId: shipment.id, eventKey, status }] });
      if (result.count && shipment.status !== "DELIVERED") {
        await tx.shipment.update({ where: { id: shipment.id }, data: { status } });
        const shipped = ["SHIPPED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(status);
        if (shipped && shipment.order.status === "READY") {
          const unsafe = await tx.orderItemBatch.findFirst({ where: { item: { orderId: shipment.orderId }, OR: [{ batch: { status: { not: "APPROVED" } } }, { batch: { expiresAt: { lte: new Date() } } }] } });
          if (unsafe) await tx.auditLog.create({ data: { action: "shipment.ineligible-allocation", entityId: shipment.orderId } });
          else await this.commerce.changeStatus(tx, shipment.orderId, "DISPATCHED");
        }
        const current = await tx.order.findUniqueOrThrow({ where: { id: shipment.orderId } });
        if (status === "DELIVERED" && current.status === "DISPATCHED") await this.commerce.changeStatus(tx, shipment.orderId, "DELIVERED");
      }
      return { ok: true };
    });
  }
}

@Controller()
export class FulfillmentController {
  constructor(@Inject(Shipping) private shipping: Shipping, @Inject(CONFIG) private config: Config, @Inject(Database) private db: Database) {}

  @Post("admin/orders/:id/shipment/manual") @RequirePermission("orders.manage")
  manual(@Current() actor: Actor, @Param("id") key: string, @Body() b: unknown) { return this.shipping.manual(actor, key, b); }
  @Post("admin/orders/:id/shipment/book") @RequirePermission("orders.manage")
  book(@Current() actor: Actor, @Param("id") key: string, @Body() b: unknown) { return this.shipping.book(actor, key, b); }
  @Post("admin/orders/:id/shipment/awb") @RequirePermission("orders.manage")
  awb(@Current() actor: Actor, @Param("id") key: string, @Body() b: unknown) { return this.shipping.providerAction(actor, key, "awb", b); }
  @Post("admin/orders/:id/shipment/label") @RequirePermission("orders.manage")
  label(@Current() actor: Actor, @Param("id") key: string) { return this.shipping.providerAction(actor, key, "label"); }
  @Get("admin/orders/:id/shipment/tracking") @RequirePermission("orders.manage")
  tracking(@Current() actor: Actor, @Param("id") key: string) { return this.shipping.providerAction(actor, key, "tracking"); }
  @Post("webhooks/shiprocket") @Public()
  webhook(@Headers("x-api-key") secret: string, @Body() input: unknown) { return this.shipping.webhook(secret, input); }

  @Post("admin/images") @RequirePermission("catalog.manage")
  async image(@Current() actor: Actor, @Body() input: unknown) {
    if (!this.config.CLOUDINARY_CLOUD_NAME) throw new ServiceUnavailableException("Image upload is unavailable. Enter an HTTPS image URL instead.");
    const { image } = validate(z.object({ image: z.string().max(2_850_000).regex(/^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/) }).strict(), input);
    const imageType = image.slice(11, image.indexOf(";"));
    const bytes = Buffer.from(image.split(",")[1], "base64");
    const valid = imageType === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      : imageType === "jpeg" ? bytes.subarray(0, 3).equals(Buffer.from([255,216,255]))
      : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    if (!valid || bytes.length > 2_000_000) throw new ConflictException("Use a valid PNG, JPEG, or WebP image under 2 MB.");
    const timestamp = String(Math.floor(Date.now() / 1000));
    const publicId = "nanis-nuskha/" + randomUUID();
    const signature = createHash("sha1").update("public_id=" + publicId + "&timestamp=" + timestamp + this.config.CLOUDINARY_API_SECRET).digest("hex");
    const data = new FormData();
    data.set("file", image);
    data.set("public_id", publicId);
    data.set("timestamp", timestamp);
    data.set("api_key", this.config.CLOUDINARY_API_KEY);
    data.set("signature", signature);
    const response = await fetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(this.config.CLOUDINARY_CLOUD_NAME) + "/image/upload", { method: "POST", body: data, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new BadGatewayException("Cloudinary returned an upload error.");
    const returned = z.object({ secure_url: https }).parse(await response.json());
    await audit(this.db, actor.id, "image.upload", publicId);
    return { url: returned.secure_url };
  }
}
