<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../lib/api.js';
import { useShopStore } from '../stores/shop.js';
import ProductCard from './ProductCard.vue';
import SkeletonCards from './SkeletonCards.vue';

const PER_PAGE = 12;
const shop = useShopStore();
const section = ref(null);
const items = ref([]);
const page = ref(1);
const pages = ref(1);
const loading = ref(true);
const loadingMore = ref(false);
const error = ref('');
let requestId = 0;

const chips = computed(() => [
  { slug: '', name: 'All' },
  ...shop.categories.map((c) => ({ slug: c.slug, name: c.name })),
  { slug: 'sale', name: 'Sale' }
]);

const label = computed(() => {
  const { cat, q } = shop.filter;
  const catName = cat === 'sale' ? 'Sale' : shop.categories.find((c) => c.slug === cat)?.name || '';
  return [catName && `Showing: ${catName}`, q && `Search: “${q}”`].filter(Boolean).join(' · ');
});

async function load(append = false) {
  const { cat, q, sort } = shop.filter;
  const params = new URLSearchParams({ sort, page: String(page.value), per_page: String(PER_PAGE) });
  if (cat === 'sale') params.set('sale', '1');
  else if (cat) params.set('category', cat);
  if (q) params.set('q', q);
  const id = ++requestId;
  if (append) loadingMore.value = true;
  else loading.value = true;
  error.value = '';
  try {
    const res = await api(`/products?${params}`);
    if (id !== requestId) return;
    shop.remember(res.data);
    pages.value = res.pages;
    items.value = append ? [...items.value, ...res.data] : res.data;
  } catch (e) {
    if (id !== requestId) return;
    if (append) shop.toast(e.message);
    else error.value = e.message;
  } finally {
    if (id === requestId) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

function reload() {
  page.value = 1;
  load();
}

function more() {
  page.value += 1;
  load(true);
}

onMounted(load);
watch(() => [shop.filter.cat, shop.filter.q, shop.filter.sort], reload);
watch(() => shop.catalogVersion, reload);
watch(
  () => shop.scrollToShop,
  () => section.value?.scrollIntoView({ behavior: 'smooth' })
);
</script>

<template>
  <section id="shop" ref="section" class="sec" aria-labelledby="h-shop">
    <div class="wrap">
      <div class="head">
        <h2 id="h-shop">Shop all</h2>
        <label class="sort">
          <span>Sort</span>
          <select v-model="shop.filter.sort">
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </label>
      </div>
      <div class="chips" role="group" aria-label="Filter by category">
        <button
          v-for="c in chips"
          :key="c.slug"
          type="button"
          class="chip"
          :aria-pressed="shop.filter.cat === c.slug"
          @click="shop.setFilter({ cat: c.slug }, false)"
        >
          {{ c.name }}
        </button>
      </div>
      <div v-if="label" class="status">
        <span>{{ label }}</span><button @click="shop.setFilter({ cat: '', q: '' }, false)">Clear filters</button>
      </div>
      <div class="grid" :aria-busy="loading" aria-live="polite">
        <SkeletonCards v-if="loading" />
        <div v-else-if="error" class="empty">{{ error }}</div>
        <div v-else-if="!items.length" class="empty">No sneakers match your search or filter. Try clearing it.</div>
        <template v-else>
          <ProductCard v-for="p in items" :key="p.id" :product="p" />
        </template>
      </div>
      <div class="loadmore">
        <button v-if="!loading && page < pages" class="btn" :disabled="loadingMore" @click="more">Load more</button>
      </div>
    </div>
  </section>
</template>
