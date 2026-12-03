# Wholesale

A retail account can submit a business application with a business address and optional GSTIN. In the owner console review the application and optionally assign payment terms. An approved profile can view authorized wholesale pack prices, edit quantities in a quote basket stored in PostgreSQL and submit a quote request. Customer-specific prices and minimums override pack defaults when preparing the request.

The owner can offer a quote with an expiry, notes and per-line price overrides. The customer accepts by completing checkout. Conversion uses the stored offered prices, approved business profile and eligible inventory. An accepted quote links to the resulting order and cannot be reused. Record received funds for payment-term orders in the owner order view.
