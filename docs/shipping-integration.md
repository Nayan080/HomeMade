# Shipping

Set the Shiprocket API user, password, pickup location and webhook token to enable the adapter. Set the webhook URL to `POST /api/v1/webhooks/shiprocket` and configure the same `x-api-key` token. In the owner console, move an order to Ready, book it with package dimensions and weight, assign an AWB, then retrieve the label and tracking. Provider events update tracking and eligible order statuses. Use the carrier account to recover an ambiguous booking before making another booking attempt.

Use a manual shipment when the carrier is managed directly. Record a carrier, tracking number, and optional HTTPS tracking link, then move the order through Dispatched and Delivered. Dispatch requires a shipment record and an eligible allocated batch.

The checkout shipping total currently uses the owner’s configured flat rate and free-shipping threshold. It does not query live courier availability or rates.

[Shiprocket API](https://apidocs.shiprocket.in/)
