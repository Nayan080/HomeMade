ALTER TABLE "Order" ADD COLUMN "numberPrefix" TEXT NOT NULL DEFAULT 'NN-';

CREATE TABLE "PaymentAttempt" (
  "providerId" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("providerId")
);

CREATE TABLE "WholesaleCartItem" (
  "profileId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WholesaleCartItem_pkey" PRIMARY KEY ("profileId", "variantId"),
  CONSTRAINT "trade_cart_positive_quantity" CHECK ("quantity" > 0)
);

CREATE INDEX "PaymentAttempt_paymentId_updatedAt_idx" ON "PaymentAttempt"("paymentId", "updatedAt");
CREATE INDEX "WholesaleCartItem_variantId_idx" ON "WholesaleCartItem"("variantId");

ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WholesaleCartItem" ADD CONSTRAINT "WholesaleCartItem_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "WholesaleProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WholesaleCartItem" ADD CONSTRAINT "WholesaleCartItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
