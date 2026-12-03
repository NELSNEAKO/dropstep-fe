// Local dev server for the Drop Step storefront and admin. No dependencies.
// Serves ./public and forwards /api and /uploads to the backend, so the browser sees one
// origin and the backend's cookies work exactly as they will behind a hosting rewrite.
//
//   npm run dev                                   -> http://localhost:3000
//   BACKEND_URL=http://localhost:4000 PORT=3000   (defaults)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const port = Number(process.env.PORT || 3000);
const backend = new URL(process.env.BACKEND_URL || 'http://localhost:4000');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function proxy(req, res) {
  const upstream = http.request(
    {
      hostname: backend.hostname,
      port: backend.port || 80,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: backend.host }
    },
    (up) => {
      res.writeHead(up.statusCode, up.headers);
      up.pipe(res);
    }
  );
  upstream.on('error', () => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: `Backend not reachable at ${backend.origin}` } }));
  });
  req.pipe(upstream);
}

function serveStatic(req, res) {
  let pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (pathname === '/admin') {
    res.writeHead(301, { Location: '/admin/' });
    return res.end();
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.join(root, path.normalize(pathname));
  if (!file.startsWith(root)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (err, body) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(body);
  });
}

http
  .createServer((req, res) => {
    if (req.url.startsWith('/api/') || req.url.startsWith('/uploads/')) return proxy(req, res);
    serveStatic(req, res);
  })
  .listen(port, () => {
    console.log(`Drop Step frontend on http://localhost:${port} (admin: /admin/)`);
    console.log(`Forwarding /api and /uploads to ${backend.origin}`);
  });
