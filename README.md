# Drop Step — Frontend

Storefront and admin panel for the Drop Step sneaker store, built with **Vue 3 + Vite** (Vue Router,
Pinia). The API lives in the separate **dropstep-be** repo.

One Vite project, two pages, each with its own Vue app and CSS:

- **Store** at `/` (`index.html`, `src/`)
- **Admin** at `/admin/` (`admin/index.html`, `src/admin/`), with hash links like `/admin/#/products`

## Run locally

Start the backend first (`npm run dev` in dropstep-be, port 4000), then:

```bash
npm install
npm run dev        # store: http://localhost:3000  ·  admin: http://localhost:3000/admin/
```

The dev server forwards `/api` and `/uploads` to `http://localhost:4000` (change with
`BACKEND_URL` in `.env`).

`npm run build` writes the site to `dist/`. `npm run preview` serves that build locally.

## Structure

| Path | What |
| --- | --- |
| `src/views/StoreView.vue` | Store page (hero, rails, shop, promises, reviews, newsletter) |
| `src/components/` | Header, product card, shop section, cart drawer, product and checkout dialogs |
| `src/stores/shop.js` | Store settings, categories, product cache, shop filters, toasts |
| `src/stores/cart.js` | Cart and wishlist (saved in the browser), re-checks stock and prices |
| `src/lib/api.js` | API calls; points photo URLs at the API |
| `src/router.js` | `/` store, `/p/:slug` product (old `/#p/slug` links still work) |
| `src/assets/storefront.css` | Storefront styles |
| `src/admin/views/` | Admin screens: login, dashboard, products, product editor, orders, order, brands/categories |
| `src/admin/api.js` | Admin API calls (session cookie + CSRF token) |
| `src/admin/session.js` | Signed-in admin, lookups, toasts, unsaved-changes flag |
| `src/admin/admin.css` | Admin styles |
| `src/lib/` | Shared: API helper, formatting, small utilities |

## Connecting to the API

`VITE_API_URL` (see `.env.example`) is read at build time:

- **Empty (recommended):** the host forwards `/api/*` and `/uploads/*` to the backend, so the
  browser sees one site and the admin's cookies need no special settings.
- **`https://api.yourshop.com`:** the browser calls the backend directly. Add this site's address
  to `CLIENT_ORIGINS` in the backend. If they are on unrelated domains, the backend also needs
  `COOKIE_SAMESITE=none` and `COOKIE_SECURE=true`.

## Hosting

Build command `npm run build`, output directory `dist`. Because the store uses normal URLs like
`/p/drift-90`, the host must send unknown paths to `index.html`.

**Vercel:** `vercel.json` is in this repo. Before the first deploy, replace
`YOUR-RENDER-SERVICE.onrender.com` (two places) with your Render backend's address. It forwards
`/api` and `/uploads` to the backend and sends store links like `/p/drift-90` to `index.html`.
Leave `VITE_API_URL` empty. On the backend set `CLIENT_ORIGINS` to this site's address and
`TRUST_PROXY=2`.

Netlify (`public/_redirects`):

```
/api/*      https://YOUR-BACKEND/api/:splat      200
/uploads/*  https://YOUR-BACKEND/uploads/:splat  200
/*          /index.html                          200
```

## Before going live

Replace the placeholder content in `src/views/StoreView.vue`: hero illustration, customer reviews
and the "Why shop with us" promises; and the footer links in `src/components/SiteFooter.vue`.
