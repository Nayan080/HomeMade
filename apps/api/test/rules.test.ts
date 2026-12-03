import "reflect-metadata";
import { strict as assert } from "node:assert";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { csvCell } from "../src/admin";
import { businessSettings, inclusiveTax, methods, stockEligibility, transitions } from "../src/commerce";
import type { Config } from "../src/config";
import { signed } from "../src/payments";
import { address, https, validate } from "../src/validation";

test("HTTPS validation safely falls through to the local asset path alternative", () => {
  const image = https.or(z.string().startsWith("/"));
  assert.equal(image.parse("/heritage-snacks.webp"), "/heritage-snacks.webp");
  assert.equal(https.safeParse("bad URL").success, false);
  assert.equal(https.safeParse("http://example.com/photo.webp").success, false);
  assert.equal(https.safeParse("https://example.com/photo.webp").success, true);
});

test("tax is extracted from the discounted, tax-inclusive sale amount with Decimal arithmetic", () => {
  assert.equal(inclusiveTax(new Prisma.Decimal("99.99"), new Prisma.Decimal("18")).toFixed(2), "15.25");
  assert.equal(inclusiveTax(new Prisma.Decimal("149.00"), new Prisma.Decimal("0")).toFixed(2), "0.00");
});

test("production never advertises development payment simulation", () => {
  const settings = businessSettings.parse({ codEnabled: true });
  const configuration = { NODE_ENV: "production", ENABLE_PAYMENT_SIMULATOR: "true", RAZORPAY_KEY_ID: "" } as Config;
  assert.deepEqual(methods(settings, configuration), ["COD"]);
});

test("stock eligibility is restricted to approved, unexpired batches", () => {
  const checkAt = new Date("2026-12-03T00:00:00.000Z");
  assert.deepEqual(stockEligibility(checkAt), { status: "APPROVED", expiresAt: { gt: checkAt } });
});

test("order transitions bar cancellation after dispatch and status rewinds", () => {
  assert.deepEqual(transitions.DISPATCHED, ["DELIVERED"]);
  assert.deepEqual(transitions.READY, ["DISPATCHED", "CANCELLED"]);
  assert.equal(transitions.DELIVERED, undefined);
});

test("webhook verification requires the exact signed raw payload and configured secret", () => {
  const body = Buffer.from('{"event":"payment.captured"}');
  const key = "a test-only signing secret";
  const signature = createHmac("sha256", key).update(body).digest("hex");
  assert.equal(signed(body, signature, key), true);
  assert.equal(signed(Buffer.concat([body, Buffer.from(" ")]), signature, key), false);
  assert.equal(signed(body, signature, ""), false);
  assert.equal(signed(body, "not a signature", key), false);
});

test("CSV fields neutralize spreadsheet formulas and quote embedded separators", () => {
  assert.equal(csvCell(" =2+2"), "\"' =2+2\"");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});

test("address validation rejects unknown fields and malformed PIN codes", () => {
  const valid = { name: "Test customer", phone: "9999911111", line1: "12 Main Road", city: "Pune", state: "Maharashtra", postalCode: "411001" };
  assert.equal(validate(address, valid).country, "IN");
  assert.throws(() => validate(address, { ...valid, postalCode: "bad" }));
  assert.throws(() => validate(address, { ...valid, userId: "someone-else" }));
});
