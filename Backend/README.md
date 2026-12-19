# Jojo Global Mart API

Express API for the Jojo Global Mart storefront. Run `npm start` from this directory; the API listens on port `5000` unless `PORT` is set. The frontend Vite server proxies `/api` to the backend.

Copy `.env.example` to `.env` and set deployment values there (or in the hosting provider's secret manager). Set `JWT_ACCESS_SECRET` and a different, high-entropy `JWT_REFRESH_SECRET`; sign-in cannot issue tokens without both. Use HTTPS origins in production. Keep provider credentials, JWT secrets, supplier tokens, and database credentials on the backend only. Account and order storage require MongoDB.

## AliExpress catalog

The backend calls `aliexpress.ds.product.search` and `aliexpress.ds.product.get` through the configured AliExpress HTTPS gateway. Required keys are `ALIEXPRESS_APP_KEY`, `ALIEXPRESS_APP_SECRET`, `ALIEXPRESS_API_BASE_URL`, `ALIEXPRESS_ACCESS_TOKEN`, `ALIEXPRESS_REFRESH_TOKEN`, and `ALIEXPRESS_ENCRYPTION_KEY`. A missing OAuth token is reported as an authorization error; it does not silently substitute sample products. Authorize the supplier account through the [AliExpress Open Platform OAuth flow](https://developer.alibaba.com/docs/doc.htm?articleId=120687&docType=1&treeId=727), then store the tokens in the backend environment.

Optional settings are `ALIEXPRESS_RETAIL_MARKUP_PERCENT` (defaults to `45`), `ALIEXPRESS_DEFAULT_SHIP_TO_COUNTRY` (defaults to `NG`), `ALIEXPRESS_DEFAULT_LANGUAGE` (`EN`), `ALIEXPRESS_ACCESS_TOKEN_EXPIRES_AT`, and `ALIEXPRESS_REFRESH_TOKEN_EXPIRES_AT`. Supplier prices are requested in USD. Refreshed OAuth tokens are encrypted with AES-256-GCM and persisted in MongoDB using `ALIEXPRESS_ENCRYPTION_KEY`.

Admin imports create store-managed snapshots. Admin edits control your store's retail USD price, visibility, and listing details; they do not modify the supplier's AliExpress listing. Live imported products require valid supplier OAuth authorization. Local products can be created without AliExpress credentials.

## Payments and currency

Checkout and orders are stored server-side. The backend recalculates item prices from its catalog, converts USD prices to NGN, creates a provider-hosted checkout, and never accepts a client-supplied total as authoritative. The storefront displays NGN when a rate is available.

- FX lookup uses ExchangeRate-API's public USD rates endpoint and caches the result until the provider's next update.
- `USD_TO_NGN_RATE` is an optional manual fallback. If both live lookup and this valid rate are unavailable, NGN checkout is disabled.
- `PAYSTACK_SECRET_KEY` enables Paystack hosted checkout. Provider verification and signed webhooks are used before an order is marked paid.
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are both required for Stripe Checkout. Set the Stripe webhook endpoint to `POST /api/v1/payments/webhooks/stripe`.
- Set the Paystack webhook endpoint to `POST /api/v1/payments/webhooks/paystack`. Paystack callback returns are verified server-side.
- Bank transfer requires `BANK_TRANSFER_BANK_NAME`, `BANK_TRANSFER_ACCOUNT_NAME`, and `BANK_TRANSFER_ACCOUNT_NUMBER`. Optional `BANK_TRANSFER_INSTRUCTIONS` are shown with the created order. Admins must reconcile a transfer before marking that order paid.
- If provider keys or bank details are absent, that method is unavailable; the storefront does not send customers to a generic provider homepage or represent that as a payment.

The checkout currently charges the items subtotal only. Shipping, duties, and taxes are not calculated or collected by this implementation; configure those costs and customer-facing terms before accepting production orders.

## Admin access and endpoints

Customers can create accounts at `/sign-up` and sign in at `/sign-in`. Registration sends an email-verification link in every environment, and unverified accounts cannot sign in. Email delivery must be configured with `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, and `EMAIL_PASS`; optional `EMAIL_SECURE` and `EMAIL_FROM` control TLS and the sender address. If mail settings are missing or sending fails, registration fails without leaving an unusable unverified account. Verification links expire after `JWT_EMAIL_VERIFICATION_TOKEN_EXPIRES_IN` (defaults to `24h`) and can only be used once. New registrations are always assigned the `user` role. Checkout remains available to guest shoppers as well.

After provider-confirmed payments or an admin-confirmed bank transfer, customers receive a Jojo Global Mart receipt by email with the order items, total, delivery details, and the light-theme store logo. Receipt delivery uses the same email settings. If delivery fails, the payment remains recorded and a later provider confirmation or admin payment update can retry the receipt.

Sign in at `/admin` using an existing account with the `admin` role. New registrations cannot assign themselves admin privileges. To promote an existing account, change its `role` field to `admin` in MongoDB or run this deliberate server-side command from `Backend`:

```shell
npm run admin:promote -- existing-user@example.com
```

The command requires `MONGODB_URI`, changes only that account's role, and does not create an account or expose credentials. Protect server access and remove administrator roles when no longer needed.

All `/api/v1/admin/*` endpoints require a valid access token and the current database role:

- `GET /api/v1/admin/overview`
- `GET|POST /api/v1/admin/products`, `POST /api/v1/admin/products/import`, `PATCH|DELETE /api/v1/admin/products/:id`
- `GET /api/v1/admin/orders`, `PATCH /api/v1/admin/orders/:id`
- `GET /api/v1/admin/users`, `PATCH|DELETE /api/v1/admin/users/:id`

Admin endpoints never return password hashes or verification tokens. Provider payment status cannot be edited in admin; bank-transfer payment status can be confirmed manually after reconciliation. The final administrator cannot be demoted or deleted.

## Public endpoints

- `GET /api/v1/health` — process health
- `POST /api/v1/user/register`, `POST /api/v1/user/login`, `GET /api/v1/user/profile`, and `GET /api/v1/user/verify-email/:token` — customer account flows
- `GET /api/v1/products?q=&category=&sort=&page=&limit=` — catalog
- `GET /api/v1/products/:slug` — product detail
- `GET /api/v1/payments/config` — safe public currency and payment availability
- `POST /api/v1/payments/checkout` — server-priced order and checkout initiation
- `GET /api/v1/payments/verify/paystack?reference=...` and `GET /api/v1/payments/verify/stripe?session_id=...` — server-side provider verification after checkout
- `GET /api/v1/payments/orders/:reference/status` — minimal public payment/order status
