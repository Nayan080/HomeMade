ALTER TABLE "Inventory" ADD CONSTRAINT "inventory_available_nonnegative" CHECK ("available" >= 0);
ALTER TABLE "StockMovement" ADD CONSTRAINT "stock_movement_nonzero" CHECK ("delta" <> 0);
ALTER TABLE "StockReservation" ADD CONSTRAINT "stock_reservation_positive" CHECK ("quantity" > 0);
ALTER TABLE "ProductBatch" ADD CONSTRAINT "batch_quantity_and_lifetime" CHECK (
  "producedUnits" > 0 AND "unitCost" >= 0 AND "expiresAt" > "manufacturedAt"
);
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "raw_lot_quantity_bounds" CHECK (
  "initialQuantity" > 0 AND "remaining" >= 0 AND "remaining" <= "initialQuantity" AND "unitCost" > 0
);
ALTER TABLE "ProductVariant" ADD CONSTRAINT "variant_prices_and_tax" CHECK (
  "retail" > 0 AND "mrp" >= "retail" AND ("wholesale" IS NULL OR "wholesale" > 0)
  AND "taxRate" BETWEEN 0 AND 100 AND "grams" > 0 AND "wholesaleMoq" > 0 AND "lowStock" >= 0
);
ALTER TABLE "OrderItem" ADD CONSTRAINT "order_item_amounts" CHECK (
  "quantity" > 0 AND "unitPrice" > 0 AND "total" >= 0 AND "tax" >= 0
  AND "discount" >= 0 AND "total" = "unitPrice" * "quantity" - "discount"
);
ALTER TABLE "Order" ADD CONSTRAINT "order_total_matches_components" CHECK (
  "total" >= 0 AND "total" = "subtotal" - "discount" + "shipping" AND "tax" >= 0
);
ALTER TABLE "Coupon" ADD CONSTRAINT "coupon_bounds" CHECK (
  "value" > 0 AND (NOT "percentage" OR "value" <= 100) AND "startsAt" < "endsAt"
);
