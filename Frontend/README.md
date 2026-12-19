# Morrow Market storefront

Responsive React storefront for browsing the catalog API, viewing product details, saving favorites, and managing a local shopping bag.

## Run locally

1. Start the API from `Backend` with `npm start` (defaults to port `5000`).
2. Start the storefront from `Frontend` with `npm run dev` (Vite defaults to port `5173`).
3. Vite proxies `/api` requests to `http://localhost:5000` by default.

Set `VITE_BACKEND_URL` to change the Vite development proxy target and `VITE_API_BASE_URL` to change the storefront API base URL. Catalog responses identify whether the items are sample data or connected supplier data.
`Frontend/.env` contains public endpoint settings only. Vite variables are shipped to browsers, so never put API keys, JWT secrets, supplier credentials, or other private values in the frontend env file.

For production, configure the web server to serve the built app and rewrite client-side routes to `index.html`. Set the backend `CLIENT_URL` to the storefront origin.

## Current checkout scope

The bag and saved items are stored in the browser. Payment processing, order submission, and live supplier fulfillment are intentionally not enabled; checkout is clearly disabled until those services are configured.
