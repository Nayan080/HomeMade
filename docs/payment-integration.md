# Payments

Configure all Razorpay variables or leave all three empty. A checkout creates the internal order, payment and stock allocation. The payment endpoint creates the provider order only when the customer continues. Verification binds the signature to the stored provider order. The server fetches the provider payment and checks the captured status, currency and amount. Signed webhook messages are verified over the raw request body and deduplicated by event ID.

Register `POST /api/v1/webhooks/razorpay` for payment captured, payment failed, refund processed and refund failed. Enable and verify your provider capture configuration. The owner can reconcile an order after an uncertain provider response. For a late capture on a cancelled order, the payment is recorded without re-confirming the order. Review and refund it from the order record. Refunds send an idempotency key and cover the full value of a cancelled online order. Inspect provider status before retrying an uncertain refund.

Development simulation requires `ENABLE_PAYMENT_SIMULATOR=true` and is rejected at startup in production. A COD order can be confirmed while its payment remains pending. Staff should record collection only when money was received.

[Razorpay webhook verification](https://hdfcbank-collectnow-docs.razorpay.com/webhooks/validate-test/) · [Razorpay refund idempotency](https://hdfcbank-collectnow-docs.razorpay.com/api/refunds/normal-refunds-idempotent/)
