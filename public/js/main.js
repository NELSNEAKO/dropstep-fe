// Drop Step storefront. Loads the live catalog from the API (see /config.js), keeps the cart in localStorage,
// re-checks it against real stock and prices, and places guest orders through /api/checkout.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const PER_PAGE = 12;
  const MAX_QTY = 10;

  const store = {
    get(k, d) {
      try {
        return JSON.parse(localStorage.getItem(k)) ?? d;
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {
        /* private mode */
      }
    }
  };

  const state = {
    config: { currency: 'USD', shippingFee: 8, freeShippingOver: 150, paymentMethods: [{ id: 'cod', label: 'Cash on delivery' }] },
    categories: [],
    products: new Map(), // id -> product, everything we've seen
    cart: store.get('ds-cart', []).filter((l) => l && l.id && l.size && l.qty > 0),
    wish: store.get('ds-wish', []),
    pick: {}, // productId -> chosen size on cards
    filter: { cat: '', q: '', sort: 'newest' },
    page: 1,
    pages: 1,
    checkoutKey: null
  };

  /* ---------- formatting ---------- */

  let fmt;
  function money(n) {
    if (!fmt) {
      try {
        fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: state.config.currency });
      } catch {
        fmt = { format: (x) => `${state.config.currency} ${x.toFixed(2)}` };
      }
    }
    return fmt.format(Number(n) || 0);
  }
  const cents = (n) => Math.round(Number(n) * 100);
  const unitPrice = (p) => (p.salePrice != null ? p.salePrice : p.price);

  function toast(m) {
    const t = $('#toast');
    t.textContent = m;
    t.classList.add('on');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove('on'), 2600);
  }

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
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

  async function api(path, opts = {}) {
    const init = { headers: { Accept: 'application/json' }, ...opts };
    if (opts.body !== undefined) {
      init.method = opts.method || 'POST';
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(`${API_URL}/api${path}`, init);
    } catch {
      const e = new Error('We could not reach the store. Check your connection and try again.');
      e.status = 0;
      throw e;
    }
    let json = null;
    try {
      json = await res.json();
    } catch {
      /* no body */
    }
    if (!res.ok) {
      const e = new Error(json?.error?.message || 'Something went wrong. Please try again.');
      e.status = res.status;
      e.info = json?.error || {};
      throw e;
    }
    return withApiUrls(json);
  }

  function remember(list) {
    list.forEach((p) => state.products.set(p.id, { ...state.products.get(p.id), ...p }));
    return list;
  }

  /* ---------- product cards ---------- */

  function art(p, { thumb = true, cls = '' } = {}) {
    const imgs = p.images || [];
    const img = imgs.find((i) => i.isPrimary) || imgs[0];
    if (img) {
      return `<img class="${cls}" src="${esc(thumb ? img.thumbUrl : img.url)}" alt="${esc(img.alt || `${p.brand} ${p.name}`)}" loading="lazy" decoding="async">`;
    }
    return `<svg class="${cls}" viewBox="0 0 300 140" role="img" aria-label="${esc(p.name)} illustration" style="--c:${esc(p.colorHex)}"><use href="#shoe"/></svg>`;
  }

  function priceHtml(p) {
    return p.salePrice != null
      ? `${money(p.salePrice)}<s aria-label="was">${money(p.price)}</s>`
      : money(p.price);
  }

  function sizeButtons(p, chosen) {
    return (p.sizes || [])
      .map(
        (s) =>
          `<button type="button" data-size="${esc(s.size)}" aria-pressed="${chosen === s.size}" ${s.inStock ? '' : 'disabled'} aria-label="US size ${esc(s.size)}${s.inStock ? '' : ', sold out'}">${esc(s.size)}</button>`
      )
      .join('');
  }

  function card(p) {
    const wished = state.wish.includes(p.id);
    const tag = !p.inStock ? '<span class="tag out">SOLD OUT</span>' : p.salePrice != null ? '<span class="tag">SALE</span>' : p.isNewArrival ? '<span class="tag">NEW</span>' : '';
    return `<article class="card" data-id="${esc(p.id)}">
      <div class="art">${tag}
        <button class="ico wish" data-wish="${esc(p.id)}" aria-pressed="${wished}" aria-label="Save ${esc(p.name)} to wishlist"><svg><use href="#i-h"/></svg></button>
        <a href="#p/${esc(p.slug)}" data-open="${esc(p.slug)}" aria-label="View ${esc(p.name)}">${art(p)}</a>
      </div>
      <div class="meta">
        <div class="brand">${esc(p.brand)}</div>
        <h3><a href="#p/${esc(p.slug)}" data-open="${esc(p.slug)}">${esc(p.name)}</a></h3>
        <div class="price">${priceHtml(p)}</div>
        <div class="sizes" role="group" aria-label="Select US size">${sizeButtons(p, state.pick[p.id])}</div>
      </div>
      <button class="btn p" data-add="${esc(p.id)}" ${p.inStock ? '' : 'disabled'}>${p.inStock ? 'Add to Cart' : 'Sold out'}</button>
    </article>`;
  }

  const skeleton = (n) => Array.from({ length: n }, () => '<div class="card sk" aria-hidden="true"><div class="art"></div><div class="meta"><i></i><i></i></div></div>').join('');

  async function loadRail(sel, query) {
    const el = $(sel);
    el.innerHTML = skeleton(4);
    try {
      const res = await api(`/products?${query}&per_page=8`);
      remember(res.data);
      el.innerHTML = res.data.length ? res.data.map(card).join('') : '<div class="empty">New pairs are on the way. Check back soon.</div>';
    } catch (e) {
      el.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    } finally {
      el.removeAttribute('aria-busy');
    }
  }

  /* ---------- shop / filters ---------- */

  function filterLabel() {
    const { cat, q } = state.filter;
    const catName = cat === 'sale' ? 'Sale' : state.categories.find((c) => c.slug === cat)?.name || '';
    return [catName && `Showing: ${catName}`, q && `Search: “${q}”`].filter(Boolean).join(' · ');
  }

  function renderChips() {
    const chips = [['', 'All'], ...state.categories.map((c) => [c.slug, c.name]), ['sale', 'Sale']];
    $('#chips').innerHTML = chips
      .map(([slug, name]) => `<button type="button" class="chip" data-chip="${esc(slug)}" aria-pressed="${state.filter.cat === slug}">${esc(name)}</button>`)
      .join('');
  }

  let shopReq = 0;
  async function loadShop(append = false) {
    const grid = $('#g-shop');
    const more = $('#more');
    const { cat, q, sort } = state.filter;
    const params = new URLSearchParams({ sort, page: String(state.page), per_page: String(PER_PAGE) });
    if (cat === 'sale') params.set('sale', '1');
    else if (cat) params.set('category', cat);
    if (q) params.set('q', q);
    const txt = filterLabel();
    $('#status').hidden = !txt;
    $('#stx').textContent = txt;
    renderChips();
    if (!append) grid.innerHTML = skeleton(4);
    more.disabled = true;
    const id = ++shopReq;
    try {
      const res = await api(`/products?${params}`);
      if (id !== shopReq) return;
      remember(res.data);
      state.pages = res.pages;
      const html = res.data.map(card).join('');
      if (append) grid.insertAdjacentHTML('beforeend', html);
      else grid.innerHTML = html || '<div class="empty">No sneakers match your search or filter. Try clearing it.</div>';
      more.hidden = state.page >= state.pages;
    } catch (e) {
      if (id === shopReq && !append) grid.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
      else toast(e.message);
    } finally {
      more.disabled = false;
      grid.removeAttribute('aria-busy');
    }
  }

  function setFilter(patch, scroll = true) {
    Object.assign(state.filter, patch);
    state.page = 1;
    $('#sort').value = state.filter.sort;
    loadShop();
    if (scroll) $('#shop').scrollIntoView({ behavior: 'smooth' });
  }

  /* ---------- product detail ---------- */

  async function openProduct(slug) {
    const dlg = $('#pd');
    const body = $('#pd-body');
    body.innerHTML = '<p class="loading">Loading…</p>';
    if (!dlg.open) dlg.showModal();
    try {
      const { data: p } = await api(`/products/${encodeURIComponent(slug)}`);
      remember([p]);
      const imgs = p.images || [];
      document.title = `${p.brand} ${p.name} | Drop Step`;
      body.innerHTML = `<div class="pd">
        <div class="gallery">
          <div class="main">${art(p, { thumb: false })}</div>
          ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((img, i) => `<button type="button" data-img="${i}" aria-label="Photo ${i + 1}" aria-pressed="${i === 0}"><img src="${esc(img.thumbUrl)}" alt=""></button>`).join('')}</div>` : ''}
        </div>
        <div class="info" data-id="${esc(p.id)}">
          <div class="brand">${esc(p.brand)}</div>
          <h2 id="pd-title">${esc(p.name)}</h2>
          <div class="price big">${priceHtml(p)}</div>
          ${p.inStock ? '' : '<p class="soldout">This pair is sold out in every size.</p>'}
          <div class="label">Select US size</div>
          <div class="sizes" role="group" aria-label="Select US size">${sizeButtons(p, state.pick[p.id])}</div>
          <p class="stockline" id="pd-stock" aria-live="polite"></p>
          <div class="row">
            <div class="q" aria-label="Quantity"><button type="button" data-pdq="-1" aria-label="Decrease quantity">−</button><span id="pd-qty">1</span><button type="button" data-pdq="1" aria-label="Increase quantity">+</button></div>
            <button class="btn p grow" data-add="${esc(p.id)}" data-from="pd" ${p.inStock ? '' : 'disabled'}>Add to Cart</button>
          </div>
          <button class="btn ghostbtn" data-wish="${esc(p.id)}" aria-pressed="${state.wish.includes(p.id)}">♡ Save to wishlist</button>
          ${p.description ? `<div class="desc">${esc(p.description).replace(/\n/g, '<br>')}</div>` : ''}
          <ul class="perks"><li>100% authentic, original pair</li><li>${state.config.freeShippingOver > 0 ? `Free shipping on orders over ${money(state.config.freeShippingOver)}` : 'Tracked shipping'}</li><li>Pay cash on delivery</li></ul>
        </div></div>`;
      dlg.dataset.images = JSON.stringify(imgs.map((i) => ({ url: i.url, alt: i.alt })));
      updatePdStock(p);
    } catch (e) {
      body.innerHTML = `<div class="pd-error"><h2 id="pd-title">${e.status === 404 ? 'This product is no longer available' : 'Could not load this product'}</h2><p>${esc(e.status === 404 ? 'It may have sold out or been removed.' : e.message)}</p><button class="btn p" data-close>Keep shopping</button></div>`;
    }
  }

  function updatePdStock(p) {
    const el = $('#pd-stock');
    if (!el) return;
    const size = state.pick[p.id];
    const row = p.sizes.find((s) => s.size === size);
    el.textContent = !row ? '' : row.stock <= 0 ? 'Sold out in this size' : row.stock <= 3 ? `Only ${row.stock} left in US ${size}` : 'In stock';
    const qtyEl = $('#pd-qty');
    const max = Math.min(MAX_QTY, row?.stock || MAX_QTY);
    if (qtyEl && Number(qtyEl.textContent) > max) qtyEl.textContent = String(Math.max(1, max));
  }

  function closeDialog(dlg) {
    if (!dlg.open) return;
    dlg.close();
  }

  /* ---------- cart ---------- */

  const cartCount = () => state.cart.reduce((a, l) => a + l.qty, 0);
  const cartSubtotal = () => state.cart.reduce((a, l) => a + cents(l.price) * l.qty, 0) / 100;
  function shippingFor(sub) {
    if (sub <= 0) return 0;
    if (state.config.freeShippingOver > 0 && sub >= state.config.freeShippingOver) return 0;
    return state.config.shippingFee;
  }

  function saveCart() {
    store.set('ds-cart', state.cart);
  }

  function addToCart(id, size, qty = 1) {
    const p = state.products.get(id);
    if (!p) return;
    const row = p.sizes.find((s) => s.size === size);
    if (!row || row.stock <= 0) return toast('That size is sold out');
    const line = state.cart.find((l) => l.id === id && l.size === size);
    const max = Math.min(MAX_QTY, row.stock);
    const current = line?.qty || 0;
    if (current >= max) return toast(`You already have the maximum available (${max}) in your cart`);
    const add = Math.min(qty, max - current);
    const img = (p.images || []).find((i) => i.isPrimary) || p.images?.[0];
    const info = { name: p.name, brand: p.brand, slug: p.slug, price: unitPrice(p), colorHex: p.colorHex, image: img?.thumbUrl || null, stock: row.stock };
    if (line) Object.assign(line, info, { qty: current + add });
    else state.cart.push({ id, size, qty: add, ...info });
    saveCart();
    renderCart();
    toast(`${p.name} (US ${size}) added to cart`);
  }

  function renderCart(message) {
    const n = cartCount();
    const sub = cartSubtotal();
    const ship = shippingFor(sub);
    $('#cc').textContent = n;
    $('#cc').hidden = n === 0;
    $('#cbtn').setAttribute('aria-label', `Cart, ${n} item${n === 1 ? '' : 's'}`);
    $('#lines').innerHTML = n
      ? state.cart
          .map(
            (l, i) => `<div class="ln">
          ${l.image ? `<img src="${esc(l.image)}" alt="">` : `<svg viewBox="0 0 300 140" aria-hidden="true" style="--c:${esc(l.colorHex)}"><use href="#shoe"/></svg>`}
          <div><a href="#p/${esc(l.slug)}" data-open="${esc(l.slug)}"><b>${esc(l.name)}</b></a><br><small>${esc(l.brand)} · US ${esc(l.size)}</small>
            <div>${money(l.price)}</div>
            <div class="q"><button data-dec="${i}" aria-label="Decrease quantity">−</button><span aria-label="Quantity">${l.qty}</span><button data-inc="${i}" aria-label="Increase quantity" ${l.qty >= Math.min(MAX_QTY, l.stock ?? MAX_QTY) ? 'disabled' : ''}>+</button><button class="rm" data-del="${i}">Remove</button></div>
          </div></div>`
          )
          .join('')
      : '<p class="empty" style="margin-top:20px">Your cart is empty.</p>';
    $('#sub').textContent = money(sub);
    $('#shp').textContent = n ? (ship ? money(ship) : 'Free') : money(0);
    $('#tot').textContent = money(sub + (n ? ship : 0));
    const free = state.config.freeShippingOver;
    $('#freeship').textContent = n && ship && free > 0 ? `Add ${money(free - sub)} more for free shipping.` : '';
    if (message !== undefined) $('#cartmsg').textContent = message;
    $('#co').disabled = n === 0;
  }

  /** Re-check the cart with the server. Returns a human message if anything changed. */
  async function syncCart() {
    if (!state.cart.length) return '';
    const res = await api('/cart/validate', {
      body: { items: state.cart.map((l) => ({ productId: l.id, size: l.size, qty: Math.min(l.qty, MAX_QTY) })) }
    });
    const notes = [];
    const next = [];
    res.data.items.forEach((item, i) => {
      const prev = state.cart[i];
      if (!item.available) {
        notes.push(`${prev.name} (US ${prev.size}) is ${item.reason === 'sold_out' ? 'sold out' : 'no longer available'} and was removed.`);
        return;
      }
      if (item.qtyAdjusted) notes.push(`Only ${item.qty} of ${item.name} (US ${item.size}) left, so we updated the quantity.`);
      if (cents(item.unitPrice) !== cents(prev.price)) notes.push(`The price of ${item.name} changed to ${money(item.unitPrice)}.`);
      next.push({
        ...prev,
        name: item.name,
        brand: item.brand,
        price: item.unitPrice,
        colorHex: item.colorHex,
        image: item.image,
        stock: item.stock,
        qty: item.qty
      });
    });
    state.cart = next;
    saveCart();
    const msg = notes.join(' ');
    renderCart(msg);
    return msg;
  }

  function drawer(open) {
    $('#drawer').classList.toggle('open', open);
    $('#ov').classList.toggle('open', open);
    $('#drawer').setAttribute('aria-hidden', String(!open));
    $('#drawer').inert = !open;
    if (open) {
      $('#cx').focus();
      syncCart().catch(() => {});
    } else $('#cbtn').focus();
  }

  /* ---------- checkout ---------- */

  const saved = () => store.get('ds-customer', {});

  function summaryHtml() {
    const sub = cartSubtotal();
    const ship = shippingFor(sub);
    return `<div class="sum">
      ${state.cart.map((l) => `<div class="sl"><span>${l.qty} × ${esc(l.name)} <small>US ${esc(l.size)}</small></span><span>${money(cents(l.price) * l.qty / 100)}</span></div>`).join('')}
      <div class="sl"><span>Subtotal</span><span>${money(sub)}</span></div>
      <div class="sl"><span>Shipping</span><span>${ship ? money(ship) : 'Free'}</span></div>
      <div class="sl tot"><span>Total</span><span>${money(sub + ship)}</span></div>
    </div>`;
  }

  function field(name, label, { type = 'text', auto = '', req = true, max = 200, value = '', full = false, inputmode = '' } = {}) {
    return `<div class="fld${full ? ' full' : ''}"><label for="ck-${name}">${label}${req ? '' : ' <small>(optional)</small>'}</label>
      <input id="ck-${name}" name="${name}" type="${type}" ${auto ? `autocomplete="${auto}"` : ''} ${inputmode ? `inputmode="${inputmode}"` : ''} maxlength="${max}" value="${esc(value)}" ${req ? 'required' : ''} aria-describedby="e-${name}">
      <div class="ferr" id="e-${name}"></div></div>`;
  }

  async function openCheckout() {
    if (!state.cart.length) return toast('Your cart is empty');
    const dlg = $('#ck');
    const body = $('#ck-body');
    drawer(false);
    body.innerHTML = '<p class="loading">Checking your cart…</p>';
    dlg.showModal();
    let note = '';
    try {
      note = await syncCart();
    } catch (e) {
      body.innerHTML = `<div class="pd-error"><h2 id="ck-title">Checkout</h2><p>${esc(e.message)}</p><button class="btn p" data-close>Close</button></div>`;
      return;
    }
    if (!state.cart.length) {
      body.innerHTML = `<div class="pd-error"><h2 id="ck-title">Your cart is empty</h2><p>${esc(note)}</p><button class="btn p" data-close>Keep shopping</button></div>`;
      return;
    }
    state.checkoutKey = state.checkoutKey || uuid();
    const c = saved();
    body.innerHTML = `<form class="ck" id="ckform" novalidate>
      <h2 id="ck-title">Checkout</h2>
      <p class="formmsg" id="ckmsg" role="alert">${esc(note)}</p>
      <div class="ckgrid">
        <div>
          <fieldset><legend>Contact</legend><div class="fgrid">
            ${field('name', 'Full name', { auto: 'name', max: 100, value: c.name, full: true })}
            ${field('email', 'Email', { type: 'email', auto: 'email', value: c.email })}
            ${field('phone', 'Phone', { type: 'tel', auto: 'tel', max: 30, value: c.phone, inputmode: 'tel' })}
          </div></fieldset>
          <fieldset><legend>Shipping address</legend><div class="fgrid">
            ${field('line1', 'Street address', { auto: 'address-line1', value: c.line1, full: true })}
            ${field('line2', 'Apartment, suite, etc.', { auto: 'address-line2', req: false, value: c.line2, full: true })}
            ${field('city', 'City', { auto: 'address-level2', max: 100, value: c.city })}
            ${field('region', 'State / province', { auto: 'address-level1', req: false, max: 100, value: c.region })}
            ${field('postalCode', 'Postal code', { auto: 'postal-code', req: false, max: 20, value: c.postalCode })}
            ${field('country', 'Country', { auto: 'country-name', max: 60, value: c.country || '' })}
            <div class="fld full"><label for="ck-notes">Delivery notes <small>(optional)</small></label><textarea id="ck-notes" name="notes" maxlength="500" rows="2"></textarea></div>
          </div></fieldset>
          <fieldset><legend>Payment</legend>
            ${state.config.paymentMethods.map((m, i) => `<label class="pay"><input type="radio" name="paymentMethod" value="${esc(m.id)}" ${i === 0 ? 'checked' : ''}> <span><b>${esc(m.label)}</b><br><small>Pay in cash when your order arrives. We will contact you to confirm before shipping.</small></span></label>`).join('')}
          </fieldset>
        </div>
        <aside><h3>Order summary</h3><div id="cksum">${summaryHtml()}</div>
          <label class="keep"><input type="checkbox" name="remember" ${c.name ? 'checked' : ''}> Remember my details on this device</label>
          <button class="btn p" type="submit" id="place">Place order</button>
          <p class="fine">By placing your order you agree to our Terms and Conditions.</p>
        </aside>
      </div>
    </form>`;
    $('#ckform').addEventListener('submit', placeOrder);
    $('#ckform').addEventListener('input', (e) => {
      if (e.target.name) {
        e.target.removeAttribute('aria-invalid');
        const err = $(`#e-${e.target.name}`);
        if (err) err.textContent = '';
      }
    });
    $('#ck-name').focus();
  }

  const FIELD_RULES = {
    name: (v) => !!v || 'Enter your full name',
    email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || 'Enter a valid email',
    phone: (v) => /^[0-9+()\-.\s]{6,30}$/.test(v) || 'Enter a valid phone number',
    line1: (v) => !!v || 'Enter your street address',
    city: (v) => !!v || 'Enter your city',
    country: (v) => !!v || 'Enter your country'
  };

  function showFieldErrors(form, errors) {
    let first;
    for (const [name, msg] of Object.entries(errors)) {
      const input = form.elements.namedItem(name);
      const slot = $(`#e-${name}`);
      if (slot) slot.textContent = msg;
      if (input && input.setAttribute) {
        input.setAttribute('aria-invalid', 'true');
        first = first || input;
      }
    }
    first?.focus();
  }

  async function placeOrder(e) {
    e.preventDefault();
    const form = e.target;
    const v = (n) => (form.elements.namedItem(n)?.value || '').trim();
    const errors = {};
    for (const [name, rule] of Object.entries(FIELD_RULES)) {
      const ok = rule(v(name));
      if (ok !== true) errors[name] = ok;
    }
    if (Object.keys(errors).length) {
      $('#ckmsg').textContent = 'Please check the highlighted fields.';
      return showFieldErrors(form, errors);
    }
    const details = {
      name: v('name'), email: v('email'), phone: v('phone'),
      line1: v('line1'), line2: v('line2'), city: v('city'), region: v('region'), postalCode: v('postalCode'), country: v('country')
    };
    const sub = cartSubtotal();
    const payload = {
      customer: { name: details.name, email: details.email, phone: details.phone },
      shipping: { line1: details.line1, line2: details.line2, city: details.city, region: details.region, postalCode: details.postalCode, country: details.country, notes: v('notes') },
      items: state.cart.map((l) => ({ productId: l.id, size: l.size, qty: l.qty })),
      paymentMethod: form.querySelector('input[name="paymentMethod"]:checked')?.value || 'cod',
      idempotencyKey: state.checkoutKey,
      expectedTotal: (cents(sub) + cents(shippingFor(sub))) / 100
    };
    if (form.elements.namedItem('remember').checked) store.set('ds-customer', details);
    else localStorage.removeItem('ds-customer');

    const btn = $('#place');
    btn.disabled = true;
    btn.textContent = 'Placing order…';
    $('#ckmsg').textContent = '';
    try {
      const { data: order } = await api('/checkout', { body: payload });
      state.cart = [];
      state.checkoutKey = null;
      saveCart();
      renderCart('');
      showConfirmation(order);
      // Stock changed: refresh what's on screen.
      refreshCatalog();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Place order';
      if (err.status === 409) {
        // Cart or prices changed. Use a fresh key so the corrected order isn't treated as a replay.
        state.checkoutKey = uuid();
        let note = '';
        try {
          note = await syncCart();
        } catch {
          /* keep original message */
        }
        $('#cksum').innerHTML = summaryHtml();
        $('#ckmsg').textContent = `${err.message} ${note}`.trim();
        if (!state.cart.length) btn.disabled = true;
      } else if (err.status === 400 && err.info.fields) {
        const mapped = {};
        for (const [k, msg] of Object.entries(err.info.fields)) mapped[k.split('.').pop()] = msg;
        $('#ckmsg').textContent = 'Please check the highlighted fields.';
        showFieldErrors(form, mapped);
      } else {
        $('#ckmsg').textContent = err.message;
      }
    }
  }

  function showConfirmation(o) {
    const s = o.shipping;
    $('#ck-body').innerHTML = `<div class="done">
      <div class="check" aria-hidden="true">✓</div>
      <h2 id="ck-title">Thank you, ${esc(o.customer.name.split(' ')[0])}!</h2>
      <p>Your order <b>${esc(o.orderNumber)}</b> has been placed. We will contact you at <b>${esc(o.customer.phone)}</b> or <b>${esc(o.customer.email)}</b> to confirm before shipping.</p>
      <div class="sum">
        ${o.items.map((i) => `<div class="sl"><span>${i.qty} × ${esc(i.name)} <small>US ${esc(i.size)}</small></span><span>${money(i.lineTotal)}</span></div>`).join('')}
        <div class="sl"><span>Shipping</span><span>${o.shippingFee ? money(o.shippingFee) : 'Free'}</span></div>
        <div class="sl tot"><span>Total to pay on delivery</span><span>${money(o.total)}</span></div>
      </div>
      <p class="addr"><b>Shipping to</b><br>${esc(s.line1)}${s.line2 ? `, ${esc(s.line2)}` : ''}<br>${esc(s.city)}${s.region ? `, ${esc(s.region)}` : ''} ${esc(s.postalCode)}<br>${esc(s.country)}</p>
      <p class="fine">Keep your order number for reference.</p>
      <button class="btn p" data-close>Continue shopping</button>
    </div>`;
  }

  /* ---------- events ---------- */

  function pickSize(container, id, size) {
    state.pick[id] = size;
    $$(`[data-id="${CSS.escape(id)}"] [data-size]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
    container.classList.remove('need');
    const p = state.products.get(id);
    if (p && $('#pd').open) updatePdStock(p);
  }

  document.addEventListener('click', (e) => {
    const g = (s) => e.target.closest(s);
    let el;
    if ((el = g('[data-close]'))) {
      closeDialog(el.closest('dialog'));
    } else if ((el = g('[data-open]'))) {
      e.preventDefault();
      if (g('#drawer')) drawer(false);
      history.pushState(null, '', `#p/${el.dataset.open}`);
      openProduct(el.dataset.open);
    } else if ((el = g('[data-chip]'))) {
      setFilter({ cat: el.dataset.chip }, false);
    } else if ((el = g('[data-cat]'))) {
      e.preventDefault();
      $('#q').value = '';
      setFilter({ cat: el.dataset.cat, q: '', ...(el.dataset.sort ? { sort: el.dataset.sort } : {}) });
      $('#nav').classList.remove('open');
      $('#mbtn').setAttribute('aria-expanded', 'false');
    } else if (g('[data-clear]')) {
      $('#q').value = '';
      setFilter({ cat: '', q: '' }, false);
    } else if ((el = g('[data-size]'))) {
      const holder = el.closest('[data-id]');
      pickSize(el.closest('.sizes'), holder.dataset.id, el.dataset.size);
    } else if ((el = g('[data-pdq]'))) {
      const qty = $('#pd-qty');
      const p = state.products.get($('#pd .info').dataset.id);
      const row = p?.sizes.find((s) => s.size === state.pick[p.id]);
      const max = Math.min(MAX_QTY, row ? row.stock : MAX_QTY);
      qty.textContent = String(Math.min(max, Math.max(1, Number(qty.textContent) + Number(el.dataset.pdq))));
    } else if ((el = g('[data-img]'))) {
      const imgs = JSON.parse($('#pd').dataset.images || '[]');
      const img = imgs[Number(el.dataset.img)];
      if (img) {
        const main = $('#pd .gallery .main img');
        main.src = img.url;
        main.alt = img.alt || '';
        $$('#pd [data-img]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      }
    } else if ((el = g('[data-add]'))) {
      const id = el.dataset.add;
      const holder = el.closest('[data-id]') || el.closest('.card');
      const size = state.pick[id];
      if (!size) {
        holder.querySelector('.sizes')?.classList.add('need');
        toast('Please select a size first');
        return;
      }
      const qty = el.dataset.from === 'pd' ? Number($('#pd-qty').textContent) || 1 : 1;
      addToCart(id, size, qty);
    } else if ((el = g('[data-wish]'))) {
      const id = el.dataset.wish;
      const i = state.wish.indexOf(id);
      i < 0 ? state.wish.push(id) : state.wish.splice(i, 1);
      store.set('ds-wish', state.wish);
      $$(`[data-wish="${CSS.escape(id)}"]`).forEach((b) => b.setAttribute('aria-pressed', String(i < 0)));
      toast(i < 0 ? 'Saved to wishlist' : 'Removed from wishlist');
    } else if ((el = g('[data-soon]'))) {
      e.preventDefault();
      toast(el.dataset.soon);
    } else if ((el = g('[data-inc]'))) {
      const l = state.cart[+el.dataset.inc];
      if (l.qty < Math.min(MAX_QTY, l.stock ?? MAX_QTY)) l.qty++;
      saveCart();
      renderCart();
    } else if ((el = g('[data-dec]'))) {
      const i = +el.dataset.dec;
      state.cart[i].qty > 1 ? state.cart[i].qty-- : state.cart.splice(i, 1);
      saveCart();
      renderCart();
    } else if ((el = g('[data-del]'))) {
      state.cart.splice(+el.dataset.del, 1);
      saveCart();
      renderCart();
    } else if (g('#cbtn')) drawer(true);
    else if (g('#cx') || e.target.id === 'ov') drawer(false);
    else if (g('#co')) openCheckout();
    else if (g('#more')) {
      state.page += 1;
      loadShop(true);
    } else if (g('#sbtn')) {
      const o = $('#sbar').classList.toggle('open');
      $('#sbtn').setAttribute('aria-expanded', String(o));
      if (o) $('#q').focus();
    } else if (g('#mbtn')) {
      const o = $('#nav').classList.toggle('open');
      $('#mbtn').setAttribute('aria-expanded', String(o));
    } else if (e.target.tagName === 'DIALOG') {
      // Click on the backdrop closes the dialog.
      closeDialog(e.target);
    }
  });

  $('#pd').addEventListener('close', () => {
    document.title = 'Drop Step | Authentic Original Sneakers';
    if (location.hash.startsWith('#p/')) history.replaceState(null, '', location.pathname + location.search);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#drawer').classList.contains('open')) drawer(false);
  });

  let qTimer;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      setFilter({ q: e.target.value.trim() }, false);
      if (e.target.value.trim()) $('#shop').scrollIntoView({ behavior: 'smooth' });
    }, 300);
  });
  $('#sort').addEventListener('change', (e) => setFilter({ sort: e.target.value }, false));

  $('#nl').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#em').value.trim();
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
    $('#em').setAttribute('aria-invalid', String(!ok));
    $('#nerr').textContent = ok
      ? 'Thanks. This demo form does not send anywhere yet; connect an email service to collect signups.'
      : 'Please enter a valid email address.';
  });

  function handleHash() {
    const m = location.hash.match(/^#p\/([a-z0-9-]+)$/);
    if (m) openProduct(m[1]);
    else if ($('#pd').open) $('#pd').close();
  }
  window.addEventListener('popstate', handleHash);

  function refreshCatalog() {
    loadRail('#g-best', 'best=1');
    loadRail('#g-new', 'new=1');
    loadShop();
  }

  /* ---------- boot ---------- */

  async function boot() {
    $('#drawer').inert = true;
    renderCart();
    try {
      state.config = { ...state.config, ...(await api('/store-config')).data };
      fmt = null;
      renderCart();
    } catch {
      /* keep defaults */
    }
    try {
      state.categories = (await api('/categories')).data;
    } catch {
      state.categories = [];
    }
    $('#cats').innerHTML = state.categories.length
      ? state.categories.map((c) => `<a class="cat" href="#shop" data-cat="${esc(c.slug)}">${esc(c.name)}</a>`).join('')
      : '<div class="empty">Categories are coming soon.</div>';
    refreshCatalog();
    syncCart().catch(() => {});
    handleHash();
  }

  boot();
})();
