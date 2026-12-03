# API

Routes are under `/api/v1`. Development Swagger is at `/api/docs`. All browser mutations send JSON with `X-Nani-Web: 1` and, when supplied by the browser, a storefront or owner origin. Webhooks use their own authentication. Responses are JSON except CSV downloads and Swagger. Successful responses return the resource or `{ "ok": true }`. Validation failures return a message and field issues.

| Area | Routes |
| --- | --- |
| Public | Health, catalog products and categories, content pages and homepage, newsletter and contact |
| Identity | Registration, sign in, session refresh and logout, reset, verification, profile and addresses |
| Retail | Cart, checkout options and price preview, idempotent checkout, order history, invoice details and cancellation request |
| Payment | Razorpay start and verify, development simulation, verified webhook, staff collection, reconciliation and refund |
| Fulfillment | Manual shipment, Shiprocket booking, AWB, labels, tracking and tracking webhook |
| Wholesale | Application, approved prices, quote request, owner review/offer, quote checkout |
| Operations | Supplier purchase, receipt and payment, recipe, production, quality, stock adjustment, transfer and traceability |
| Admin | Overview, catalog/CMS resources, orders, customers, reports, settings, audit, enquiries, newsletter and staff |

Use one idempotency UUID for retries of the same checkout. Select or add a saved address before submitting. Use a new UUID when intentionally placing a new order.
