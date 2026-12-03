import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

const base = (process.env.E2E_API || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1") + "/";
const owner = process.env.OWNER_EMAIL;
const ownerPassword = process.env.OWNER_PASSWORD;
const password = "Development-test-123!";
type Entity = { id: string; status?: string; number?: number };
async function call<T = Entity>(ctx: APIRequestContext, path: string, data?: unknown, method = data === undefined ? "GET" : "POST") {
  const response = await ctx.fetch(path, { method, data });
  expect(response.ok(), method + " " + path + " " + await response.text()).toBeTruthy();
  return await response.json() as T;
}

test("procurement, FEFO manufacturing, quality, wholesale approval, checkout and shipment", async ({ playwright }) => {
  test.skip(!owner || !ownerPassword, "Owner test account must be seeded.");
  const extraHTTPHeaders = { "X-Nani-Web": "1" };
  const staff = await playwright.request.newContext({ baseURL: base, extraHTTPHeaders });
  const shop = await playwright.request.newContext({ baseURL: base, extraHTTPHeaders });
  const mark = randomUUID().slice(0, 8);
  const future = new Date(Date.now() + 3 * 86400_000).toISOString();
  const email = mark + "@example.test";
  await call(staff, "auth/login", { email: owner, password: ownerPassword, admin: true });
  const variant = (await call<(Entity & { sku: string })[]>(staff, "admin/records/variants")).find(row => row.sku === "DEMO-PAPAD-200")!;
  const warehouse = (await call<Entity[]>(staff, "admin/records/warehouses"))[0];
  const supplier = await call(staff, "admin/records/suppliers", { name: "Supplier " + mark });
  const ingredient = await call(staff, "admin/records/materials", { name: "Test ingredient", sku: "ING-" + mark, unit: "kg" });
  const pack = await call(staff, "admin/records/materials", { name: "Test pouch", sku: "PACK-" + mark, unit: "ea" });
  const packaging = await call(staff, "admin/records/packaging", { materialId: pack.id });
  const purchase = await call<Entity & { items: (Entity & { materialId: string })[] }>(staff, "admin/operations/purchases", {
    reference: "PO-" + mark, supplierId: supplier.id, items: [{ materialId: ingredient.id, quantity: "10", unitCost: "10" }, { materialId: pack.id, quantity: "40", unitCost: "1" }],
  });
  const raw = purchase.items.find(row => row.materialId === ingredient.id)!;
  const packs = purchase.items.find(row => row.materialId === pack.id)!;
  await call(staff, "admin/operations/purchases/" + purchase.id + "/receipt", {
    reference: "GR-" + mark, warehouseId: warehouse.id, lots: [
      { purchaseItemId: raw.id, code: "RAW-LATE-" + mark, quantity: "8", expiresAt: new Date(Date.now() + 5 * 86400_000).toISOString() },
      { purchaseItemId: raw.id, code: "RAW-FIRST-" + mark, quantity: "2", expiresAt: future },
      { purchaseItemId: packs.id, code: "POUCH-" + mark, quantity: "40" },
    ],
  });
  const recipe = await call(staff, "admin/operations/recipes", {
    name: "Test recipe " + mark, variantId: variant.id, version: Date.now() % 100000 + 1, yieldUnits: 10, items: [{materialId: ingredient.id,quantity:"1"}],
  });
  const planned = await call(staff, "admin/operations/production", { recipeId: recipe.id, warehouseId: warehouse.id, plannedUnits: 20 });
  await call(staff, "admin/operations/production/" + planned.id + "/start", {});
  const lots = await call<(Entity & { code: string; remaining: string })[]>(staff, "admin/operations/lots");
  expect(lots.find(lot => lot.code === "RAW-FIRST-" + mark)?.remaining).toBe("0");
  expect(lots.find(lot => lot.code === "RAW-LATE-" + mark)?.remaining).toBe("8");
  const batch = await call(staff, "admin/operations/production/" + planned.id + "/complete", { units: 20, code: "FIN-" + mark, expiresAt: future, otherCost: "5" });
  expect((await call(staff, "admin/operations/batches/" + batch.id + "/inspect", { passed: true, notes: "QA checks passed", packaging: [{ packagingId: packaging.id, quantity: "20" }] })).status).toBe("APPROVED");
  const inventory = (await call<(Entity & { batch: Entity; available: number })[]>(staff, "admin/inventory?q=FIN-" + mark))[0];
  expect(inventory.available).toBe(20);
  await call(staff, "admin/inventory/" + inventory.id + "/adjust", { delta: -1, reason: "QA sample" });
  const movements = await call<{ kind: string; delta: number }[]>(staff, "admin/inventory/" + inventory.id + "/movements");
  expect(movements.map(row => row.delta)).toEqual([-1,20]);

  await call(shop, "auth/register", { name: "Wholesale Tester", email, password });
  await call(shop, "auth/login", { email, password });
  expect((await shop.get("wholesale/prices")).status()).toBe(403);
  const account = await call(shop, "wholesale/applications", { businessName: "Retailer " + mark, address: "12 Trade Road, Pune" });
  await call(staff, "admin/wholesale/applications/" + account.id + "/review", { approved: true });
  expect((await call<Entity[]>(shop, "wholesale/prices")).some(item => item.id === variant.id)).toBeTruthy();
  await call(shop, "wholesale/cart", { variantId: variant.id, quantity: 10 }, "PUT");
  expect((await call<{ quantity: number }[]>(shop, "wholesale/cart"))[0].quantity).toBe(10);
  const quote = await call(shop, "wholesale/quotes", {});
  expect(await call(shop, "wholesale/cart")).toEqual([]);
  await call(staff, "admin/wholesale/quotes/" + quote.id + "/offer", { expiresAt: future });
  const address = await call(shop, "account/addresses", { name: "Wholesale Tester", phone: "9999911111", line1: "12 Trade Road", city: "Pune", state: "Maharashtra", postalCode: "411001" });
  const checkout = { addressId: address.id, requestKey: randomUUID(), quoteId: quote.id, method: "SIMULATOR" };
  const order = await call(shop,"checkout",checkout);
  expect(order.status).toBe("PENDING_PAYMENT");
  expect((await call(shop,"checkout",checkout)).id).toBe(order.id);
  await call(shop,"orders/" + order.id + "/payments/simulate",{outcome:"failure"});
  expect((await call<Entity & { payment: { status: string } }>(shop,"orders/" + order.id)).payment.status).toBe("FAILED");
  await call(shop,"orders/" + order.id + "/payments/simulate",{outcome:"success"});
  expect((await call(shop,"orders/" + order.id)).status).toBe("CONFIRMED");
  expect((await staff.patch("admin/orders/" + order.id,{data:{status:"DELIVERED"}})).status()).toBe(409);
  await call(staff,"admin/orders/" + order.id,{status:"PROCESSING"},"PATCH");
  await call(staff,"admin/orders/" + order.id,{status:"READY"},"PATCH");
  await call(staff,"admin/orders/" + order.id + "/shipment/manual",{carrier:"Test Carrier",awb:"AWB-" + mark});
  await call(staff,"admin/orders/" + order.id,{status:"DISPATCHED"},"PATCH");
  expect((await shop.post("orders/" + order.id + "/cancel-request")).status()).toBe(409);
  await call(staff,"admin/orders/" + order.id,{status:"DELIVERED"},"PATCH");
  const delivered = await call<Entity & { shipment: { awb: string } }>(shop,"orders/" + order.id);
  expect(delivered.status).toBe("DELIVERED");
  expect(delivered.shipment.awb).toBe("AWB-" + mark);
  await staff.dispose();
  await shop.dispose();
});
