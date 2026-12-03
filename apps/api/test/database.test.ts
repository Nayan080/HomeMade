import "reflect-metadata";
import { strict as assert } from "node:assert";
import { createHmac, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { Actor } from "../src/auth";
import { Commerce } from "../src/commerce";
import { loadConfig } from "../src/config";
import { Database } from "../src/db";
import { Payments } from "../src/payments";

const enabled = process.env.TEST_DATABASE === "1";
test("concurrent checkout, duplicate signed webhooks and refund retry preserve stock and payment state", { skip: !enabled }, async context => {
  const config = loadConfig();
  const signingSecret = randomUUID();
  config.RAZORPAY_KEY_ID = "test-key-not-used-for-network";
  config.RAZORPAY_WEBHOOK_SECRET = signingSecret;
  const db = new Database();
  const commerce = new Commerce(db, config);
  const payments = new Payments(db, config);
  const suffix = randomUUID();
  try {
    const warehouse = await db.warehouse.create({data:{code:"QA-"+suffix,name:"QA warehouse"}});
    const category = await db.productCategory.create({data:{name:"QA category",slug:"qa-"+suffix}});
    const product = await db.product.create({data:{categoryId:category.id,name:"Stock race",slug:"qa-"+suffix,description:"Integration fixture",published:true}});
    const variant = await db.productVariant.create({data:{sku:"QA-"+suffix,productId:product.id,label:"100 g",grams:100,retail:"20",mrp:"22"}});
    const batch = await db.productBatch.create({data:{variantId:variant.id,code:"VALID-"+suffix,status:"APPROVED",expiresAt:new Date(Date.now()+86_400_000),producedUnits:1,unitCost:"2"}});
    await db.inventory.create({data:{warehouseId:warehouse.id,batchId:batch.id,available:1}});
    const rejected = await db.productBatch.create({data:{variantId:variant.id,code:"REJECTED-"+suffix,status:"REJECTED",expiresAt:new Date(Date.now()+3600_000),producedUnits:40,unitCost:"2"}});
    const expired = await db.productBatch.create({data:{variantId:variant.id,code:"EXPIRED-"+suffix,status:"APPROVED",manufacturedAt:new Date(Date.now()-86_400_000),expiresAt:new Date(Date.now()-3600_000),producedUnits:40,unitCost:"2"}});
    await db.inventory.createMany({data:[rejected,expired].map(row=>({warehouseId:warehouse.id,batchId:row.id,available:40}))});
    const carts = await Promise.all(["first","second"].map(async label=>{
      const user = await db.user.create({data:{email:label+"-"+suffix+"@example.test",name:"Integration test user",passwordHash:"unusable-fixture-hash"}});
      const address = await db.address.create({data:{userId:user.id,name:user.name,phone:"9999911111",line1:"12 QA Lane",city:"Pune",state:"Maharashtra",postalCode:"411001"}});
      const actor: Actor = {id:user.id,email:user.email,name:user.name,verifiedAt:new Date(),permissions:[]};
      await commerce.setCart(user.id,{variantId:variant.id,quantity:1});
      return {actor,address};
    }));
    const placed = await Promise.allSettled(carts.map(({actor,address})=>commerce.place(actor,{addressId:address.id,method:"RAZORPAY",requestKey:randomUUID()})));
    const successful = placed.filter(row=>row.status==="fulfilled");
    assert.equal(successful.length,1);
    const order = successful[0].value;
    const allocations = await db.orderItemBatch.findMany({where:{item:{orderId:order.id}}});
    assert.equal(allocations.length,1);
    assert.equal(allocations[0].batchId,batch.id);
    const providerOrderId = "provider-order-"+suffix;
    const providerPaymentId = "provider-payment-"+suffix;
    await db.payment.update({where:{orderId:order.id},data:{providerOrderId}});
    const payload = Buffer.from(JSON.stringify({event:"payment.captured",payload:{payment:{entity:{id:providerPaymentId,order_id:providerOrderId,status:"captured",amount:order.total.mul(100).toNumber(),currency:"INR"}}}}));
    const signature = createHmac("sha256",signingSecret).update(payload).digest("hex");
    await Promise.all([payments.webhook(payload,signature,suffix),payments.webhook(payload,signature,suffix)]);
    assert.equal(await db.paymentWebhookEvent.count({where:{id:suffix}}),1);
    assert.equal(await db.orderStatusHistory.count({where:{orderId:order.id,status:"CONFIRMED"}}),1);
    assert.equal(await db.invoice.count({where:{orderId:order.id}}),1);
    assert.equal(await db.paymentAttempt.count({ where: { providerId: providerPaymentId } }), 1);
    assert.equal((await db.payment.findUniqueOrThrow({where:{orderId:order.id}})).status,"CAPTURED");
    await assert.rejects(payments.webhook(payload,"0".repeat(64),"invalid-"+suffix));

    await db.serial(tx => commerce.changeStatus(tx, order.id, "CANCELLED", order.userId));
    assert.equal((await db.inventory.findFirstOrThrow({ where: { batchId: batch.id } })).available, 1);
    const attempts: string[] = [];
    context.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
      attempts.push(new Headers(options.headers).get("X-Refund-Idempotency") ?? "");
      if (attempts.length === 1) throw new Error("Simulated provider timeout");
      return Response.json({ id: "refund-" + suffix, status: "processed" });
    });
    const refundActor = carts.find(row => row.actor.id === order.userId)!.actor;
    await assert.rejects(payments.refund(refundActor, order.id, { reason: "QA refund" }));
    assert.equal((await db.payment.findUniqueOrThrow({ where: { orderId: order.id } })).status, "REFUND_PENDING");
    const refund = await payments.refund(refundActor, order.id, { reason: "QA retry" });
    assert.equal(refund.status, "processed");
    assert.deepEqual(attempts, [refund.id, refund.id]);
    assert.equal(await db.refund.count({ where: { payment: { orderId: order.id } } }), 1);
    assert.equal(await db.notification.count({ where: { userId: order.userId, subject: "Your refund was processed" } }), 1);
  } finally {
    await db.$disconnect();
  }
});
