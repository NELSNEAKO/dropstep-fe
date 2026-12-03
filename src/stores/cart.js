import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { api } from '../lib/api.js';
import { MAX_QTY, cents, primaryImage, storage, unitPrice, uuid } from '../lib/util.js';
import { useShopStore } from './shop.js';

/**
 * Cart and wishlist, saved in this browser. The cart is re-checked against live stock and
 * prices (sync) when the drawer opens and before checkout; the server prices every order.
 */
export const useCartStore = defineStore('cart', () => {
  const shop = useShopStore();

  const lines = ref(storage.get('ds-cart', []).filter((l) => l && l.id && l.size && l.qty > 0));
  const wish = ref(storage.get('ds-wish', []));
  const message = ref(''); // shown in the drawer after a sync changed something
  const drawerOpen = ref(false);
  const checkoutOpen = ref(false);
  let checkoutKey = null;

  watch(lines, (v) => storage.set('ds-cart', v), { deep: true });
  watch(wish, (v) => storage.set('ds-wish', v), { deep: true });

  const count = computed(() => lines.value.reduce((a, l) => a + l.qty, 0));
  const subtotal = computed(() => lines.value.reduce((a, l) => a + cents(l.price) * l.qty, 0) / 100);
  const shipping = computed(() => shop.shippingFor(subtotal.value));
  const total = computed(() => (cents(subtotal.value) + cents(count.value ? shipping.value : 0)) / 100);
  const maxFor = (line) => Math.min(MAX_QTY, line.stock ?? MAX_QTY);

  function add(product, size, qty = 1) {
    const row = product.sizes.find((s) => s.size === size);
    if (!row || row.stock <= 0) return shop.toast('That size is sold out');
    const line = lines.value.find((l) => l.id === product.id && l.size === size);
    const max = Math.min(MAX_QTY, row.stock);
    const current = line?.qty || 0;
    if (current >= max) return shop.toast(`You already have the maximum available (${max}) in your cart`);
    const addQty = Math.min(qty, max - current);
    const info = {
      name: product.name,
      brand: product.brand,
      slug: product.slug,
      price: unitPrice(product),
      colorHex: product.colorHex,
      image: primaryImage(product)?.thumbUrl || null,
      stock: row.stock
    };
    if (line) Object.assign(line, info, { qty: current + addQty });
    else lines.value.push({ id: product.id, size, qty: addQty, ...info });
    shop.toast(`${product.name} (US ${size}) added to cart`);
  }

  function inc(i) {
    const l = lines.value[i];
    if (l && l.qty < maxFor(l)) l.qty += 1;
  }
  function dec(i) {
    const l = lines.value[i];
    if (!l) return;
    if (l.qty > 1) l.qty -= 1;
    else lines.value.splice(i, 1);
  }
  function remove(i) {
    lines.value.splice(i, 1);
  }
  function clear() {
    lines.value = [];
    checkoutKey = null;
  }

  function toggleWish(id) {
    const i = wish.value.indexOf(id);
    if (i < 0) wish.value.push(id);
    else wish.value.splice(i, 1);
    shop.toast(i < 0 ? 'Saved to wishlist' : 'Removed from wishlist');
  }

  /** Re-check the cart with the server. Returns a human message if anything changed. */
  async function sync() {
    if (!lines.value.length) return '';
    const res = await api('/cart/validate', {
      body: { items: lines.value.map((l) => ({ productId: l.id, size: l.size, qty: Math.min(l.qty, MAX_QTY) })) }
    });
    const notes = [];
    const next = [];
    res.data.items.forEach((item, i) => {
      const prev = lines.value[i];
      if (!item.available) {
        notes.push(`${prev.name} (US ${prev.size}) is ${item.reason === 'sold_out' ? 'sold out' : 'no longer available'} and was removed.`);
        return;
      }
      if (item.qtyAdjusted) notes.push(`Only ${item.qty} of ${item.name} (US ${item.size}) left, so we updated the quantity.`);
      if (cents(item.unitPrice) !== cents(prev.price)) notes.push(`The price of ${item.name} changed to ${shop.money(item.unitPrice)}.`);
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
    lines.value = next;
    message.value = notes.join(' ');
    return message.value;
  }

  /** Idempotency key for the current checkout attempt (same key on retry/double-click). */
  function orderKey(fresh = false) {
    if (fresh || !checkoutKey) checkoutKey = uuid();
    return checkoutKey;
  }

  function openDrawer() {
    drawerOpen.value = true;
    sync().catch(() => {});
  }

  return {
    lines,
    wish,
    message,
    drawerOpen,
    checkoutOpen,
    count,
    subtotal,
    shipping,
    total,
    maxFor,
    add,
    inc,
    dec,
    remove,
    clear,
    toggleWish,
    sync,
    orderKey,
    openDrawer
  };
});
