# Drop Step — Frontend

Storefront and admin panel for the Drop Step sneaker store. Plain HTML/CSS/JS, **no build step**:
the `public/` folder is the whole site. The API lives in the separate **dropstep-backend** repo.

| Path | What |
| --- | --- |
| `public/index.html`, `css/`, `js/` | Storefront (`/`) |
| `public/admin/` | Admin panel (`/admin/`) |
| `public/config.js` | Where to find the API |
| `dev-server.js` | Local server (no dependencies) |

## Run locally

Start the backend first (`npm run dev` in dropstep-backend, port 4000), then:

```bash
npm run dev        # http://localhost:3000  ·  admin: http://localhost:3000/admin/
```

The dev server serves `public/` and forwards `/api` and `/uploads` to `http://localhost:4000`
(change with `BACKEND_URL=...`). No `npm install` needed.

## Connecting to the API (`public/config.js`)

```js
window.DROPSTEP_CONFIG = { apiUrl: '' };
```

- **`''` (recommended):** the host forwards `/api/*` and `/uploads/*` to the backend, so the
  browser sees one site and the admin's cookies need no special settings. On Vercel add a
  `vercel.json`; on Netlify a `_redirects` file (examples below).
- **`'https://api.yourshop.com'`:** the browser calls the backend directly. Add this site's
  address to `CLIENT_ORIGINS` in the backend. If the two are on unrelated domains, the backend
  also needs `COOKIE_SAMESITE=none` and `COOKIE_SECURE=true`.

Vercel (`vercel.json` in the repo root, output directory `public`):

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://YOUR-BACKEND/api/:path*" },
    { "source": "/uploads/:path*", "destination": "https://YOUR-BACKEND/uploads/:path*" }
  ]
}
```

Netlify (`public/_redirects`, publish directory `public`):

```
/api/*      https://YOUR-BACKEND/api/:splat      200
/uploads/*  https://YOUR-BACKEND/uploads/:splat  200
```

## Before going live

Replace the placeholder content in `public/index.html`: hero illustration, customer reviews,
footer links and the "Why shop with us" promises.
