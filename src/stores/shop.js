import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { api } from '../lib/api.js';

/** Store settings, categories, everything we've seen of the catalog, and toasts. */
export const useShopStore = defineStore('shop', () => {
  const config = ref({
    storeName: 'Drop Step',
    currency: 'USD',
    shippingFee: 8,
    freeShippingOver: 150,
    paymentMethods: [{ id: 'cod', label: 'Cash on delivery' }]
  });
  const categories = ref([]);
  const products = reactive(new Map()); // id -> product
  const picks = reactive({}); // productId -> chosen size
  const catalogVersion = ref(0); // bump to make product lists reload (e.g. after checkout)

  const formatter = computed(() => {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: config.value.currency });
    } catch {
      return { format: (x) => `${config.value.currency} ${x.toFixed(2)}` };
    }
  });
  const money = (n) => formatter.value.format(Number(n) || 0);

  function shippingFor(subtotal) {
    if (subtotal <= 0) return 0;
    const { freeShippingOver, shippingFee } = config.value;
    if (freeShippingOver > 0 && subtotal >= freeShippingOver) return 0;
    return shippingFee;
  }

  function remember(list) {
    for (const p of list) products.set(p.id, { ...products.get(p.id), ...p });
    return list;
  }

  async function load() {
    const [cfg, cats] = await Promise.allSettled([api('/store-config'), api('/categories')]);
    if (cfg.status === 'fulfilled') config.value = { ...config.value, ...cfg.value.data };
    categories.value = cats.status === 'fulfilled' ? cats.value.data : [];
  }

  // Toast
  const toastText = ref('');
  const toastOn = ref(false);
  let toastTimer;
  function toast(message) {
    toastText.value = message;
    toastOn.value = true;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastOn.value = false), 2600);
  }

  // Shop section filter (shared so header links and chips can drive it)
  const filter = reactive({ cat: '', q: '', sort: 'newest' });
  const scrollToShop = ref(0); // bump to ask the shop section to scroll into view

  function setFilter(patch, scroll = true) {
    Object.assign(filter, patch);
    if (scroll) scrollToShop.value += 1;
  }

  return {
    config,
    categories,
    products,
    picks,
    catalogVersion,
    money,
    shippingFor,
    remember,
    load,
    toastText,
    toastOn,
    toast,
    filter,
    scrollToShop,
    setFilter
  };
});
