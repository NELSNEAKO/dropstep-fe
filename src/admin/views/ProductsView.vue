<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { adminApi, qs } from '../api.js';
import { capitalize, formatDate } from '../../lib/format.js';
import { useSession } from '../session.js';
import StatusPill from '../components/StatusPill.vue';
import PagerBar from '../components/PagerBar.vue';
import LoadFailed from '../components/LoadFailed.vue';

const session = useSession();
const route = useRoute();
const router = useRouter();

const SORTS = [
  ['newest', 'Recently updated'],
  ['name', 'Name A–Z'],
  ['price_asc', 'Price low–high'],
  ['price_desc', 'Price high–low'],
  ['stock', 'Lowest stock']
];
const BULK = [
  ['publish', 'Publish'],
  ['unpublish', 'Move to draft'],
  ['archive', 'Archive'],
  ['best_on', 'Mark best seller'],
  ['best_off', 'Remove best seller'],
  ['new_on', 'Mark new arrival'],
  ['new_off', 'Remove new arrival'],
  ['delete', 'Delete permanently']
];

// Filters live in the URL (#/products?status=draft&page=2) so they survive reloads and links.
const filters = computed(() => ({
  q: route.query.q || '',
  status: route.query.status || '',
  brand: route.query.brand || '',
  category: route.query.category || '',
  stock: route.query.stock || '',
  sort: route.query.sort || 'newest',
  page: Number(route.query.page) || 1
}));
const hasFilters = computed(() => ['q', 'status', 'brand', 'category', 'stock'].some((k) => filters.value[k]));

function setFilter(patch) {
  const next = { ...filters.value, page: 1, ...patch };
  const query = {};
  for (const [k, v] of Object.entries(next)) {
    if (v === '' || v == null || (k === 'page' && v === 1) || (k === 'sort' && v === 'newest')) continue;
    query[k] = String(v);
  }
  router.replace({ query });
}

const search = ref(filters.value.q);
let searchTimer;
watch(search, (v) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => setFilter({ q: v.trim() }), 300);
});

const result = ref(null);
const loading = ref(true);
const lookupError = ref('');
const listError = ref('');
const selected = reactive(new Set());
const bulkAction = ref('');

async function load() {
  loading.value = true;
  listError.value = '';
  const f = filters.value;
  try {
    result.value = await adminApi(
      `/products${qs({ q: f.q, status: f.status, brand: f.brand, category: f.category, stock: f.stock, sort: f.sort, page: f.page, per_page: 20 })}`
    );
  } catch (err) {
    if (err.status !== 401) listError.value = err.message;
  } finally {
    loading.value = false;
  }
}

async function init() {
  lookupError.value = '';
  try {
    await session.loadLookups();
  } catch (err) {
    if (err.status !== 401) lookupError.value = err.message;
    return;
  }
  load();
}

onMounted(init);
watch(() => route.query, load);

const rows = computed(() => result.value?.data || []);
const allChecked = computed(() => rows.value.length > 0 && rows.value.every((p) => selected.has(p.id)));

function toggleAll(e) {
  for (const p of rows.value) e.target.checked ? selected.add(p.id) : selected.delete(p.id);
}
function toggle(id, on) {
  on ? selected.add(id) : selected.delete(id);
}

const thumb = (p) => p.images.find((i) => i.isPrimary) || p.images[0];

async function applyBulk() {
  if (!bulkAction.value) return session.toast('Choose an action first', true);
  if (
    bulkAction.value === 'delete' &&
    !window.confirm(`Permanently delete ${selected.size} product(s) and their images? This cannot be undone.`)
  )
    return;
  try {
    const res = await adminApi('/products/bulk', { method: 'POST', body: { ids: [...selected], action: bulkAction.value } });
    session.toast(`Updated ${res.data.count} product(s)`);
    selected.clear();
    bulkAction.value = '';
    load();
  } catch (err) {
    session.toast(err.message, true);
  }
}
</script>

<template>
  <div class="top">
    <h1>Products</h1>
    <RouterLink class="btn p" to="/products/new">+ New product</RouterLink>
  </div>
  <LoadFailed v-if="lookupError" :message="lookupError" @retry="init" />
  <div v-else class="panel">
    <div class="filters">
      <input v-model="search" type="search" name="q" placeholder="Search name or brand" aria-label="Search products" />
      <select :value="filters.status" aria-label="Status" @change="setFilter({ status: $event.target.value })">
        <option value="">All statuses</option>
        <option v-for="s in ['published', 'draft', 'archived']" :key="s" :value="s">{{ capitalize(s) }}</option>
      </select>
      <select :value="filters.brand" aria-label="Brand" @change="setFilter({ brand: $event.target.value })">
        <option value="">All brands</option>
        <option v-for="b in session.brands" :key="b.id" :value="b.id">{{ b.name }}</option>
      </select>
      <select :value="filters.category" aria-label="Category" @change="setFilter({ category: $event.target.value })">
        <option value="">All categories</option>
        <option v-for="c in session.categories" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
      <select :value="filters.stock" aria-label="Stock" @change="setFilter({ stock: $event.target.value })">
        <option value="">Any stock</option>
        <option value="in">In stock</option>
        <option value="out">Out of stock</option>
      </select>
      <select :value="filters.sort" aria-label="Sort" @change="setFilter({ sort: $event.target.value })">
        <option v-for="[v, l] in SORTS" :key="v" :value="v">{{ l }}</option>
      </select>
    </div>

    <div v-if="selected.size" class="bulk">
      <span>{{ selected.size }} selected</span>
      <select v-model="bulkAction" aria-label="Bulk action">
        <option value="">Choose an action…</option>
        <option v-for="[v, l] in BULK" :key="v" :value="v">{{ l }}</option>
      </select>
      <button class="btn sm hl" @click="applyBulk">Apply</button>
      <button class="btn sm ghost" style="color: #fff" @click="selected.clear()">Clear</button>
    </div>

    <p v-if="loading && !result" class="sub">Loading…</p>
    <div v-else-if="listError" class="alert">{{ listError }}</div>
    <p v-else-if="!rows.length" class="empty">
      No products match.
      <button v-if="hasFilters" class="linkbtn" @click="search = ''; router.replace({ query: {} })">Clear filters</button>
      <RouterLink v-else to="/products/new">Create a product</RouterLink>
    </p>
    <template v-else>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th><input type="checkbox" :checked="allChecked" aria-label="Select all on this page" @change="toggleAll" /></th>
              <th></th>
              <th>Product</th>
              <th>Status</th>
              <th class="num">Price</th>
              <th class="num">Stock</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in rows" :key="p.id">
              <td>
                <input type="checkbox" :checked="selected.has(p.id)" :aria-label="`Select ${p.name}`" @change="toggle(p.id, $event.target.checked)" />
              </td>
              <td>
                <img v-if="thumb(p)" class="thumb" :src="thumb(p).thumbUrl" alt="" />
                <span v-else class="swatch" :style="{ background: p.colorHex }"></span>
              </td>
              <td>
                <RouterLink class="name" :to="`/products/${p.id}`">{{ p.name }}</RouterLink>
                <div class="sub">{{ p.brand?.name || '—' }} · /{{ p.slug }}</div>
                <span v-if="p.isBestSeller" class="pill flag">Best seller</span>
                {{ ' ' }}<span v-if="p.isNewArrival" class="pill flag">New</span>
              </td>
              <td><StatusPill :value="p.status" /></td>
              <td class="num">
                <template v-if="p.salePrice != null">
                  <b>{{ session.money(p.salePrice) }}</b>
                  <div class="sub"><s>{{ session.money(p.price) }}</s></div>
                </template>
                <template v-else>{{ session.money(p.price) }}</template>
              </td>
              <td class="num">
                <template v-if="p.totalStock > 0">{{ p.totalStock }}</template>
                <span v-else class="pill out">Out</span>
              </td>
              <td class="sub">{{ formatDate(p.updatedAt, false) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagerBar :page="result.page" :pages="result.pages" :total="result.total" @go="(n) => setFilter({ ...filters, page: n })" />
    </template>
  </div>
</template>
