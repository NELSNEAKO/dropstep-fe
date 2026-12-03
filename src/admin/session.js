import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '../lib/api.js';
import { formatMoney } from '../lib/format.js';
import { adminApi } from './api.js';

/** Signed-in admin, store config, brand/category lookups, toasts and the unsaved-changes flag. */
export const useSession = defineStore('session', () => {
  const user = ref(null);
  const config = ref({ currency: 'USD' });
  const brands = ref([]);
  const categories = ref([]);
  const pendingOrders = ref(0);
  const dirty = ref(false); // an editor has unsaved changes

  const money = (n) => formatMoney(n, config.value.currency);

  async function loadUser() {
    user.value = (await adminApi('/auth/me')).data.user;
    return user.value;
  }

  let configLoaded = false;
  async function loadConfig() {
    if (configLoaded) return;
    try {
      config.value = (await api('/store-config')).data;
      configLoaded = true;
    } catch {
      /* keep USD */
    }
  }

  async function loadLookups(force = false) {
    if (!force && brands.value.length && categories.value.length) return;
    const [b, c] = await Promise.all([adminApi('/brands'), adminApi('/categories')]);
    brands.value = b.data;
    categories.value = c.data;
  }

  function invalidateLookups() {
    brands.value = [];
    categories.value = [];
  }

  // Toast
  const toastText = ref('');
  const toastOn = ref(false);
  const toastBad = ref(false);
  let timer;
  function toast(message, bad = false) {
    toastText.value = message;
    toastBad.value = bad;
    toastOn.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => (toastOn.value = false), 2800);
  }

  return {
    user,
    config,
    brands,
    categories,
    pendingOrders,
    dirty,
    money,
    loadUser,
    loadConfig,
    loadLookups,
    invalidateLookups,
    toastText,
    toastOn,
    toastBad,
    toast
  };
});
