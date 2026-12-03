// Drop Step admin panel. Plain ES modules, no build step.
// Talks to <apiUrl>/api/admin/* (see /config.js) with an httpOnly session cookie and a double-submit CSRF token.

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const app = $('#app');

const state = { user: null, config: null, brands: [], categories: [], pendingOrders: 0 };

const SIZES = Array.from({ length: 25 }, (_, i) => String(3 + i * 0.5));
const ORDER_STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'];

/* ---------- helpers ---------- */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function money(n) {
  const currency = state.config?.currency || 'USD';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(n) || 0);
  } catch {
    return `${currency} ${(Number(n) || 0).toFixed(2)}`;
  }
}

function date(d, withTime = true) {
  if (!d) return '';
  const opts = withTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' };
  return new Intl.DateTimeFormat(undefined, opts).format(new Date(d));
}

function slugify(v) {
  return String(v || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function toast(message, bad = false) {
  const t = $('#toast');
  t.textContent = message;
  t.classList.toggle('bad', bad);
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), 2800);
}

function debounce(fn, ms = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function qs(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}

function hashQuery() {
  const [, q = ''] = location.hash.split('?');
  return Object.fromEntries(new URLSearchParams(q));
}

function setHashQuery(base, params) {
  const next = `${base}${qs(params)}`;
  if (location.hash !== next) history.replaceState(null, '', next);
}

/* ---------- API ---------- */

// The API may live on another domain (see /config.js). Photo paths from the API are relative
// to the API, so point them at it before they reach the page.
const API_URL = String(window.DROPSTEP_CONFIG?.apiUrl || '').replace(/\/+$/, '');
function withApiUrls(value) {
  if (Array.isArray(value)) return value.map(withApiUrls);
  if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) value[k] = withApiUrls(value[k]);
    return value;
  }
  return typeof value === 'string' && value.startsWith('/uploads/') ? API_URL + value : value;
}

// The CSRF cookie can't be read from another domain, so also keep the token the API returns.
let csrfToken = '';

function csrfCookie() {
  const m = document.cookie.match(/(?:^|;\s*)ds_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

async function ensureCsrf(force = false) {
  if (!force && (csrfCookie() || csrfToken)) return csrfCookie() || csrfToken;
  const res = await fetch(`${API_URL}/api/admin/auth/csrf`, { credentials: 'include' });
  const json = await res.json();
  csrfToken = json.data.csrfToken;
  return csrfToken;
}

class ApiError extends Error {
  constructor(message, status, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

async function api(path, { method = 'GET', body, form, retried = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-CSRF-Token'] = await ensureCsrf();
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`${API_URL}/api/admin${path}`, { method, headers, body: payload, credentials: 'include' });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', 0);
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  if (res.status === 403 && json?.error?.message === 'CSRF check failed' && !retried) {
    await ensureCsrf(true);
    return api(path, { method, body, form, retried: true });
  }
  if (res.status === 401 && !path.startsWith('/auth/')) {
    state.user = null;
    location.hash = '#/login';
    throw new ApiError('Your session ended. Please sign in again.', 401);
  }
  if (!res.ok) {
    throw new ApiError(json?.error?.message || 'Request failed', res.status, json?.error?.fields || {});
  }
  if (json?.data?.csrfToken) csrfToken = json.data.csrfToken;
  return withApiUrls(json);
}

async function loadLookups(force = false) {
  if (!force && state.brands.length && state.categories.length) return;
  const [b, c] = await Promise.all([api('/brands'), api('/categories')]);
  state.brands = b.data;
  state.categories = c.data;
}

async function loadConfig() {
  if (state.config) return;
  try {
    const res = await fetch(`${API_URL}/api/store-config`);
    state.config = (await res.json()).data;
  } catch {
    state.config = { currency: 'USD' };
  }
}

/* ---------- form error helpers ---------- */

function clearErrors(root) {
  $$('[data-err]', root).forEach((el) => (el.textContent = ''));
  $$('[aria-invalid="true"]', root).forEach((el) => el.removeAttribute('aria-invalid'));
  const alert = $('.alert', root);
  if (alert) {
    alert.textContent = '';
    alert.classList.remove('ok');
  }
}

function showErrors(root, err) {
  const alert = $('.alert', root);
  const fields = err.fields || {};
  const unplaced = [];
  for (const [key, msg] of Object.entries(fields)) {
    const slot = $(`[data-err="${CSS.escape(key)}"]`, root) || $(`[data-err="${CSS.escape(key.split('.')[0])}"]`, root);
    if (slot) {
      slot.textContent = msg;
      const input = $(`[name="${CSS.escape(key)}"]`, root) || $(`[name="${CSS.escape(key.split('.')[0])}"]`, root);
      input?.setAttribute('aria-invalid', 'true');
    } else unplaced.push(msg);
  }
  if (alert) {
    alert.textContent = unplaced.length ? unplaced.join(' ') : err.message === 'Validation failed' ? 'Please fix the highlighted fields.' : err.message;
    alert.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } else toast(err.message, true);
}

/* ---------- layout ---------- */

const NAV = [
  ['#/', 'Dashboard'],
  ['#/orders', 'Orders'],
  ['#/products', 'Products'],
  ['#/brands', 'Brands'],
  ['#/categories', 'Categories']
];

function shell(active, inner) {
  return `
  <div class="mobilebar"><button class="btn sm side-btn" id="menu" aria-expanded="false" aria-controls="side">Menu</button><b>Drop Step</b></div>
  <div class="shell">
    <aside class="side" id="side">
      <a class="logo" href="#/"><i>DS</i>Drop Step</a>
      <nav aria-label="Admin">
        ${NAV.map(
          ([href, label]) =>
            `<a href="${href}" ${active === href ? 'aria-current="page"' : ''}>${label}${
              href === '#/orders' && state.pendingOrders ? `<span class="count" title="Pending orders">${state.pendingOrders}</span>` : ''
            }</a>`
        ).join('')}
        <a href="/" target="_blank" rel="noopener">View store ↗</a>
      </nav>
      <div class="who">Signed in as<br><b>${esc(state.user?.email)}</b><br><button class="btn sm" id="logout">Sign out</button></div>
    </aside>
    <main id="main">${inner}</main>
  </div>`;
}

function mount(active, inner) {
  app.innerHTML = shell(active, inner);
  $('#logout').addEventListener('click', logout);
  $('#menu').addEventListener('click', () => {
    const open = $('#side').classList.toggle('open');
    $('#menu').setAttribute('aria-expanded', open);
  });
  return $('#main');
}

function loading(active, title) {
  return mount(active, `<div class="top"><h1>${esc(title)}</h1></div><div class="panel"><p class="sub">Loading…</p></div>`);
}

function failed(main, err) {
  main.innerHTML = `<div class="panel"><div class="alert">${esc(err.message)}</div><button class="btn" id="retry">Try again</button></div>`;
  $('#retry', main).addEventListener('click', route);
}

function pager(page, pages, total) {
  return `<div class="pager"><span>${total} total</span><div class="row">
    <button class="btn sm" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>← Prev</button>
    <span>Page ${page} of ${pages}</span>
    <button class="btn sm" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>Next →</button>
  </div></div>`;
}

/* ---------- auth ---------- */

async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {
    /* ignore */
  }
  state.user = null;
  location.hash = '#/login';
}

function viewLogin() {
  app.innerHTML = `
  <div class="login"><form class="panel" id="login" novalidate>
    <a class="btn sm ghost" href="/">← Store</a>
    <h1>Admin sign in</h1>
    <p>Manage products, orders and the catalog.</p>
    <div class="alert" role="alert"></div>
    <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required><div class="err" data-err="email"></div></div>
    <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required><div class="err" data-err="password"></div></div>
    <button class="btn p" type="submit" style="width:100%">Sign in</button>
  </form></div>`;
  const form = $('#login');
  $('#email').focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const btn = $('button[type="submit"]', form);
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    try {
      await ensureCsrf(true);
      const res = await api('/auth/login', {
        method: 'POST',
        body: { email: form.email.value, password: form.password.value }
      });
      state.user = res.data.user;
      location.hash = '#/';
    } catch (err) {
      showErrors(form, err);
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  });
}

/* ---------- dashboard ---------- */

async function viewDashboard() {
  const main = loading('#/', 'Dashboard');
  try {
    const { data } = await api('/dashboard');
    state.pendingOrders = data.orders.pending;
    const c = data.counts;
    const o = data.orders;
    mount(
      '#/',
      `
      <div class="top"><h1>Dashboard</h1><a class="btn p" href="#/products/new">+ New product</a></div>
      <div class="stats">
        <a class="stat ${o.pending ? 'hot' : ''}" href="#/orders?status=pending"><b>${o.pending}</b><span>Pending orders</span></a>
        <a class="stat" href="#/orders?status=confirmed"><b>${o.toShip}</b><span>Confirmed, to ship</span></a>
        <div class="stat"><b>${money(o.revenue30)}</b><span>Sales, last 30 days (${o.orders30} orders)</span></div>
        <a class="stat" href="#/products?status=published"><b>${c.published}</b><span>Published products</span></a>
        <a class="stat" href="#/products?status=draft"><b>${c.draft}</b><span>Drafts</span></a>
        <a class="stat" href="#/products?stock=out"><b>${c.outOfStock}</b><span>Out of stock</span></a>
      </div>
      <div class="two">
        <div class="panel"><h2>Recent orders</h2>
          ${
            data.recentOrders.length
              ? `<table><tbody>${data.recentOrders
                  .map(
                    (r) => `<tr><td><a class="name" href="#/orders/${r.id}">${esc(r.orderNumber)}</a><div class="sub">${esc(r.customer)} · ${date(r.createdAt)}</div></td>
                    <td><span class="pill ${r.status}">${r.status}</span></td><td class="num">${money(r.total)}</td></tr>`
                  )
                  .join('')}</tbody></table>`
              : '<p class="empty">No orders yet. They will show up here once customers check out.</p>'
          }
        </div>
        <div class="panel"><h2>Recently edited products</h2>
          ${
            data.recent.length
              ? `<table><tbody>${data.recent
                  .map(
                    (r) => `<tr><td><a class="name" href="#/products/${r.id}">${esc(r.name)}</a><div class="sub">${esc(r.brand)} · ${date(r.updatedAt)}</div></td><td><span class="pill ${r.status}">${r.status}</span></td></tr>`
                  )
                  .join('')}</tbody></table>`
              : '<p class="empty">No products yet. <a href="#/products/new">Add your first one</a>.</p>'
          }
          ${
            data.lowStock.length
              ? `<h2 style="margin:18px 0 8px">Low stock</h2><table><tbody>${data.lowStock
                  .map((r) => `<tr><td><a class="name" href="#/products/${r.id}">${esc(r.name)}</a></td><td class="num"><span class="pill draft">${r.totalStock} left</span></td></tr>`)
                  .join('')}</tbody></table>`
              : ''
          }
        </div>
      </div>`
    );
  } catch (err) {
    if (err.status !== 401) failed(main, err);
  }
}

/* ---------- products list ---------- */

async function viewProducts() {
  const main = loading('#/products', 'Products');
  try {
    await loadLookups();
  } catch (err) {
    if (err.status !== 401) failed(main, err);
    return;
  }
  const f = { q: '', status: '', brand: '', category: '', stock: '', sort: 'newest', page: '1', ...hashQuery() };
  const selected = new Set();

  mount(
    '#/products',
    `
    <div class="top"><h1>Products</h1><a class="btn p" href="#/products/new">+ New product</a></div>
    <div class="panel">
      <div class="filters">
        <input type="search" name="q" placeholder="Search name or brand" aria-label="Search products" value="${esc(f.q)}">
        <select name="status" aria-label="Status"><option value="">All statuses</option>${['published', 'draft', 'archived'].map((s) => `<option value="${s}" ${f.status === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>
        <select name="brand" aria-label="Brand"><option value="">All brands</option>${state.brands.map((b) => `<option value="${b.id}" ${f.brand === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
        <select name="category" aria-label="Category"><option value="">All categories</option>${state.categories.map((c) => `<option value="${c.id}" ${f.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <select name="stock" aria-label="Stock"><option value="">Any stock</option><option value="in" ${f.stock === 'in' ? 'selected' : ''}>In stock</option><option value="out" ${f.stock === 'out' ? 'selected' : ''}>Out of stock</option></select>
        <select name="sort" aria-label="Sort">${[
          ['newest', 'Recently updated'],
          ['name', 'Name A–Z'],
          ['price_asc', 'Price low–high'],
          ['price_desc', 'Price high–low'],
          ['stock', 'Lowest stock']
        ].map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <div class="bulk" hidden><span id="selcount"></span>
        <select id="bulkaction" aria-label="Bulk action"><option value="">Choose an action…</option>
          <option value="publish">Publish</option><option value="unpublish">Move to draft</option><option value="archive">Archive</option>
          <option value="best_on">Mark best seller</option><option value="best_off">Remove best seller</option>
          <option value="new_on">Mark new arrival</option><option value="new_off">Remove new arrival</option>
          <option value="delete">Delete permanently</option></select>
        <button class="btn sm hl" id="bulkgo">Apply</button><button class="btn sm ghost" id="bulkclear" style="color:#fff">Clear</button>
      </div>
      <div id="list"><p class="sub">Loading…</p></div>
    </div>`
  );

  const list = $('#list');
  const bulk = $('.bulk');

  function syncBulk() {
    bulk.hidden = !selected.size;
    $('#selcount').textContent = `${selected.size} selected`;
  }

  async function load() {
    setHashQuery('#/products', { ...f, page: f.page === '1' ? '' : f.page, sort: f.sort === 'newest' ? '' : f.sort });
    list.innerHTML = '<p class="sub">Loading…</p>';
    try {
      const res = await api(
        `/products${qs({ q: f.q, status: f.status, brand: f.brand, category: f.category, stock: f.stock, sort: f.sort, page: f.page, per_page: 20 })}`
      );
      if (!res.data.length) {
        list.innerHTML = `<p class="empty">No products match. ${f.q || f.status || f.brand || f.category || f.stock ? '<button class="linkbtn" id="reset">Clear filters</button>' : '<a href="#/products/new">Create a product</a>'}</p>`;
        $('#reset')?.addEventListener('click', () => {
          location.hash = '#/products';
        });
        return;
      }
      list.innerHTML = `<div class="tablewrap"><table>
        <thead><tr><th><input type="checkbox" id="all" aria-label="Select all on this page"></th><th></th><th>Product</th><th>Status</th><th class="num">Price</th><th class="num">Stock</th><th>Updated</th></tr></thead>
        <tbody>${res.data
          .map((p) => {
            const img = p.images.find((i) => i.isPrimary) || p.images[0];
            return `<tr>
            <td><input type="checkbox" data-sel="${p.id}" ${selected.has(p.id) ? 'checked' : ''} aria-label="Select ${esc(p.name)}"></td>
            <td>${img ? `<img class="thumb" src="${esc(img.thumbUrl)}" alt="">` : `<span class="swatch" style="background:${esc(p.colorHex)}"></span>`}</td>
            <td><a class="name" href="#/products/${p.id}">${esc(p.name)}</a><div class="sub">${esc(p.brand?.name || '—')} · /${esc(p.slug)}</div>
              ${p.isBestSeller ? '<span class="pill flag">Best seller</span> ' : ''}${p.isNewArrival ? '<span class="pill flag">New</span>' : ''}</td>
            <td><span class="pill ${p.status}">${p.status}</span></td>
            <td class="num">${p.salePrice != null ? `<b>${money(p.salePrice)}</b><div class="sub"><s>${money(p.price)}</s></div>` : money(p.price)}</td>
            <td class="num">${p.totalStock > 0 ? p.totalStock : '<span class="pill out">Out</span>'}</td>
            <td class="sub">${date(p.updatedAt, false)}</td></tr>`;
          })
          .join('')}</tbody></table></div>${pager(res.page, res.pages, res.total)}`;
      const all = $('#all');
      all.checked = res.data.every((p) => selected.has(p.id));
      all.addEventListener('change', () => {
        res.data.forEach((p) => (all.checked ? selected.add(p.id) : selected.delete(p.id)));
        $$('[data-sel]', list).forEach((cb) => (cb.checked = all.checked));
        syncBulk();
      });
    } catch (err) {
      if (err.status !== 401) list.innerHTML = `<div class="alert">${esc(err.message)}</div>`;
    }
  }

  const main2 = $('#main');
  main2.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.sel) {
      el.checked ? selected.add(el.dataset.sel) : selected.delete(el.dataset.sel);
      syncBulk();
    } else if (el.closest('.filters') && el.name && el.name !== 'q') {
      f[el.name] = el.value;
      f.page = '1';
      load();
    }
  });
  $('[name="q"]', main2).addEventListener(
    'input',
    debounce((e) => {
      f.q = e.target.value.trim();
      f.page = '1';
      load();
    })
  );
  main2.addEventListener('click', async (e) => {
    const pg = e.target.closest('[data-page]');
    if (pg && !pg.disabled) {
      f.page = pg.dataset.page;
      load();
      return;
    }
    if (e.target.id === 'bulkclear') {
      selected.clear();
      $$('[data-sel]', list).forEach((cb) => (cb.checked = false));
      syncBulk();
    }
    if (e.target.id === 'bulkgo') {
      const action = $('#bulkaction').value;
      if (!action) return toast('Choose an action first', true);
      if (action === 'delete' && !confirm(`Permanently delete ${selected.size} product(s) and their images? This cannot be undone.`)) return;
      try {
        const res = await api('/products/bulk', { method: 'POST', body: { ids: [...selected], action } });
        toast(`Updated ${res.data.count} product(s)`);
        selected.clear();
        syncBulk();
        load();
      } catch (err) {
        toast(err.message, true);
      }
    }
  });

  load();
}

/* ---------- product editor ---------- */

async function viewProduct(id) {
  const isNew = id === 'new';
  const main = loading('#/products', isNew ? 'New product' : 'Edit product');
  let product;
  try {
    await loadLookups();
    if (!isNew) product = (await api(`/products/${id}`)).data;
  } catch (err) {
    if (err.status !== 401) failed(main, err);
    return;
  }
  if (isNew && !state.brands.length) {
    mount(
      '#/products',
      `<div class="top"><h1>New product</h1></div><div class="panel"><p>Add at least one brand before creating products.</p><a class="btn p" href="#/brands">Add a brand</a></div>`
    );
    return;
  }

  const p = product || {
    name: '',
    slug: '',
    brand: null,
    categories: [],
    description: '',
    price: '',
    salePrice: null,
    colorName: '',
    colorHex: '#111111',
    sizes: ['7', '8', '9', '10', '11'].map((size) => ({ size, stock: 0 })),
    status: 'draft',
    isBestSeller: false,
    isNewArrival: false,
    metaTitle: '',
    metaDescription: '',
    images: []
  };
  let sizes = p.sizes.map((s) => ({ ...s }));
  let images = p.images.map((i) => ({ ...i }));
  let slugTouched = !isNew;
  let dirty = false;
  const catIds = new Set(p.categories.map((c) => c.id));

  mount(
    '#/products',
    `
    <form id="pform" novalidate>
    <div class="top">
      <div><div class="crumbs"><a href="#/products">Products</a> /</div><h1>${isNew ? 'New product' : esc(p.name)}</h1></div>
      <div class="row">
        ${!isNew && p.status === 'published' ? `<a class="btn" href="/#p/${esc(p.slug)}" target="_blank" rel="noopener">View on store ↗</a>` : ''}
        ${!isNew ? '<button type="button" class="btn danger" id="del">Delete</button>' : ''}
        <button class="btn p" type="submit">${isNew ? 'Create product' : 'Save changes'}</button>
      </div>
    </div>
    <div class="alert" role="alert"></div>
    <div class="form-grid">
      <div>
        <div class="panel">
          <div class="field"><label for="f-name">Name</label><input id="f-name" name="name" type="text" maxlength="120" value="${esc(p.name)}" required><div class="err" data-err="name"></div></div>
          <div class="field"><label for="f-slug">URL slug</label><input id="f-slug" name="slug" type="text" maxlength="80" value="${esc(p.slug)}" required>
            <div class="hint" id="slughint">Lowercase letters, numbers and hyphens. Used in the product link.</div><div class="err" data-err="slug"></div></div>
          <div class="field"><label for="f-desc">Description</label><textarea id="f-desc" name="description" maxlength="5000">${esc(p.description)}</textarea><div class="err" data-err="description"></div></div>
        </div>

        <div class="panel"><h2>Pricing</h2>
          <div class="row">
            <div class="field grow"><label for="f-price">Price</label><input id="f-price" name="price" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(p.price)}" required><div class="err" data-err="price"></div></div>
            <div class="field grow"><label for="f-sale">Sale price <span class="sub">(optional)</span></label><input id="f-sale" name="salePrice" type="number" min="0" step="0.01" inputmode="decimal" value="${p.salePrice ?? ''}"><div class="hint">Leave empty for no sale. Must be lower than the price.</div><div class="err" data-err="salePrice"></div></div>
          </div>
        </div>

        <div class="panel"><h2>Sizes and stock</h2>
          <div class="sizes" id="sizes"></div>
          <div class="err" data-err="sizes"></div>
          <div class="row" style="margin-top:10px">
            <button type="button" class="btn sm" id="addsize">+ Add size</button>
            <button type="button" class="btn sm ghost" id="runsize">Fill US 7–12</button>
            <span class="sub" id="stocktotal"></span>
          </div>
        </div>

        <div class="panel"><h2>Images</h2>
          ${
            isNew
              ? '<p class="sub">Create the product first, then you can upload photos.</p>'
              : `<div class="images" id="images"></div><div class="err" data-err="images"></div>
                 <label class="drop" id="drop" style="margin-top:10px;cursor:pointer">
                   <input type="file" id="files" accept="image/jpeg,image/png,image/webp" multiple class="sr">
                   <b>Click to upload</b> or drag photos here<br><span class="hint">JPG, PNG or WebP, up to 5 MB each, max 8 per product. Converted to WebP automatically.</span>
                 </label>`
          }
        </div>

        <div class="panel"><h2>Search engine listing</h2>
          <div class="field"><label for="f-mt">Meta title <span class="counter" id="mtc"></span></label><input id="f-mt" name="metaTitle" type="text" maxlength="70" value="${esc(p.metaTitle)}"><div class="err" data-err="metaTitle"></div></div>
          <div class="field"><label for="f-md">Meta description <span class="counter" id="mdc"></span></label><textarea id="f-md" name="metaDescription" maxlength="320" style="min-height:80px">${esc(p.metaDescription)}</textarea><div class="err" data-err="metaDescription"></div></div>
        </div>
      </div>

      <div>
        <div class="panel"><h2>Status</h2>
          <select name="status" aria-label="Status">${['draft', 'published', 'archived'].map((s) => `<option value="${s}" ${p.status === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>
          <div class="hint">Only published products appear in the store.</div>
          <div style="margin-top:14px;display:grid;gap:8px">
            <label class="check"><input type="checkbox" name="isBestSeller" ${p.isBestSeller ? 'checked' : ''}> Best seller</label>
            <label class="check"><input type="checkbox" name="isNewArrival" ${p.isNewArrival ? 'checked' : ''}> New arrival</label>
          </div>
        </div>
        <div class="panel"><h2>Organization</h2>
          <div class="field"><label for="f-brand">Brand</label><select id="f-brand" name="brandId" required><option value="">Choose a brand</option>${state.brands.map((b) => `<option value="${b.id}" ${p.brand?.id === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select><div class="err" data-err="brandId"></div></div>
          <div class="label">Categories</div>
          <div class="checks">${state.categories.length ? state.categories.map((c) => `<label class="check"><input type="checkbox" name="cat" value="${c.id}" ${catIds.has(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('') : '<span class="sub">No categories yet. <a href="#/categories">Add some</a>.</span>'}</div>
          <div class="err" data-err="categoryIds"></div>
        </div>
        <div class="panel"><h2>Color</h2>
          <div class="row">
            <input type="color" id="f-hexpick" value="${esc(p.colorHex)}" aria-label="Pick color">
            <input type="text" name="colorHex" id="f-hex" value="${esc(p.colorHex)}" maxlength="7" style="width:110px" aria-label="Hex color">
          </div>
          <div class="err" data-err="colorHex"></div>
          <div class="field" style="margin-top:10px"><label for="f-cname">Color name</label><input id="f-cname" name="colorName" type="text" maxlength="40" value="${esc(p.colorName)}" placeholder="e.g. Cobalt"><div class="err" data-err="colorName"></div></div>
          <div class="hint">Used for the placeholder illustration when a product has no photo.</div>
        </div>
        ${!isNew ? `<p class="sub">Created ${date(p.createdAt)}<br>Updated ${date(p.updatedAt)}</p>` : ''}
      </div>
    </div>
    </form>`
  );

  const form = $('#pform');

  function renderSizes() {
    const used = new Set(sizes.map((s) => s.size));
    $('#sizes').innerHTML = sizes.length
      ? `<div class="sizerow sub"><span>US size</span><span>Stock</span><span></span></div>` +
        sizes
          .map(
            (s, i) => `<div class="sizerow">
          <select data-size-i="${i}" name="sizes.${i}.size" aria-label="Size">${SIZES.map((v) => `<option value="${v}" ${v === s.size ? 'selected' : ''} ${used.has(v) && v !== s.size ? 'disabled' : ''}>US ${v}</option>`).join('')}</select>
          <input type="number" min="0" max="9999" step="1" data-stock-i="${i}" name="sizes.${i}.stock" value="${s.stock}" aria-label="Stock for US ${s.size}">
          <button type="button" class="btn sm ghost" data-rm-size="${i}" aria-label="Remove US ${s.size}">✕</button>
        </div><div class="err" data-err="sizes.${i}.size"></div><div class="err" data-err="sizes.${i}.stock"></div>`
          )
          .join('')
      : '<p class="sub">No sizes yet. Add at least one.</p>';
    $('#stocktotal').textContent = `Total stock: ${sizes.reduce((n, s) => n + (Number(s.stock) || 0), 0)}`;
  }

  function renderImages() {
    const box = $('#images');
    if (!box) return;
    const ordered = images.sort((a, b) => a.sortOrder - b.sortOrder);
    box.innerHTML = ordered.length
      ? ordered
          .map(
            (img, i) => `<div class="imgrow">
          <img src="${esc(img.thumbUrl)}" alt="">
          <div><input type="text" data-alt="${img.id}" value="${esc(img.alt)}" maxlength="200" placeholder="Alt text (describe the photo)" aria-label="Alt text for image ${i + 1}">
            <label class="check" style="margin-top:6px"><input type="radio" name="primary" data-primary="${img.id}" ${img.isPrimary ? 'checked' : ''}> Main photo</label></div>
          <div class="tools">
            <button type="button" class="btn sm ghost" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
            <button type="button" class="btn sm ghost" data-down="${i}" ${i === ordered.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
            <button type="button" class="btn sm danger" data-rm-img="${img.id}" aria-label="Delete image">Delete</button>
          </div></div>`
          )
          .join('')
      : '<p class="sub">No photos yet. The store shows a colored illustration until you add one.</p>';
  }

  function counters() {
    $('#mtc').textContent = `${form.metaTitle.value.length}/70`;
    $('#mdc').textContent = `${form.metaDescription.value.length}/320`;
  }

  renderSizes();
  renderImages();
  counters();

  const checkSlug = debounce(async () => {
    const slug = form.slug.value.trim();
    const hint = $('#slughint');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      hint.textContent = 'Use lowercase letters, numbers and single hyphens.';
      return;
    }
    try {
      const res = await api(`/products/slug-check${qs({ slug, exclude: isNew ? '' : p.id })}`);
      hint.textContent = res.data.available ? `✓ Available: /p/${slug}` : '✕ Another product already uses this slug.';
    } catch {
      /* ignore */
    }
  }, 400);

  form.addEventListener('input', (e) => {
    dirty = true;
    const el = e.target;
    if (el.name === 'name' && !slugTouched) {
      form.slug.value = slugify(el.value);
      checkSlug();
    } else if (el.name === 'slug') {
      slugTouched = true;
      checkSlug();
    } else if (el.dataset.stockI) {
      sizes[+el.dataset.stockI].stock = el.value === '' ? 0 : Number(el.value);
      $('#stocktotal').textContent = `Total stock: ${sizes.reduce((n, s) => n + (Number(s.stock) || 0), 0)}`;
    } else if (el.dataset.alt) {
      const img = images.find((x) => x.id === el.dataset.alt);
      if (img) img.alt = el.value;
    } else if (el.id === 'f-hexpick') {
      form.colorHex.value = el.value;
    } else if (el.id === 'f-hex' && /^#[0-9a-fA-F]{6}$/.test(el.value)) {
      $('#f-hexpick').value = el.value.toLowerCase();
    }
    if (el.name === 'metaTitle' || el.name === 'metaDescription') counters();
  });

  form.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.sizeI) {
      sizes[+el.dataset.sizeI].size = el.value;
      renderSizes();
    } else if (el.dataset.primary) {
      images.forEach((img) => (img.isPrimary = img.id === el.dataset.primary));
      dirty = true;
    }
  });

  form.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'addsize') {
      const used = new Set(sizes.map((s) => s.size));
      const last = sizes.length ? Number(sizes[sizes.length - 1].size) : 6.5;
      const next = SIZES.find((v) => Number(v) > last && !used.has(v)) || SIZES.find((v) => !used.has(v));
      if (!next) return toast('All sizes are already listed', true);
      sizes.push({ size: next, stock: 0 });
      renderSizes();
      dirty = true;
    } else if (t.id === 'runsize') {
      const used = new Set(sizes.map((s) => s.size));
      ['7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '11.5', '12'].forEach((v) => {
        if (!used.has(v)) sizes.push({ size: v, stock: 0 });
      });
      sizes.sort((a, b) => Number(a.size) - Number(b.size));
      renderSizes();
      dirty = true;
    } else if (t.dataset.rmSize) {
      sizes.splice(+t.dataset.rmSize, 1);
      renderSizes();
      dirty = true;
    } else if (t.dataset.up || t.dataset.down) {
      const i = Number(t.dataset.up ?? t.dataset.down);
      const j = t.dataset.up ? i - 1 : i + 1;
      const ordered = images.sort((a, b) => a.sortOrder - b.sortOrder);
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
      ordered.forEach((img, k) => (img.sortOrder = k));
      renderImages();
      dirty = true;
    } else if (t.dataset.rmImg) {
      if (!confirm('Delete this photo? This cannot be undone.')) return;
      try {
        const res = await api(`/products/${p.id}/images/${t.dataset.rmImg}`, { method: 'DELETE' });
        mergeImages(res.data.images);
        toast('Photo deleted');
      } catch (err) {
        toast(err.message, true);
      }
    } else if (t.id === 'del') {
      if (!confirm(`Delete "${p.name}" and all its photos permanently? This cannot be undone.`)) return;
      try {
        await api(`/products/${p.id}`, { method: 'DELETE' });
        dirty = false;
        toast('Product deleted');
        location.hash = '#/products';
      } catch (err) {
        toast(err.message, true);
      }
    }
  });

  // Keep local alt-text edits for images that still exist after a server round-trip.
  function mergeImages(fromServer) {
    const local = new Map(images.map((i) => [i.id, i]));
    images = fromServer.map((img) => ({ ...img, alt: local.get(img.id)?.alt ?? img.alt }));
    renderImages();
  }

  async function upload(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    if (images.length + files.length > 8) return toast('A product can have up to 8 photos', true);
    const tooBig = files.find((f) => f.size > 5 * 1024 * 1024);
    if (tooBig) return toast(`${tooBig.name} is larger than 5 MB`, true);
    const fd = new FormData();
    files.forEach((f) => fd.append('images', f));
    const drop = $('#drop');
    drop.querySelector('b').textContent = 'Uploading…';
    try {
      const res = await api(`/products/${p.id}/images`, { method: 'POST', form: fd });
      mergeImages(res.data.images);
      toast(`${files.length} photo(s) uploaded`);
    } catch (err) {
      showErrors(form, err);
    } finally {
      drop.querySelector('b').textContent = 'Click to upload';
      $('#files').value = '';
    }
  }

  if (!isNew) {
    $('#files').addEventListener('change', (e) => upload(e.target.files));
    const drop = $('#drop');
    ['dragenter', 'dragover'].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.add('over');
      })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.remove('over');
      })
    );
    drop.addEventListener('drop', (e) => upload(e.dataTransfer.files));
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const body = {
      name: form.elements.name.value,
      slug: form.slug.value.trim(),
      brandId: form.brandId.value,
      categoryIds: $$('input[name="cat"]:checked', form).map((c) => c.value),
      description: form.description.value,
      price: form.price.value === '' ? undefined : Number(form.price.value),
      salePrice: form.salePrice.value === '' ? null : Number(form.salePrice.value),
      colorName: form.colorName.value,
      colorHex: form.colorHex.value.trim(),
      sizes: sizes.map((s) => ({ size: s.size, stock: Number(s.stock) || 0 })),
      status: form.status.value,
      isBestSeller: form.isBestSeller.checked,
      isNewArrival: form.isNewArrival.checked,
      metaTitle: form.metaTitle.value,
      metaDescription: form.metaDescription.value
    };
    if (!isNew) {
      body.images = images
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((img, i) => ({ id: img.id, alt: img.alt, sortOrder: i, isPrimary: !!img.isPrimary }));
      if (body.images.length && !body.images.some((i) => i.isPrimary)) body.images[0].isPrimary = true;
    }
    const btn = $('button[type="submit"]', form);
    btn.disabled = true;
    try {
      const res = isNew
        ? await api('/products', { method: 'POST', body })
        : await api(`/products/${p.id}`, { method: 'PATCH', body });
      dirty = false;
      toast(isNew ? 'Product created. You can add photos now.' : 'Saved');
      if (isNew) location.hash = `#/products/${res.data.id}`;
      else viewProduct(p.id);
    } catch (err) {
      showErrors(form, err);
      btn.disabled = false;
    }
  });

  leaveGuard = { isDirty: () => dirty };
}

/* ---------- brands & categories ---------- */

async function viewTaxonomy(kind) {
  const isCat = kind === 'categories';
  const title = isCat ? 'Categories' : 'Brands';
  const href = `#/${kind}`;
  const main = loading(href, title);
  let rows;
  try {
    rows = (await api(`/${kind}`)).data;
  } catch (err) {
    if (err.status !== 401) failed(main, err);
    return;
  }

  const rowHtml = (r) => `<tr data-id="${r.id}">
    <td><input type="text" name="name" value="${esc(r.name)}" maxlength="80" aria-label="Name"><div class="err" data-err="name"></div></td>
    <td><input type="text" name="slug" value="${esc(r.slug)}" maxlength="80" aria-label="Slug"><div class="err" data-err="slug"></div></td>
    ${isCat ? `<td style="width:110px"><input type="number" name="sortOrder" value="${r.sortOrder}" min="0" max="9999" aria-label="Sort order"></td>` : ''}
    <td class="num" style="white-space:nowrap"><button class="btn sm" data-save>Save</button> <button class="btn sm danger" data-delete>Delete</button></td>
  </tr>`;

  mount(
    href,
    `
    <div class="top"><h1>${title}</h1></div>
    <div class="panel">
      <h2>Add ${isCat ? 'a category' : 'a brand'}</h2>
      <form id="addform" class="row" novalidate style="align-items:flex-start">
        <div class="grow"><input type="text" name="name" placeholder="Name" maxlength="80" aria-label="Name" required><div class="err" data-err="name"></div></div>
        <div class="grow"><input type="text" name="slug" placeholder="Slug (auto from name)" maxlength="80" aria-label="Slug"><div class="err" data-err="slug"></div></div>
        ${isCat ? '<div style="width:110px"><input type="number" name="sortOrder" placeholder="Order" min="0" max="9999" aria-label="Sort order"></div>' : ''}
        <button class="btn p" type="submit">Add</button>
      </form>
      ${isCat ? '<p class="hint">Slug is used in store links, e.g. <code>men</code>, <code>women</code>, <code>running</code>. The storefront menu links Men and Women to the <code>men</code> and <code>women</code> slugs.</p>' : ''}
    </div>
    <div class="panel"><div class="alert" role="alert"></div>
      ${
        rows.length
          ? `<div class="tablewrap"><table><thead><tr><th>Name</th><th>Slug</th>${isCat ? '<th>Order</th>' : ''}<th></th></tr></thead><tbody id="rows">${rows.map(rowHtml).join('')}</tbody></table></div>`
          : `<p class="empty">No ${kind} yet.</p>`
      }
    </div>`
  );

  const add = $('#addform');
  add.elements.name.addEventListener('input', () => {
    add.slug.placeholder = slugify(add.elements.name.value) || 'Slug (auto from name)';
  });
  add.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(add);
    const body = { name: add.elements.name.value };
    if (add.slug.value.trim()) body.slug = add.slug.value.trim();
    if (isCat && add.sortOrder.value !== '') body.sortOrder = Number(add.sortOrder.value);
    try {
      await api(`/${kind}`, { method: 'POST', body });
      state.brands = [];
      toast(`${isCat ? 'Category' : 'Brand'} added`);
      viewTaxonomy(kind);
    } catch (err) {
      showErrors(add, err);
    }
  });

  $('#main').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const id = tr.dataset.id;
    if (e.target.matches('[data-save]')) {
      clearErrors(tr);
      const body = { name: $('[name="name"]', tr).value, slug: $('[name="slug"]', tr).value.trim() || undefined };
      if (isCat) body.sortOrder = Number($('[name="sortOrder"]', tr).value) || 0;
      try {
        await api(`/${kind}/${id}`, { method: 'PATCH', body });
        state.brands = [];
        toast('Saved');
      } catch (err) {
        for (const [k, m] of Object.entries(err.fields)) {
          const slot = $(`[data-err="${k}"]`, tr);
          if (slot) slot.textContent = m;
        }
        if (!Object.keys(err.fields).length) toast(err.message, true);
      }
    } else if (e.target.matches('[data-delete]')) {
      if (!confirm(`Delete "${$('[name="name"]', tr).value}"?`)) return;
      try {
        await api(`/${kind}/${id}`, { method: 'DELETE' });
        state.brands = [];
        toast('Deleted');
        viewTaxonomy(kind);
      } catch (err) {
        toast(err.message, true);
      }
    }
  });
}

/* ---------- orders ---------- */

async function viewOrders() {
  mount(
    '#/orders',
    `
    <div class="top"><h1>Orders</h1></div>
    <div class="panel">
      <div class="filters">
        <input type="search" name="q" placeholder="Search order #, name, email or phone" aria-label="Search orders">
        <select name="status" aria-label="Status"><option value="">All statuses</option>${ORDER_STATUSES.map((s) => `<option value="${s}">${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>
      </div>
      <div id="list"><p class="sub">Loading…</p></div>
    </div>`
  );
  const f = { q: '', status: '', page: '1', ...hashQuery() };
  const main = $('#main');
  $('[name="q"]', main).value = f.q;
  $('[name="status"]', main).value = f.status;
  const list = $('#list');

  async function load() {
    setHashQuery('#/orders', { ...f, page: f.page === '1' ? '' : f.page });
    try {
      const res = await api(`/orders${qs({ ...f, per_page: 20 })}`);
      list.innerHTML = res.data.length
        ? `<div class="tablewrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Payment</th><th class="num">Items</th><th class="num">Total</th></tr></thead><tbody>${res.data
            .map(
              (o) => `<tr><td><a class="name" href="#/orders/${o.id}">${esc(o.orderNumber)}</a><div class="sub">${date(o.createdAt)}</div></td>
              <td>${esc(o.customer.name)}<div class="sub">${esc(o.customer.email)}</div></td>
              <td><span class="pill ${o.status}">${o.status}</span></td>
              <td><span class="pill ${o.paymentStatus}">${o.paymentStatus}</span><div class="sub">${o.paymentMethod === 'cod' ? 'Cash on delivery' : esc(o.paymentMethod)}</div></td>
              <td class="num">${o.itemCount}</td><td class="num"><b>${money(o.total)}</b></td></tr>`
            )
            .join('')}</tbody></table></div>${pager(res.page, res.pages, res.total)}`
        : `<p class="empty">${f.q || f.status ? 'No orders match these filters.' : 'No orders yet. When a customer checks out on the store, the order appears here.'}</p>`;
    } catch (err) {
      if (err.status !== 401) list.innerHTML = `<div class="alert">${esc(err.message)}</div>`;
    }
  }

  $('[name="q"]', main).addEventListener(
    'input',
    debounce((e) => {
      f.q = e.target.value.trim();
      f.page = '1';
      load();
    })
  );
  $('[name="status"]', main).addEventListener('change', (e) => {
    f.status = e.target.value;
    f.page = '1';
    load();
  });
  main.addEventListener('click', (e) => {
    const pg = e.target.closest('[data-page]');
    if (pg && !pg.disabled) {
      f.page = pg.dataset.page;
      load();
    }
  });
  load();
}

async function viewOrder(id) {
  const main = loading('#/orders', 'Order');
  let o;
  try {
    o = (await api(`/orders/${id}`)).data;
  } catch (err) {
    if (err.status !== 401) failed(main, err);
    return;
  }
  const s = o.shipping;
  const terminal = o.status === 'cancelled';
  mount(
    '#/orders',
    `
    <div class="top">
      <div><div class="crumbs"><a href="#/orders">Orders</a> /</div><h1>${esc(o.orderNumber)}</h1><div class="sub">Placed ${date(o.createdAt)}</div></div>
      <div class="row"><span class="pill ${o.status}">${o.status}</span><span class="pill ${o.paymentStatus}">${o.paymentStatus}</span></div>
    </div>
    <div class="form-grid">
      <div>
        <div class="panel"><h2>Items</h2>
          <div class="lines">${o.items
            .map(
              (i) => `<div class="line">${i.image ? `<img class="thumb" src="${esc(i.image)}" alt="">` : `<span class="swatch" style="background:${esc(i.colorHex)}"></span>`}
              <div><b>${esc(i.name)}</b><div class="sub">${esc(i.brand)} · US ${esc(i.size)} · ${i.qty} × ${money(i.unitPrice)}</div></div>
              <b>${money(i.lineTotal)}</b></div>`
            )
            .join('')}</div>
          <div class="totals" style="margin-top:10px">
            <div><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
            <div><span>Shipping</span><span>${o.shippingFee ? money(o.shippingFee) : 'Free'}</span></div>
            <div class="grand"><span>Total</span><span>${money(o.total)}</span></div>
          </div>
        </div>
        <div class="panel"><h2>History</h2>
          <ul class="timeline">${[...o.history]
            .reverse()
            .map((h) => `<li><b style="text-transform:capitalize">${esc(h.status)}</b>${h.note ? ` — ${esc(h.note)}` : ''}<div class="sub">${date(h.at)} · ${esc(h.by)}</div></li>`)
            .join('')}</ul>
        </div>
      </div>
      <div>
        <form class="panel" id="oform" novalidate><h2>Update order</h2>
          <div class="alert" role="alert"></div>
          ${
            terminal
              ? '<p class="sub">This order was cancelled and its stock returned. Cancelled orders cannot be reopened.</p>'
              : `<div class="field"><label for="o-status">Order status</label><select id="o-status" name="status">${ORDER_STATUSES.map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st[0].toUpperCase() + st.slice(1)}</option>`).join('')}</select>
                 <div class="hint">Cancelling returns the items to stock.</div></div>`
          }
          <div class="field"><label for="o-pay">Payment</label><select id="o-pay" name="paymentStatus">${PAYMENT_STATUSES.map((st) => `<option value="${st}" ${o.paymentStatus === st ? 'selected' : ''}>${st[0].toUpperCase() + st.slice(1)}</option>`).join('')}</select>
            <div class="hint">${o.paymentMethod === 'cod' ? 'Cash on delivery: mark paid once the courier collects.' : ''}</div></div>
          <div class="field"><label for="o-note">Note <span class="sub">(internal, e.g. tracking number)</span></label><textarea id="o-note" name="note" maxlength="500" style="min-height:70px"></textarea></div>
          <button class="btn p" type="submit" style="width:100%">Save</button>
        </form>
        <div class="panel"><h2>Customer</h2>
          <dl class="kv"><dt>Name</dt><dd>${esc(o.customer.name)}</dd><dt>Email</dt><dd><a href="mailto:${esc(o.customer.email)}">${esc(o.customer.email)}</a></dd><dt>Phone</dt><dd><a href="tel:${esc(o.customer.phone)}">${esc(o.customer.phone)}</a></dd></dl>
        </div>
        <div class="panel"><h2>Ship to</h2>
          <p style="margin:0">${esc(s.line1)}${s.line2 ? `<br>${esc(s.line2)}` : ''}<br>${esc(s.city)}${s.region ? `, ${esc(s.region)}` : ''} ${esc(s.postalCode)}<br>${esc(s.country)}</p>
          ${s.notes ? `<p class="sub" style="margin:10px 0 0"><b>Customer note:</b> ${esc(s.notes)}</p>` : ''}
        </div>
      </div>
    </div>`
  );

  const form = $('#oform');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const body = { paymentStatus: form.paymentStatus.value, note: form.note.value };
    if (form.status) body.status = form.status.value;
    if (body.status === 'cancelled' && o.status !== 'cancelled' && !confirm('Cancel this order and return its items to stock?')) return;
    if (body.status === o.status) delete body.status;
    if (body.paymentStatus === o.paymentStatus) delete body.paymentStatus;
    if (!body.status && !body.paymentStatus && !body.note.trim()) return toast('Nothing changed');
    try {
      await api(`/orders/${o.id}`, { method: 'PATCH', body });
      toast('Order updated');
      viewOrder(o.id);
    } catch (err) {
      showErrors(form, err);
    }
  });
}

/* ---------- router ---------- */

let leaveGuard = null;
let lastHash = location.hash;

async function route() {
  const hash = location.hash || '#/';
  const path = hash.split('?')[0];

  if (!state.user && path !== '#/login') {
    try {
      state.user = (await api('/auth/me')).data.user;
    } catch {
      if (location.hash !== '#/login') location.hash = '#/login';
      else viewLogin();
      return;
    }
  }
  if (path === '#/login') {
    if (state.user) {
      location.hash = '#/';
      return;
    }
    return viewLogin();
  }

  await loadConfig();
  const parts = path.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [section, id] = parts;
  document.title = `${section ? section[0].toUpperCase() + section.slice(1) : 'Dashboard'} · Drop Step Admin`;

  if (!section) return viewDashboard();
  if (section === 'products' && id) return viewProduct(id);
  if (section === 'products') return viewProducts();
  if (section === 'orders' && id) return viewOrder(id);
  if (section === 'orders') return viewOrders();
  if (section === 'brands' || section === 'categories') return viewTaxonomy(section);
  mount('', '<div class="panel"><h1>Not found</h1><p><a href="#/">Back to dashboard</a></p></div>');
}

window.addEventListener('hashchange', () => {
  const base = (h) => h.split('?')[0];
  if (base(location.hash) === base(lastHash)) {
    lastHash = location.hash;
    return; // only the filters in the query changed; the view handles that itself
  }
  if (leaveGuard?.isDirty() && !confirm('You have unsaved changes. Leave without saving?')) {
    history.replaceState(null, '', lastHash);
    return;
  }
  leaveGuard = null;
  lastHash = location.hash;
  route();
});

window.addEventListener('beforeunload', (e) => {
  if (leaveGuard?.isDirty()) {
    e.preventDefault();
    e.returnValue = '';
  }
});

route();
